import assert from "node:assert/strict";
import { test } from "node:test";

import { loadApp } from "./load-app.mjs";

const L = await loadApp("lib/library/logic.ts");
const { toRef } = await loadApp("lib/format.ts");
/** Unix seconds, for the rules that depend on what has aired. */
const NOW = 1_800_000_000;

const anime = (id, episodes = 12) => ({
  id, title: `Show ${id}`, cover: null, color: null, episodes, format: "tv",
});
const play = (lib, a, episode, position, duration, now) =>
  L.recordPlayback(lib, { anime: a, episode, position, duration }, now);

test("starting an episode moves a planned title to watching", () => {
  let lib = L.setStatus(L.emptyLibrary(), anime(1), "planning", 1);
  lib = play(lib, anime(1), 1, 60, 1400, 2);
  assert.equal(lib.entries[1].status, "watching");
  assert.equal(lib.progress["1:1"].completed, false);
});

test("the last 10% counts as watched, and watched is kept on a rewatch", () => {
  let lib = play(L.emptyLibrary(), anime(1), 1, 1260, 1400, 1);
  assert.equal(lib.progress["1:1"].completed, true);
  lib = play(lib, anime(1), 1, 30, 1400, 2);
  assert.equal(lib.progress["1:1"].completed, true);
  assert.equal(L.resumePosition(lib.progress["1:1"]), 30);
});

test("finishing the final episode completes the title, and it stays completed", () => {
  let lib = L.markWatched(L.emptyLibrary(), anime(1), [12], 1);
  assert.equal(lib.entries[1].status, "completed");
  lib = play(lib, anime(1), 1, 60, 1400, 2);
  assert.equal(lib.entries[1].status, "completed");
});

test("an unknown episode count never completes a title by itself", () => {
  const lib = L.markWatched(L.emptyLibrary(), anime(1, null), [1], 1);
  assert.equal(lib.entries[1].status, "watching");
});

test("bad player readings are ignored", () => {
  const lib = L.emptyLibrary();
  assert.equal(play(lib, anime(1), 1, 5, NaN, 1), lib);
  assert.equal(play(lib, anime(1), 1, 5, 0, 1), lib);
  assert.equal(play(lib, anime(1), 1, 5, Infinity, 1), lib);
});

test("resume skips the first seconds and the credits", () => {
  const at = (position) => L.resumePosition(play(L.emptyLibrary(), anime(1), 1, position, 1000, 1).progress["1:1"]);
  assert.deepEqual([at(5), at(500), at(950)], [0, 500, 0]);
  assert.equal(L.resumePosition(undefined), 0);
});

test("continue watching: newest first, next episode, nothing paused or finished", () => {
  let lib = L.emptyLibrary();
  lib = play(lib, anime(1), 3, 500, 1400, 10);
  lib = L.markWatched(lib, anime(2), [1, 2], 20);
  lib = L.markWatched(lib, anime(3), [12], 30);
  lib = play(lib, anime(4), 1, 500, 1400, 40);
  lib = L.setStatus(lib, anime(4), "dropped", 41);
  const items = L.continueWatching(lib, NOW);
  assert.deepEqual(items.map((i) => [i.anime.id, i.episode, i.progress !== null]), [
    [2, 3, false],
    [1, 3, true],
  ]);
});

test("continue watching skips episodes already ticked off", () => {
  let lib = L.markWatched(L.emptyLibrary(), anime(1), [3, 4], 1);
  lib = L.markWatched(lib, anime(1), [2], 2);
  assert.equal(L.nextUp(lib, anime(1), NOW).episode, 5);
});

test("an entry disappears when it has no status and isn't a favorite", () => {
  let lib = L.toggleFavorite(L.emptyLibrary(), anime(1), 1);
  lib = L.setStatus(lib, anime(1), "watching", 2);
  lib = L.setStatus(lib, anime(1), null, 3);
  assert.equal(lib.entries[1].favorite, true);
  lib = L.toggleFavorite(lib, anime(1), 4);
  assert.deepEqual(lib.entries, {});
});

test("merging keeps the newest record from either side", () => {
  const account = L.setStatus(L.setStatus(L.emptyLibrary(), anime(1), "dropped", 5), anime(2), "watching", 5);
  const browser = L.setStatus(L.setStatus(L.emptyLibrary(), anime(1), "watching", 9), anime(2), "dropped", 1);
  const merged = L.mergeLibraries(account, browser);
  assert.equal(merged.entries[1].status, "watching");
  assert.equal(merged.entries[2].status, "watching");
});

test("merging joins collections with the same name and loses no title", () => {
  const account = L.addCollection(L.emptyLibrary(), "a", "Comfort", [anime(1)], 1);
  const browser = L.addCollection(
    L.addCollection(L.emptyLibrary(), "b", "comfort", [anime(1), anime(2)], 2), "c", "New", [], 2);
  const merged = L.mergeLibraries(account, browser);
  assert.deepEqual(merged.collections.map((c) => [c.id, c.items.map((i) => i.id)]), [
    ["a", [1, 2]],
    ["c", []],
  ]);
});

test("a merge with nothing new saves nothing", () => {
  const account = L.addCollection(L.setStatus(L.emptyLibrary(), anime(1), "watching", 5), "a", "x", [], 1);
  const changes = L.diffLibrary(account, L.mergeLibraries(account, L.emptyLibrary()));
  assert.deepEqual(changes, {
    entries: [], removedEntries: [], progress: [], removedProgress: [],
    progressCleared: false, collections: [], removedCollections: [],
  });
});

test("the difference lists only what changed", () => {
  let before = L.setStatus(L.emptyLibrary(), anime(1), "watching", 1);
  before = L.setStatus(before, anime(2), "watching", 1);
  let after = L.markWatched(before, anime(2), [1], 2);
  after = L.setStatus(after, anime(1), null, 3);
  const changes = L.diffLibrary(before, after);
  assert.deepEqual(changes.removedEntries, [1]);
  assert.deepEqual(changes.entries, []);
  assert.deepEqual(changes.progress.map((p) => p.episode), [1]);
});

test("clearing history is one change, not one per episode", () => {
  const before = L.markWatched(L.emptyLibrary(), anime(1), [1, 2, 3], 1);
  assert.equal(L.diffLibrary(before, L.clearProgress(before)).progressCleared, true);
  const one = L.markWatched(L.emptyLibrary(), anime(1), [1], 1);
  const diff = L.diffLibrary(one, L.removeProgress(one, 1, 1));
  assert.equal(diff.progressCleared, false);
  assert.equal(diff.removedProgress.length, 1);
});

test("collections: names are compared without case, items toggle", () => {
  let lib = L.addCollection(L.emptyLibrary(), "a", "Rainy days", [], 1);
  assert.equal(L.hasCollectionNamed(lib, "RAINY DAYS"), true);
  assert.equal(L.hasCollectionNamed(lib, "rainy days", "a"), false);
  lib = L.toggleInCollection(lib, "a", anime(1), 2);
  assert.equal(lib.collections[0].items.length, 1);
  lib = L.toggleInCollection(lib, "a", anime(1), 3);
  assert.equal(lib.collections[0].items.length, 0);
  assert.equal(L.cleanCollectionName("  a   b "), "a b");
});

test("saved data survives a round trip, and damaged data is dropped", () => {
  let lib = L.markWatched(L.emptyLibrary(), anime(1), [1], 5);
  lib = L.addCollection(lib, "a", "x", [anime(2)], 6);
  assert.deepEqual(L.parseLibrary(JSON.parse(JSON.stringify(lib))), lib);

  for (const junk of [null, 5, "x", [], { entries: 3, progress: [null], collections: {} }]) {
    assert.deepEqual(L.parseLibrary(junk), L.emptyLibrary());
  }
  const partly = L.parseLibrary({
    entries: { 1: { anime: anime(1), status: "nonsense", favorite: "yes" }, 2: { anime: { id: -1, title: "x" } } },
    progress: { a: { anime: anime(1), episode: 0 }, b: { anime: anime(1), episode: 2, position: -5 } },
  });
  assert.deepEqual(Object.keys(partly.entries), ["1"]);
  assert.equal(partly.entries[1].status, null);
  assert.equal(partly.progress["1:2"].position, 0);
});

test("preferences fall back to the defaults", () => {
  assert.deepEqual(L.parsePreferences({ autoplayNext: "no", playbackRate: 9 }), L.DEFAULT_PREFERENCES);
  const saved = { autoplayNext: false, playbackRate: 1.5, audioLanguage: "pt-BR" };
  assert.deepEqual(L.parsePreferences(saved), saved);
  assert.equal(L.parsePreferences({ audioLanguage: "<script>" }).audioLanguage, null);
});

test("reporting the same moment twice changes nothing", () => {
  const lib = play(L.emptyLibrary(), anime(1), 1, 60, 1400, 1);
  assert.equal(play(lib, anime(1), 1, 60, 1400, 2), lib);
});

test("continue watching never offers an episode that isn't out", () => {
  const airing = {
    ...anime(1), status: "airing", nextAiringEpisode: { episode: 4, airingAt: NOW + 60 },
  };
  const lib = L.markWatched(L.emptyLibrary(), airing, [3], 1);
  assert.equal(L.nextUp(lib, airing, NOW), null);
  assert.deepEqual(L.continueWatching(lib, NOW), []);
  // The broadcast happened after the title was saved.
  assert.equal(L.nextUp(lib, airing, NOW + 60).episode, 4);
  assert.equal(L.lastWatched(lib, 1).episode, 3);
  assert.equal(L.lastWatched(lib, 2), null);
});

test("saved titles keep only values that are safe to show", () => {
  const ref = L.parseRef({
    ...anime(1), cover: "https://evil.test/x.png", color: "red;background:url(x)",
    episodes: 10 ** 9, status: "nonsense",
  });
  assert.deepEqual([ref.cover, ref.color, ref.episodes, "status" in ref], [null, null, null, false]);
  // Covers from before the site had its own catalog wait for their new address.
  assert.equal(L.parseRef({ ...anime(1), cover: "https://s4.anilist.co/file/a.jpg" }).cover, null);
  const good = {
    ...anime(1), cover: "https://media.kitsu.app/anime/1/a.jpg", color: "#e4a15d",
    fallbackCovers: ["https://cdn.myanimelist.net/images/anime/1/a.jpg"],
    status: "airing", nextAiringEpisode: { episode: 2, airingAt: NOW },
  };
  assert.deepEqual(L.parseRef(good), good);
  assert.equal(
    L.parseRef({ ...good, fallbackCovers: ["https://evil.test/image.jpg", 5] }).fallbackCovers,
    undefined,
  );
});

test("a title without any cover is saved without one", () => {
  const ref = toRef({
    id: 1, title: { romaji: "Show", english: null, native: null }, episodes: null, format: "tv", status: "finished",
    coverImage: { extraLarge: null, large: null, others: null, color: null }, nextAiringEpisode: null,
  });
  assert.deepEqual([ref.cover, "fallbackCovers" in ref], [null, false]);
});

test("a record saved with one alternative cover keeps it", () => {
  const { fallbackCovers: [other], ...ref } = {
    ...anime(1), cover: null, fallbackCovers: ["https://cdn.myanimelist.net/images/anime/1/a.jpg"],
  };
  assert.deepEqual(L.parseRef({ ...ref, fallbackCover: other }).fallbackCovers, [other]);
});

test("a saved title keeps the other providers' covers for when its own fails", () => {
  const ref = toRef({
    id: 1,
    title: { romaji: "Show", english: null, native: null },
    coverImage: {
      extraLarge: "https://cdn.myanimelist.net/images/anime/1/large.jpg",
      large: "https://media.kitsu.app/anime/1/poster.jpg",
      others: ["https://media.kitsu.app/anime/1/poster.jpg", "https://evil.test/a.jpg", "https://simkl.in/posters/1.jpg"],
      color: null,
    },
    episodes: null,
    format: "tv",
    status: "finished",
    nextAiringEpisode: null,
  });
  assert.deepEqual([ref.cover, ref.fallbackCovers], [
    "https://cdn.myanimelist.net/images/anime/1/large.jpg",
    ["https://media.kitsu.app/anime/1/poster.jpg", "https://simkl.in/posters/1.jpg"],
  ]);
});
