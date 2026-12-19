import { useSyncExternalStore } from "react";
import type { SupabaseClient, User } from "@supabase/supabase-js";

import { MAX_IDS_PER_REQUEST } from "@/lib/anime/types";
import { reportFromBrowser } from "@/lib/monitoring/browser";
import { supabaseConfig } from "@/lib/supabase/config";
import type { Database } from "@/lib/supabase/types";

import { pruneDetails, settleStatuses, staleIds, withDetails, type Details } from "./details";
import {
  DEFAULT_PREFERENCES,
  emptyLibrary,
  mergeLibraries,
  parseLibrary,
  parsePreferences,
  parseRef,
} from "./logic";
import {
  applyReply,
  buildRequest,
  keepIdentity,
  noVersions,
  parseUnsaved,
  rebase,
  replay,
  revertRefused,
  unsavedChanges,
  type Snapshot,
} from "./sync";
import type { Library, Preferences } from "./types";

/**
 * The visitor's library, shared by every component.
 *
 * Guests: kept in this browser's storage. Members: kept in Supabase. Signing in
 * never moves the browser's library by itself, because someone else may have
 * saved it. The member is asked instead (`guestTitles`).
 *
 * A member's change shows at once and is kept in browser storage until the
 * account has it. `base` is what the account held when this tab last heard from
 * it, so the difference between `base` and the library is what still has to be
 * saved. Nothing is thrown away when a save fails: it is tried again later.
 */

export interface Member {
  id: string;
  email: string;
  displayName: string;
}

interface State {
  /** "loading" until the library can be read and changed. */
  phase: "loading" | "ready" | "error";
  member: Member | null;
  library: Library;
  preferences: Preferences;
  /** Titles a guest saved in this browser, while the member hasn't decided about them. */
  guestTitles: number;
}

const PREFIX = "anidevv:";
const LIBRARY_KEY = `${PREFIX}library:v1`;
const PREFERENCES_KEY = `${PREFIX}preferences:v1`;
/** Newer details for saved titles. Holds which titles were saved, so signing out clears it. */
const DETAILS_KEY = `${PREFIX}details:v1`;
const DECLINED_KEY = `${PREFIX}guest-declined:v1`;
/** One per tab, so two tabs can't overwrite each other's unsaved changes. */
const outboxPrefix = (userId: string) => `${PREFIX}unsaved:v1:${userId}:`;

/** A burst of taps becomes one request. */
const SAVE_AFTER_MS = 400;
/** Playback reports every few seconds. The account doesn't need each of them. */
const SAVE_PLAYBACK_AFTER_MS = 60_000;
const RETRY_AFTER_MS = [5_000, 15_000, 60_000, 300_000];
const RELOAD_AFTER_MS = 60_000;
/** Titles refreshed per visit. The rest follow next time. */
const MAX_REFRESH_REQUESTS = 4;

const INITIAL: State = {
  phase: "loading",
  member: null,
  library: emptyLibrary(),
  preferences: DEFAULT_PREFERENCES,
  guestTitles: 0,
};

let state = INITIAL;
const listeners = new Set<() => void>();

function set(change: Partial<State>) {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** `selector` must return the same reference while its part of the state is the same. */
export function useLibraryState<T>(selector: (state: State) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(state),
    () => selector(INITIAL),
  );
}

export const getLibraryState = () => state;

// Messages --------------------------------------------------------------------

type Notify = (message: string) => void;
let notify: Notify = () => {};

// Browser storage -----------------------------------------------------------------

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    // Blocked storage or a damaged value: start empty.
    return null;
  }
}

/** Returns false when the browser refused. */
function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function forget(...keys: string[]) {
  try {
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    // Storage is blocked, so there is nothing in it.
  }
}

function keysWith(prefix: string): string[] {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(prefix));
  } catch {
    return [];
  }
}

function keepForGuest(key: string, value: unknown) {
  if (!write(key, value)) {
    notify("This browser is blocking or out of storage, so the change won't be kept.");
  }
}

function loadGuest() {
  forgetAccount();
  const [library] = withDetails([parseLibrary(read(LIBRARY_KEY))], readDetails());
  set({
    phase: "ready",
    member: null,
    library,
    preferences: parsePreferences(read(PREFERENCES_KEY)),
    guestTitles: 0,
  });
  refreshSoon();
}

// Account ---------------------------------------------------------------------------

let client: SupabaseClient<Database> | null = null;
/** Increases on every sign-in or sign-out, so late answers can't touch a newer session. */
let session = 0;

/** What the account held when this tab last heard from it. */
let base: Snapshot = { library: emptyLibrary(), versions: noVersions() };
/** The playback settings still have to be saved. */
let preferencesChanged = false;
let loadedAt = 0;
/** The user whose library is being loaded, so one sign-in isn't loaded twice. */
let loadingFor: string | null = null;

/** Loading and saving both replace `base`, so they take turns. */
let queue: Promise<void> = Promise.resolve();
function enqueue(task: () => Promise<void>): Promise<void> {
  const run = queue.then(task);
  // A task handles its own errors. This keeps a surprise from blocking the rest.
  queue = run.catch((error) => {
    console.error("[library]", error);
    reportFromBrowser("library.save", error);
  });
  return queue;
}

function forgetAccount() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  base = { library: emptyLibrary(), versions: noVersions() };
  preferencesChanged = false;
  failures = 0;
  loadingFor = null;
}

/**
 * Supabase is a large download, so only people who use an account get it: when
 * they have a session, or when they open a page that signs them in.
 */
export async function getClient() {
  if (!client && supabaseConfig) {
    const { browserClient } = await import("@/lib/supabase/client");
    // Another caller may have finished while this one was downloading.
    if (!client) {
      client = browserClient();
      client?.auth.onAuthStateChange((_event, next) => {
        // Supabase deadlocks if its client is called inside this callback.
        setTimeout(() => onSession(next?.user), 0);
      });
    }
  }
  return client;
}

function onSession(user: User | undefined) {
  if (!user) {
    session++;
    // The session ended, here or somewhere else. The next person to use this
    // browser shouldn't find what the member was watching.
    if (state.member) {
      details = null;
      forget(DETAILS_KEY);
    }
    loadGuest();
  } else if (user.id !== state.member?.id) {
    void loadMember(user);
  } else if (user.email && user.email !== state.member.email) {
    set({ member: { ...state.member, email: user.email } });
  }
}

/** The cookie Supabase keeps a session in. Long ones are split: ".0", ".1". */
const hasSession = () => /(?:^|;\s*)sb-[^=;]*-auth-token(?:\.0)?=/.test(document.cookie);

function connect() {
  getClient().catch((error) => {
    console.error("[library] accounts unavailable", error);
    reportFromBrowser("library.load", error);
    // Showing the guest library would look as if everything in the account was gone.
    set({ phase: "error" });
  });
}

async function loadMember(user: User) {
  if (loadingFor === user.id) return;
  const current = ++session;
  forgetAccount();
  loadingFor = user.id;
  set({ phase: "loading" });
  try {
    const supabase = await getClient();
    if (!supabase) return;
    const { loadAccount } = await import("./remote");
    const account = await loadAccount(supabase, user.id);
    if (current !== session) return;

    const details = readDetails();
    const [held] = withDetails([account.snapshot.library], details);
    base = { library: held, versions: account.snapshot.versions };
    let library = held;
    let preferences = account.preferences;
    let clash = false;
    const outboxes = keysWith(outboxPrefix(user.id));
    for (const key of outboxes) {
      const stored = read(key) as { changes?: unknown; preferences?: unknown } | null;
      const unsaved = parseUnsaved(stored?.changes);
      if (unsaved) {
        const replayed = replay(base, library, unsaved);
        library = replayed.library;
        clash ||= replayed.clash;
      }
      if (stored?.preferences) {
        preferences = parsePreferences(stored.preferences);
        preferencesChanged = true;
      }
    }

    loadedAt = Date.now();
    set({
      phase: "ready",
      member: { id: user.id, email: user.email ?? "", displayName: account.displayName },
      library,
      preferences,
      guestTitles: countGuestTitles(user.id),
    });
    // This tab has them now, so its own copy replaces those of older tabs.
    if (keepUnsaved()) forget(...outboxes.filter((key) => key !== outboxKey()));
    if (clash) notifyClash();
    if (outboxes.length > 0) void saveNow();
    refreshSoon();
  } catch (error) {
    if (current !== session) return;
    console.error("[library] load failed", error);
    reportFromBrowser("library.load", error);
    set({ phase: "error" });
  } finally {
    if (current === session) loadingFor = null;
  }
}

/** Picks up what other devices saved, and keeps what hasn't been saved from here. */
function pull(): Promise<void> {
  return enqueue(async () => {
    const current = session;
    const { member } = state;
    if (!member || !client) return;
    loadedAt = Date.now();
    try {
      const { loadAccount } = await import("./remote");
      const account = await loadAccount(client, member.id);
      if (current !== session) return;
      const fresh = keepIdentity(base, account.snapshot);
      const { library, clash } = rebase(base.library, state.library, fresh.library);
      adopt(fresh, library);
      set({
        member: { ...member, displayName: account.displayName },
        ...(preferencesChanged ? {} : { preferences: account.preferences }),
      });
      if (clash) notifyClash();
    } catch (error) {
      // What is on screen still works. The next visit to this tab tries again.
      if (current === session) console.warn("[library] couldn't check for changes", error);
    }
  });
}

/** Shows a new state of the account, with the newest details laid over both copies. */
function adopt(next: Snapshot, mine: Library) {
  const [held, library] = withDetails([next.library, mine], readDetails());
  base = { library: held, versions: next.versions };
  set({ library });
  keepUnsaved();
}

async function reload() {
  try {
    const supabase = await getClient();
    const { data } = (await supabase?.auth.getSession()) ?? { data: null };
    if (data?.session) await loadMember(data.session.user);
    else {
      session++;
      loadGuest();
    }
  } catch (error) {
    console.error("[library] load failed", error);
    reportFromBrowser("library.load", error);
    set({ phase: "error" });
  }
}

export const retryLoad = () => void reload();

// What a guest saved in this browser ----------------------------------------------------

/** Changes when the guest library does, so "keep separate" is asked again for new titles. */
const guestStamp = (library: Library) =>
  [...Object.values(library.entries), ...Object.values(library.progress), ...library.collections]
    .reduce((latest, record) => Math.max(latest, record.updatedAt), 0);

function countGuestTitles(userId: string): number {
  const guest = parseLibrary(read(LIBRARY_KEY));
  const declined = read(DECLINED_KEY) as Record<string, unknown> | null;
  if (declined?.[userId] === guestStamp(guest)) return 0;
  return new Set([
    ...Object.keys(guest.entries),
    ...Object.values(guest.progress).map((p) => String(p.anime.id)),
    ...guest.collections.flatMap((c) => c.items.map((anime) => String(anime.id))),
  ]).size;
}

/** Adds what was saved without an account to the member's library. */
export async function addGuestLibrary() {
  const guest = parseLibrary(read(LIBRARY_KEY));
  if (!state.member || !updateLibrary((library) => mergeLibraries(library, guest))) return;
  set({ guestTitles: 0 });
  // The browser's copy goes once the titles are safe: in the account, or at least
  // in this member's unsaved changes.
  await saveNow();
  if (buildRequest(base, state.library) === null || read(outboxKey()) !== null) {
    forget(LIBRARY_KEY);
    notify("Added to your account.");
  }
}

/** Leaves it in the browser, for whoever uses the site there without an account. */
export function keepGuestLibrary() {
  if (!state.member) return;
  const declined = (read(DECLINED_KEY) ?? {}) as Record<string, unknown>;
  write(DECLINED_KEY, {
    ...declined,
    [state.member.id]: guestStamp(parseLibrary(read(LIBRARY_KEY))),
  });
  set({ guestTitles: 0 });
}

// Saving -----------------------------------------------------------------------------

let saveTimer: ReturnType<typeof setTimeout> | undefined;
let saveDue = Infinity;
/** Failed tries in a row. */
let failures = 0;

let tabId: string | null = null;
const outboxKey = () => outboxPrefix(state.member?.id ?? "") + (tabId ??= newId());

/**
 * Keeps unsaved changes in the browser, so closing the tab can't lose them.
 * False when the browser refused to store them.
 */
function keepUnsaved(): boolean {
  if (!state.member) return true;
  const changes = unsavedChanges(base, state.library);
  if (changes || preferencesChanged) {
    return write(outboxKey(), {
      changes,
      ...(preferencesChanged ? { preferences: state.preferences } : {}),
    });
  }
  forget(outboxKey());
  return true;
}

function saveIn(ms: number) {
  if (!state.member) return;
  const due = Date.now() + ms;
  // An earlier save already covers this change.
  if (saveTimer !== undefined && saveDue <= due) return;
  clearTimeout(saveTimer);
  saveDue = due;
  saveTimer = setTimeout(() => void saveNow(), ms);
}

/** Sends every unsaved change. Resolves when that worked or failed. */
export function saveNow(): Promise<void> {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  return enqueue(async () => {
    const current = session;
    const { member } = state;
    if (!member || !client) return;
    try {
      const { saveLibrary, savePreferences } = await import("./remote");
      if (preferencesChanged) {
        const { preferences } = state;
        await savePreferences(client, member.id, preferences);
        if (current !== session) return;
        if (state.preferences === preferences) preferencesChanged = false;
      }
      // Again while there is something left: changes made during a save, or ones
      // that were combined with those of another device.
      for (let round = 0; round < 5; round++) {
        const sent = state.library;
        const request = buildRequest(base, sent);
        if (!request) break;
        const { reply, refused } = await saveLibrary(client, request);
        if (current !== session) return;
        const result = applyReply(
          base,
          revertRefused(base.library, sent, refused),
          revertRefused(base.library, state.library, refused),
          reply,
        );
        adopt(result.base, result.library);
        if (refused.length > 0) {
          reportFromBrowser("library.save", `${refused.length} changes refused by the database`);
          notify("A change couldn't be saved, so it was undone. Try it again.");
        } else if (result.clash) notifyClash();
      }
      keepUnsaved();
      if (failures > 1) notify("You're back online. Your changes are saved.");
      failures = 0;
      // Made while the last round was running.
      if (preferencesChanged || buildRequest(base, state.library)) saveIn(SAVE_AFTER_MS);
    } catch (error) {
      if (current !== session) return;
      console.error("[library] save failed", error);
      const kept = keepUnsaved();
      if (failures === 0) {
        if (navigator.onLine !== false) reportFromBrowser("library.save", error);
        notify(
          kept
            ? "Your changes aren't saved to your account yet. They're kept in this browser, and we'll keep trying."
            : "Your changes aren't saved yet. Keep this page open while we try again.",
        );
      }
      saveIn(RETRY_AFTER_MS[Math.min(failures++, RETRY_AFTER_MS.length - 1)]);
    }
  });
}

const notifyClash = () =>
  notify("Something here was also changed on another device. That version was kept.");

/** True when something hasn't reached the account. */
const hasUnsaved = () =>
  state.member !== null &&
  (preferencesChanged || buildRequest(base, state.library) !== null);

// Keeping details of saved titles up to date ------------------------------------------------

let details: Details | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;

function readDetails(): Details {
  if (!details) {
    details = {};
    const stored = read(DETAILS_KEY);
    for (const [id, value] of Object.entries(stored && typeof stored === "object" ? stored : {})) {
      const { anime, checkedAt } = (value ?? {}) as { anime?: unknown; checkedAt?: unknown };
      if (typeof checkedAt === "number") details[id] = { anime: parseRef(anime), checkedAt };
    }
  }
  return details;
}

function refreshSoon() {
  clearTimeout(refreshTimer);
  // After the page itself has loaded what it needs.
  refreshTimer = setTimeout(() => void refreshDetails(), 4000);
}

async function refreshDetails() {
  const current = session;
  if (state.phase !== "ready" || document.visibilityState === "hidden") return;
  // Another tab may have just done this.
  details = null;
  const ids = staleIds(state.library, readDetails(), Date.now());
  for (let i = 0; i < MAX_REFRESH_REQUESTS && i * MAX_IDS_PER_REQUEST < ids.length; i++) {
    const batch = ids
      .slice(i * MAX_IDS_PER_REQUEST, (i + 1) * MAX_IDS_PER_REQUEST)
      // In order, so that the same titles make the same address, which can be cached.
      .sort((a, b) => a - b);
    let found: unknown;
    try {
      const response = await fetch(`/api/refresh?ids=${batch.join(",")}`);
      // Busy or down. The saved details still work, and the next visit asks again.
      if (!response.ok) return;
      found = await response.json();
    } catch {
      return;
    }
    if (current !== session || !Array.isArray(found)) return;

    const checkedAt = Date.now();
    const next: Details = { ...readDetails() };
    for (const id of batch) next[id] = { anime: null, checkedAt };
    for (const value of found) {
      const anime = parseRef(value);
      if (anime && batch.includes(anime.id)) next[anime.id] = { anime, checkedAt };
    }
    applyDetails(next, checkedAt);
  }
}

function applyDetails(next: Details, now: number) {
  details = pruneDetails(next, state.library);
  // Not worth a message: without storage they are asked for again.
  write(DETAILS_KEY, details);
  const before = state.library;
  if (state.member) {
    adopt(base, before);
    const settled = settleStatuses(before, state.library, now);
    if (settled !== state.library) {
      set({ library: settled });
      keepUnsaved();
      saveIn(SAVE_AFTER_MS);
    }
  } else {
    const [fresh] = withDetails([before], details);
    const library = settleStatuses(before, fresh, now);
    set({ library });
    write(LIBRARY_KEY, library);
  }
}

// Starting -----------------------------------------------------------------------------

/** Starts the store. Call once, from the browser. Returns a cleanup function. */
export function startLibrary(onMessage: Notify): () => void {
  notify = onMessage;

  const onStorage = (event: StorageEvent) => {
    // Another tab changed the guest library.
    if (
      !state.member &&
      state.phase === "ready" &&
      (event.key === LIBRARY_KEY || event.key === PREFERENCES_KEY || event.key === null)
    ) {
      loadGuest();
    }
  };
  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      // Maybe the last moment this page runs. What doesn't get through is kept.
      if (hasUnsaved()) void saveNow();
      return;
    }
    // Someone may have signed in from another tab.
    if (!client && hasSession()) connect();
    else if (state.member && state.phase === "ready") {
      if (hasUnsaved()) void saveNow();
      if (Date.now() - loadedAt > RELOAD_AFTER_MS) void pull();
      refreshSoon();
    }
  };
  const onOnline = () => {
    if (hasUnsaved()) void saveNow();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener("online", onOnline);
  document.addEventListener("visibilitychange", onVisibility);

  if (supabaseConfig && hasSession()) connect();
  else if (!client) loadGuest();

  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", onVisibility);
    clearTimeout(refreshTimer);
  };
}

// Changes ------------------------------------------------------------------------------

/**
 * Apply a rule from `logic.ts`. Returns false while the library is still loading.
 * `later` is for playback, which reports too often to save every time.
 */
export function updateLibrary(
  change: (library: Library, now: number) => Library,
  { later = false } = {},
): boolean {
  if (state.phase !== "ready") return false;
  const before = state.library;
  const after = change(before, Date.now());
  if (after === before) return true;
  set({ library: after });

  if (state.member) {
    // A failed write isn't reported here: the account gets the change in a moment.
    keepUnsaved();
    saveIn(later ? SAVE_PLAYBACK_AFTER_MS : SAVE_AFTER_MS);
  } else {
    keepForGuest(LIBRARY_KEY, after);
  }
  return true;
}

export function updatePreferences(change: Partial<Preferences>) {
  if (state.phase !== "ready") return;
  const preferences = { ...state.preferences, ...change };
  set({ preferences });
  if (state.member) {
    preferencesChanged = true;
    keepUnsaved();
    saveIn(SAVE_AFTER_MS);
  } else {
    keepForGuest(PREFERENCES_KEY, preferences);
  }
}

export async function renameMember(displayName: string): Promise<boolean> {
  const supabase = await getClient();
  const { member } = state;
  if (!supabase || !member) return false;
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: displayName })
    .eq("id", member.id);
  if (error) return false;
  set({ member: { ...member, displayName } });
  return true;
}

/**
 * Saves a new password and signs out every other device: whoever knew the old
 * one shouldn't stay signed in. Returns what to tell the member.
 */
export async function changePassword(password: string): Promise<string> {
  const auth = (await getClient())?.auth;
  if (!auth) throw new Error("Accounts aren't set up");
  const { error } = await auth.updateUser({ password });
  if (error) throw error;
  const { error: kept } = await auth.signOut({ scope: "others" });
  return kept
    ? "Password changed. Other devices may still be signed in."
    : "Password changed. Other devices were signed out.";
}

export async function signOut() {
  // Let the last change reach the account first.
  if (hasUnsaved()) await saveNow();
  const waiting = hasUnsaved();
  const supabase = await getClient();
  const { error } = (await supabase?.auth.signOut({ scope: "local" })) ?? { error: null };
  if (error) throw error;
  if (waiting) {
    notify("Some changes couldn't be saved. They're kept in this browser until you sign in again.");
  }
}

export async function deleteAccount(): Promise<boolean> {
  const supabase = await getClient();
  const { member } = state;
  if (!supabase || !member) return false;
  const { error } = await supabase.rpc("delete_my_account");
  if (error) return false;
  session++;
  details = null;
  forget(...keysWith(outboxPrefix(member.id)), DETAILS_KEY);
  loadGuest();
  await supabase.auth.signOut({ scope: "local" });
  return true;
}

/** `crypto.randomUUID` only exists on https and localhost. */
export function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}
