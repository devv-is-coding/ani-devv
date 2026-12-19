/** The library store with a made-up account: a small copy of what Supabase answers. */
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { loadApp } from "./load-app.mjs";

const USER = { id: "user-1", email: "a@example.test" };
const anime = (id) => ({ id, title: `Show ${id}`, cover: null, color: null, episodes: 12, format: "tv" });
const LIBRARY = "anidevv:library:v1";

let account;
let listeners;
let L;
let messages;

/** Versions and refusals work as in supabase/migrations. tests/db proves the real one. */
function makeAccount() {
  let version = 0;
  const entries = new Map();
  return {
    entries,
    offline: false,
    refuse: null,
    saves: 0,
    preferences: {},
    onAuth: null,
    put(id, change) {
      entries.set(id, {
        anime_id: id, status: null, favorite: false, anime: anime(id),
        updated_at: new Date().toISOString(), ...entries.get(id), ...change, version: ++version,
      });
    },
    save(changes) {
      this.saves++;
      if (this.offline) return { error: { message: "Failed to fetch" } };
      if (changes.entries.some((e) => e.anime_id === this.refuse)) {
        return { error: { message: "value out of range", code: "22003" } };
      }
      const answer = { saved: [], stale: [] };
      for (const change of changes.entries) {
        const current = entries.get(change.anime_id) ?? null;
        if ((current?.version ?? 0) !== change.version) {
          answer.stale.push({ anime_id: change.anime_id, current });
        } else if (change.removed) entries.delete(change.anime_id);
        else {
          this.put(change.anime_id, { status: change.status, favorite: change.favorite });
          answer.saved.push({ anime_id: change.anime_id, version });
        }
      }
      const none = { saved: [], stale: [] };
      return {
        data: { entries: answer, progress: none, collections: none, missing_collections: [] },
      };
    },
  };
}

function client() {
  const read = (table) => {
    const result = async () =>
      account.offline
        ? { data: null, error: { message: "Failed to fetch" } }
        : { data: table === "library_entries" ? [...account.entries.values()] : [], error: null };
    const query = {
      select: () => query,
      order: () => query,
      range: result,
      eq: () => query,
      single: async () => ({
        ...(await result()),
        data: { display_name: "Ana", preferences: account.preferences },
      }),
      update: ({ preferences }) => ({
        eq: async () => {
          if (account.offline) return { error: { message: "Failed to fetch" } };
          account.preferences = preferences;
          return { error: null };
        },
      }),
    };
    return query;
  };
  return {
    from: read,
    rpc: async (_name, { changes }) => ({ data: null, error: null, ...account.save(changes) }),
    auth: {
      onAuthStateChange: (listener) => (account.onAuth = listener),
      signOut: async () => {
        account.onAuth("SIGNED_OUT", null);
        return { error: null };
      },
      getSession: async () => ({ data: { session: { user: USER } } }),
    },
  };
}

const wait = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

/** A new tab. With the same storage it is the same browser. */
async function openTab({ signedIn = true, storage = new Map() } = {}) {
  listeners = {};
  messages = [];
  const target = { addEventListener: (name, fn) => (listeners[name] = fn), removeEventListener() {} };
  globalThis.localStorage = new Proxy(
    {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => void storage.set(key, String(value)),
      removeItem: (key) => void storage.delete(key),
    },
    { ownKeys: () => [...storage.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) },
  );
  globalThis.window = target;
  globalThis.document = {
    ...target, visibilityState: "visible", cookie: signedIn ? "sb-x-auth-token=1" : "",
  };
  globalThis.fetch = async () => new Response("[]");
  globalThis.__client = client();
  const store = await loadApp("lib/library/store.ts", {
    stubs: {
      "@/lib/supabase/config": "export const supabaseConfig = {};",
      "@/lib/supabase/client": "export const browserClient = () => globalThis.__client;",
      "@/lib/monitoring/browser": "export const reportFromBrowser = () => {};",
    },
  });
  const stop = store.startLibrary((message) => messages.push(message));
  if (signedIn) {
    await wait();
    account.onAuth("INITIAL_SESSION", { user: USER });
    await wait();
  }
  return { store, storage, stop, entry: (id) => store.getLibraryState().library.entries[id] };
}

const setStatus = (tab, id, status) =>
  tab.store.updateLibrary((library, now) => L.setStatus(library, anime(id), status, now));

beforeEach(async (t) => {
  t.mock?.method(console, "error", () => {});
  L ??= await loadApp("lib/library/logic.ts");
  account = makeAccount();
});

test("a change reaches the account, and the browser keeps no copy afterwards", async () => {
  const tab = await openTab();
  assert.equal(tab.store.getLibraryState().phase, "ready");
  setStatus(tab, 1, "watching");
  assert.equal([...tab.storage.keys()].some((key) => key.includes("unsaved")), true);
  await tab.store.saveNow();
  assert.equal(account.entries.get(1).status, "watching");
  assert.equal([...tab.storage.keys()].some((key) => key.includes("unsaved")), false);
  tab.stop();
});

test("two devices changing one title keep both changes", async () => {
  account.put(1, { status: "watching" });
  const tab = await openTab();
  account.put(1, { status: "on_hold" });
  tab.store.updateLibrary((library, now) => L.toggleFavorite(library, anime(1), now));
  await tab.store.saveNow();
  const saved = account.entries.get(1);
  assert.deepEqual([saved.status, saved.favorite], ["on_hold", true]);
  assert.equal(tab.entry(1).status, "on_hold");
  tab.stop();
});

test("offline changes are kept, survive a closed tab, and are saved by the next one", async () => {
  const tab = await openTab();
  account.offline = true;
  setStatus(tab, 1, "watching");
  await tab.store.saveNow();
  assert.equal(tab.entry(1).status, "watching");
  assert.match(messages.join(), /keep trying/);
  tab.stop();

  account.offline = false;
  account.put(2, { status: "dropped" });
  const next = await openTab({ storage: tab.storage });
  await wait();
  assert.equal(account.entries.get(1).status, "watching");
  assert.equal(next.entry(2).status, "dropped");
  assert.equal([...tab.storage.keys()].some((key) => key.includes("unsaved")), false);
  next.stop();
});

test("coming back online saves what was waiting", async () => {
  const tab = await openTab();
  account.offline = true;
  setStatus(tab, 1, "watching");
  await tab.store.saveNow();
  account.offline = false;
  listeners.online();
  await wait();
  assert.equal(account.entries.get(1).status, "watching");
  tab.stop();
});

test("coming back to the tab shows what another device saved", async (t) => {
  const tab = await openTab();
  account.put(7, { status: "completed" });
  t.mock.method(Date, "now", () => new Date().getTime() + 120_000);
  listeners.visibilitychange();
  await wait();
  assert.equal(tab.entry(7).status, "completed");
  tab.stop();
});

test("one change the database refuses doesn't hold back the others", async () => {
  const tab = await openTab();
  account.refuse = 666;
  for (const id of [1, 666, 2]) setStatus(tab, id, "planning");
  await tab.store.saveNow();
  assert.deepEqual([...account.entries.keys()].sort(), [1, 2]);
  assert.equal(tab.entry(666), undefined);
  assert.match(messages.join(), /couldn't be saved/);
  tab.stop();
});

test("playback is saved to the account now and then, not every time", async () => {
  const tab = await openTab();
  const before = account.saves;
  for (let i = 0; i < 5; i++) {
    tab.store.updateLibrary((library, now) => L.setStatus(library, anime(i + 1), "watching", now), { later: true });
  }
  await wait(600);
  assert.equal(account.saves, before);
  await tab.store.saveNow();
  assert.equal(account.saves, before + 1);
  tab.stop();
});

test("a guest's list never moves into an account without asking", async () => {
  const guest = L.setStatus(L.emptyLibrary(), anime(5), "watching", 50);
  const storage = new Map([[LIBRARY, JSON.stringify(guest)]]);
  const tab = await openTab({ storage });
  assert.equal(tab.entry(5), undefined);
  assert.equal(tab.store.getLibraryState().guestTitles, 1);

  tab.store.keepGuestLibrary();
  assert.equal(tab.store.getLibraryState().guestTitles, 0);
  tab.stop();
  const again = await openTab({ storage });
  assert.equal(again.store.getLibraryState().guestTitles, 0);
  assert.equal(account.entries.size, 0);
  assert.ok(storage.has(LIBRARY));
  again.stop();
});

test("a guest's list moves when the member says so", async () => {
  const guest = L.setStatus(L.emptyLibrary(), anime(5), "watching", 50);
  const tab = await openTab({ storage: new Map([[LIBRARY, JSON.stringify(guest)]]) });
  await tab.store.addGuestLibrary();
  assert.equal(account.entries.get(5).status, "watching");
  assert.equal(tab.storage.has(LIBRARY), false);
  tab.stop();
});

test("signing out saves first and leaves nothing of the member on screen", async () => {
  const tab = await openTab();
  setStatus(tab, 1, "watching");
  await tab.store.signOut();
  await wait();
  assert.equal(account.entries.get(1).status, "watching");
  const state = tab.store.getLibraryState();
  assert.deepEqual([state.member, state.library], [null, L.emptyLibrary()]);
  assert.deepEqual([...tab.storage.keys()], []);
  tab.stop();
});

test("playback settings are saved to the account", async () => {
  const tab = await openTab();
  tab.store.updatePreferences({ playbackRate: 1.5 });
  await tab.store.saveNow();
  assert.equal(account.preferences.playbackRate, 1.5);
  tab.stop();
});

test("an account that doesn't load shows an error, not an empty library", async () => {
  account.offline = true;
  const tab = await openTab();
  assert.equal(tab.store.getLibraryState().phase, "error");
  assert.equal(setStatus(tab, 1, "watching"), false);
  account.offline = false;
  tab.store.retryLoad();
  await wait();
  assert.equal(tab.store.getLibraryState().phase, "ready");
  tab.stop();
});

test("guests are told when the browser won't keep a change", async () => {
  const tab = await openTab({ signedIn: false });
  globalThis.localStorage = { getItem: () => null, setItem() { throw new Error("quota"); } };
  setStatus(tab, 1, "watching");
  assert.match(messages.join(), /won't be kept/);
  tab.stop();
});
