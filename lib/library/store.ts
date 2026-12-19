import { useSyncExternalStore } from "react";
import type { SupabaseClient, User } from "@supabase/supabase-js";

import { supabaseConfig } from "@/lib/supabase/config";
import type { Database } from "@/lib/supabase/types";

import {
  DEFAULT_PREFERENCES,
  diffLibrary,
  emptyLibrary,
  mergeLibraries,
  parseLibrary,
  parsePreferences,
} from "./logic";
import type { Library, Preferences } from "./types";

/**
 * The visitor's library, shared by every component.
 *
 * Guests: kept in this browser's storage. Members: kept in Supabase. Signing in
 * moves the browser's library into the account, then empties the browser copy.
 *
 * Changes show at once and are saved in order behind the scenes. If a save
 * fails, the saved state is loaded again and the person is told.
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
}

const LIBRARY_KEY = "anidevv:library:v1";
const PREFERENCES_KEY = "anidevv:preferences:v1";

const INITIAL: State = {
  phase: "loading",
  member: null,
  library: emptyLibrary(),
  preferences: DEFAULT_PREFERENCES,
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

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    notify("This browser is blocking or out of storage, so the change won't be kept.");
  }
}

function loadGuest() {
  set({
    phase: "ready",
    member: null,
    library: parseLibrary(read(LIBRARY_KEY)),
    preferences: parsePreferences(read(PREFERENCES_KEY)),
  });
}

// Account ---------------------------------------------------------------------------

let client: SupabaseClient<Database> | null = null;
/** Saves run one after another, so an older change can't land after a newer one. */
let saving: Promise<void> = Promise.resolve();
/** Increases on every sign-in or sign-out, so a slow load can't overwrite a newer one. */
let session = 0;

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
    loadGuest();
  });
}

async function loadMember(user: User) {
  const current = ++session;
  set({ phase: "loading" });
  try {
    const supabase = await getClient();
    if (!supabase) return;
    const { loadAccount, saveChanges } = await import("./remote");
    const account = await loadAccount(supabase, user.id);
    if (current !== session) return;

    const guest = parseLibrary(read(LIBRARY_KEY));
    const library = mergeLibraries(account.library, guest);
    const changes = diffLibrary(account.library, library);
    const moved = changes.entries.length + changes.progress.length + changes.collections.length;
    if (moved > 0) await saveChanges(supabase, user.id, changes);
    localStorage.removeItem(LIBRARY_KEY);
    if (current !== session) return;

    set({
      phase: "ready",
      member: {
        id: user.id,
        email: user.email ?? "",
        displayName: account.displayName,
      },
      library,
      preferences: account.preferences,
    });
    if (moved > 0) notify("Your saved anime moved to your account.");
  } catch (error) {
    if (current !== session) return;
    console.error("[library] load failed", error);
    set({ phase: "error" });
  }
}

async function reload() {
  const supabase = await getClient();
  const { data } = (await supabase?.auth.getSession()) ?? { data: null };
  if (data?.session) await loadMember(data.session.user);
  else {
    session++;
    loadGuest();
  }
}

export const retryLoad = () => void reload();

/** Starts the store. Call once, from the browser. Returns a cleanup function. */
export function startLibrary(onMessage: Notify): () => void {
  notify = onMessage;

  const onStorage = (event: StorageEvent) => {
    // Another tab changed the guest library.
    if (!state.member && state.phase === "ready" && event.key?.startsWith("anidevv:")) {
      loadGuest();
    }
  };
  // Someone may have signed in from another tab.
  const onVisible = () => {
    if (!client && document.visibilityState === "visible" && hasSession()) connect();
  };
  window.addEventListener("storage", onStorage);
  document.addEventListener("visibilitychange", onVisible);

  if (supabaseConfig && hasSession()) connect();
  else if (!client) loadGuest();

  return () => {
    window.removeEventListener("storage", onStorage);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

// Changes ------------------------------------------------------------------------------

function save(task: (supabase: SupabaseClient<Database>, userId: string) => Promise<void>) {
  const userId = state.member?.id;
  const current = session;
  saving = saving.then(async () => {
    const supabase = await getClient();
    if (!supabase || !userId || current !== session) return;
    try {
      await task(supabase, userId);
    } catch (error) {
      console.error("[library] save failed", error);
      notify("That change couldn't be saved. Check your connection and try again.");
      await reload();
    }
  });
}

/** Apply a rule from `logic.ts`. Returns false while the library is still loading. */
export function updateLibrary(change: (library: Library, now: number) => Library): boolean {
  if (state.phase !== "ready") return false;
  const before = state.library;
  const after = change(before, Date.now());
  if (after === before) return true;
  set({ library: after });

  if (state.member) {
    save(async (supabase, userId) => {
      const { saveChanges } = await import("./remote");
      await saveChanges(supabase, userId, diffLibrary(before, after));
    });
  } else {
    write(LIBRARY_KEY, after);
  }
  return true;
}

export function updatePreferences(change: Partial<Preferences>) {
  if (state.phase !== "ready") return;
  const preferences = { ...state.preferences, ...change };
  set({ preferences });
  if (state.member) {
    save(async (supabase, userId) => {
      const { error } = await supabase
        .from("profiles")
        .update({ preferences })
        .eq("id", userId);
      if (error) throw new Error(error.message);
    });
  } else {
    write(PREFERENCES_KEY, preferences);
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

export async function signOut() {
  // Let the last change reach the account first.
  await saving;
  const supabase = await getClient();
  await supabase?.auth.signOut({ scope: "local" });
}

export async function deleteAccount(): Promise<boolean> {
  const supabase = await getClient();
  if (!supabase) return false;
  const { error } = await supabase.rpc("delete_my_account");
  if (error) return false;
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
