import assert from "node:assert/strict";
import { test } from "node:test";

import { loadApp } from "./load-app.mjs";

const L = await loadApp("lib/library/logic.ts");
const S = await loadApp("lib/library/sync.ts");
const D = await loadApp("lib/library/details.ts");

const anime = (id, more = {}) => ({
  id, title: `Show ${id}`, cover: null, color: null, episodes: 12, format: "tv", ...more,
});
const status = (lib, id, value, now) => L.setStatus(lib, anime(id), value, now);
const list = (lib, id, name, items = []) => L.addCollection(lib, id, name, items.map((n) => anime(n)), 1);
const snapshot = (library, versions = {}) => ({ library, versions: { ...S.noVersions(), ...versions } });
const reply = (change = {}) => ({
  savedEntries: [], savedProgress: [], savedCollections: [],
  staleEntries: [], staleProgress: [], staleCollections: [], missingCollections: [],
  ...change,
});

// What is sent ---------------------------------------------------------------------

test("a request holds only what changed, with the version it was based on", () => {
  let before = status(status(L.emptyLibrary(), 1, "watching", 1), 2, "planning", 1);
  before = list(before, "c", "Comfort", [1, 2]);
  const base = snapshot(before, { entries: { 1: 7, 2: 8 }, collections: { c: 9 } });
  let mine = status(status(before, 1, "dropped", 5), 2, null, 5);
  mine = L.toggleInCollection(mine, "c", anime(1), 5);
  mine = L.toggleInCollection(mine, "c", anime(3), 6);

  const request = S.buildRequest(base, mine);
  assert.deepEqual(request.entries.map(({ anime_id, version, removed }) => [anime_id, version, !!removed]), [
    [1, 7, false], [2, 8, true],
  ]);
  // The name didn't change, so only the titles are sent.
  assert.deepEqual(request.collections, []);
  assert.deepEqual(request.items_added.map((i) => i.anime_id), [3]);
  assert.deepEqual(request.items_removed, [{ collection_id: "c", anime_id: 1 }]);
  assert.equal(S.buildRequest(base, before), null);
});

test("a big request is split, with collections before their titles", () => {
  const many = L.markWatched(L.emptyLibrary(), anime(1), Array.from({ length: 1201 }, (_, i) => i + 1), 1);
  const parts = S.splitRequest(S.buildRequest(snapshot(L.emptyLibrary()), list(many, "c", "New", [1])));
  assert.deepEqual(parts.map((p) => p.progress.length), [500, 500, 201]);
  assert.deepEqual(parts.map((p) => p.collections.length), [1, 0, 0]);
});

test("a request can be halved until one change is left, losing none", () => {
  let mine = list(L.markWatched(L.emptyLibrary(), anime(1), [1, 2, 3], 1), "c", "x", [1, 2]);
  mine = L.clearProgress(mine);
  const base = snapshot(L.markWatched(L.emptyLibrary(), anime(9), [1, 2], 1));
  const request = S.buildRequest(base, mine);
  assert.equal(request.clear_progress, true);
  const singles = [];
  (function cut(part) {
    if (S.requestSize(part) <= 1) return void singles.push(part);
    S.halve(part).forEach((half) => S.requestSize(half) > 0 && cut(half));
  })(request);
  assert.equal(singles.length, S.requestSize(request));
  assert.equal(singles.filter((s) => s.clear_progress).length, 1);
});

// Two devices ------------------------------------------------------------------------

/** Both start from `base`. Returns what each would show after combining. */
const combine = (base, mine, theirs) => S.rebase(base, mine, theirs);

test("changes to different titles are both kept", () => {
  const base = status(L.emptyLibrary(), 1, "watching", 1);
  const { library, clash } = combine(base, status(base, 2, "planning", 2), status(base, 3, "dropped", 3));
  assert.deepEqual(Object.keys(library.entries), ["1", "2", "3"]);
  assert.equal(clash, false);
});

test("different fields of one title are both kept", () => {
  const base = status(L.emptyLibrary(), 1, "watching", 1);
  const { library, clash } = combine(
    base, L.toggleFavorite(base, anime(1), 2), status(base, 1, "completed", 3),
  );
  assert.deepEqual([library.entries[1].status, library.entries[1].favorite, clash], ["completed", true, false]);
});

test("the same field changed twice: the account's version stays, and we know it", () => {
  const base = status(L.emptyLibrary(), 1, "watching", 1);
  const { library, clash } = combine(base, status(base, 1, "dropped", 9), status(base, 1, "completed", 3));
  assert.equal(library.entries[1].status, "completed");
  assert.equal(clash, true);
});

test("removing here and favoriting there keeps the favorite", () => {
  const base = status(L.emptyLibrary(), 1, "watching", 1);
  const { library } = combine(base, status(base, 1, null, 2), L.toggleFavorite(base, anime(1), 3));
  assert.deepEqual([library.entries[1].status, library.entries[1].favorite], [null, true]);
});

test("watched on either device stays watched, and the latest position wins", () => {
  const at = (lib, position, now) =>
    L.recordPlayback(lib, { anime: anime(1), episode: 1, position, duration: 1000 }, now);
  const base = at(L.emptyLibrary(), 100, 1);
  const phone = at(base, 950, 2);
  const laptop = at(base, 300, 3);
  for (const [mine, theirs] of [[phone, laptop], [laptop, phone]]) {
    const { progress } = combine(base, mine, theirs).library;
    assert.deepEqual([progress["1:1"].completed, progress["1:1"].position], [true, 300]);
  }
});

test("collections keep titles added on both devices and drop removed ones", () => {
  const base = list(L.emptyLibrary(), "c", "Comfort", [1, 2]);
  const mine = L.toggleInCollection(L.toggleInCollection(base, "c", anime(1), 2), "c", anime(3), 2);
  const theirs = L.renameCollection(L.toggleInCollection(base, "c", anime(4), 3), "c", "Cosy", 3);
  const { library, clash } = combine(base, mine, theirs);
  assert.equal(library.collections[0].name, "Cosy");
  assert.deepEqual(library.collections[0].items.map((i) => i.id), [2, 4, 3]);
  assert.equal(clash, false);
  // Deleted on the other device.
  assert.deepEqual(combine(base, mine, L.removeCollection(base, "c")), {
    library: L.emptyLibrary(), clash: true,
  });
});

// After a save -----------------------------------------------------------------------

test("a refused save is combined with the current record and can be sent again", () => {
  const held = status(L.emptyLibrary(), 1, "watching", 1);
  const base = snapshot(held, { entries: { 1: 5 } });
  const mine = L.toggleFavorite(held, anime(1), 2);
  const theirs = status(held, 1, "on_hold", 3).entries[1];
  const next = S.applyReply(base, mine, mine, reply({
    staleEntries: [{ key: "1", version: 6, current: theirs }],
  }));
  assert.deepEqual([next.library.entries[1].status, next.library.entries[1].favorite], ["on_hold", true]);
  const [change] = S.buildRequest(next.base, next.library).entries;
  assert.deepEqual([change.version, change.status, change.favorite], [6, "on_hold", true]);
});

test("a change made during a save isn't lost, and the rest is settled", () => {
  const base = snapshot(L.emptyLibrary());
  const sent = status(base.library, 1, "watching", 1);
  const mine = status(sent, 2, "planning", 2);
  const next = S.applyReply(base, sent, mine, reply({ savedEntries: [{ key: "1", version: 4 }] }));
  const request = S.buildRequest(next.base, next.library);
  assert.deepEqual(request.entries.map((e) => e.anime_id), [2]);
  assert.equal(next.base.versions.entries[1], 4);
});

test("a record removed and added again starts without its old version", () => {
  const held = status(L.emptyLibrary(), 1, "watching", 1);
  const base = snapshot(held, { entries: { 1: 5 } });
  const removed = status(held, 1, null, 2);
  const next = S.applyReply(base, removed, removed, reply());
  const again = S.buildRequest(next.base, status(next.library, 1, "planning", 3));
  assert.equal(again.entries[0].version, 0);
});

test("a title for a collection that is gone takes the collection away here too", () => {
  const held = list(L.emptyLibrary(), "c", "x", [1]);
  const mine = L.toggleInCollection(held, "c", anime(2), 2);
  const next = S.applyReply(snapshot(held, { collections: { c: 3 } }), mine, mine, reply({
    missingCollections: ["c"],
  }));
  assert.deepEqual(next.library.collections, []);
  assert.equal(next.clash, true);
  assert.equal(S.buildRequest(next.base, next.library), null);
});

test("changes the database won't take are undone, and only those", () => {
  const held = status(L.emptyLibrary(), 1, "watching", 1);
  const mine = status(status(held, 1, "dropped", 2), 2, "planning", 2);
  const refused = [{ ...S.buildRequest(snapshot(held), mine) }];
  refused[0].entries = refused[0].entries.filter((e) => e.anime_id === 1);
  const after = S.revertRefused(held, mine, refused);
  assert.equal(after.entries[1], held.entries[1]);
  assert.equal(after.entries[2], mine.entries[2]);
});

// Changes kept in the browser -----------------------------------------------------------

const stored = (value) => S.parseUnsaved(JSON.parse(JSON.stringify(value)));

test("unsaved changes survive a closed tab, also removals", () => {
  let held = L.markWatched(status(L.emptyLibrary(), 1, "watching", 1), anime(1), [1, 2], 1);
  held = list(held, "c", "x", [1]);
  const versions = { entries: { 1: 3 }, progress: { "1:1": 4, "1:2": 5 }, collections: { c: 6 } };
  const base = snapshot(held, versions);
  let mine = L.removeProgress(status(held, 2, "planning", 2), 1, 1);
  mine = L.toggleInCollection(mine, "c", anime(2), 3);
  const kept = stored(S.unsavedChanges(base, mine));
  // Only what differs is kept.
  assert.deepEqual(Object.keys(kept.mine.entries), ["2"]);

  // A new tab reads fresh copies of the same records.
  const fresh = snapshot(L.parseLibrary(JSON.parse(JSON.stringify(held))), versions);
  const { library, clash } = S.replay(fresh, fresh.library, kept);
  assert.equal(clash, false);
  assert.deepEqual(Object.keys(library.progress), ["1:2"]);
  assert.equal(library.entries[2].status, "planning");
  assert.deepEqual(library.collections[0].items.map((i) => i.id), [1, 2]);
  assert.equal(library.entries[1], fresh.library.entries[1]);
});

test("nothing to keep means nothing is stored, and damaged storage is ignored", () => {
  const base = snapshot(status(L.emptyLibrary(), 1, "watching", 1));
  assert.equal(S.unsavedChanges(base, base.library), null);
  for (const junk of [null, 5, "x", {}, { mine: {} }, { base: {}, mine: {} }]) {
    assert.equal(S.parseUnsaved(junk), null);
  }
});

test("records that didn't change keep their identity when the account is read again", () => {
  const held = list(status(status(L.emptyLibrary(), 1, "watching", 1), 2, "planning", 1), "c", "x", [1]);
  const known = snapshot(held, { entries: { 1: 1, 2: 2 } });
  const copy = L.parseLibrary(JSON.parse(JSON.stringify(status(held, 2, "dropped", 5))));
  const next = S.keepIdentity(known, snapshot(copy, { entries: { 1: 1, 2: 9 } })).library;
  assert.equal(next.entries[1], held.entries[1]);
  assert.equal(next.entries[2].status, "dropped");
  assert.equal(next.collections[0], held.collections[0]);
});

// Details ---------------------------------------------------------------------------------

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = 1_800_000_000_000;

test("details are asked for again by how soon they can change", () => {
  const refs = {
    1: anime(1, { status: "finished", nextAiringEpisode: null }),
    2: anime(2, { status: "airing", nextAiringEpisode: { episode: 2, airingAt: NOW / 1000 + 9e5 } }),
    3: anime(3, { status: "airing", nextAiringEpisode: { episode: 2, airingAt: NOW / 1000 - 60 } }),
  };
  let lib = L.emptyLibrary();
  for (const ref of Object.values(refs)) lib = L.setStatus(lib, ref, "planning", 1);
  const seen = (age) =>
    Object.fromEntries(Object.values(refs).map((a) => [a.id, { anime: a, checkedAt: NOW - age }]));
  assert.deepEqual(D.staleIds(lib, {}, NOW), [1, 2, 3]);
  assert.deepEqual(D.staleIds(lib, seen(HOUR / 2), NOW), []);
  assert.deepEqual(D.staleIds(lib, seen(2 * HOUR), NOW), [3]);
  assert.deepEqual(D.staleIds(lib, seen(2 * DAY), NOW), [2, 3]);
  assert.deepEqual(D.staleIds(lib, seen(15 * DAY), NOW), [1, 2, 3]);
  // Not in the catalog: not asked for on every visit.
  assert.deepEqual(D.staleIds(L.setStatus(L.emptyLibrary(), refs[2], "planning", 1), { 2: { anime: null, checkedAt: NOW - 2 * DAY } }, NOW), []);
  const watching = L.setStatus(lib, refs[3], "watching", 2);
  assert.deepEqual(D.staleIds(watching, {}, NOW), [3, 1, 2]);
});

test("newer details don't count as a change to save", () => {
  const held = list(L.markWatched(L.emptyLibrary(), anime(1), [1], 1), "c", "x", [1, 2]);
  const mine = status(held, 2, "planning", 2);
  const details = { 1: { anime: anime(1, { title: "Renamed", episodes: 24 }), checkedAt: NOW } };
  const [base, library] = D.withDetails([held, mine], details);
  assert.equal(library.progress["1:1"].anime.title, "Renamed");
  assert.equal(library.collections[0].items[0].episodes, 24);
  assert.deepEqual(
    S.buildRequest(snapshot(base), library).entries.map((e) => e.anime_id), [2],
  );
  // Nothing newer: the same records, not copies.
  assert.equal(D.withDetails([held], {})[0].entries[1], held.entries[1]);
});

test("a status follows the episode count", () => {
  const settle = (lib, episodes) => {
    const [fresh] = D.withDetails([lib], { 1: { anime: anime(1, { episodes }), checkedAt: NOW } });
    return D.settleStatuses(lib, fresh, NOW).entries[1].status;
  };
  const finished = L.markWatched(L.emptyLibrary(), anime(1), [12], 1);
  assert.equal(finished.entries[1].status, "completed");
  assert.equal(settle(finished, 24), "watching");
  assert.equal(settle(finished, 12), "completed");
  const unknown = L.markWatched(L.emptyLibrary(), anime(1, { episodes: null }), [12], 1);
  assert.equal(settle(unknown, 12), "completed");
  assert.equal(settle(unknown, 13), "watching");
  // Picked by hand, without ticking episodes off. That was on purpose.
  assert.equal(settle(status(L.emptyLibrary(), 1, "completed", 1), 24), "completed");
});
