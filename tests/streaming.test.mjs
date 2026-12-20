import assert from "node:assert/strict";
import { test } from "node:test";

import { loadApp } from "./load-app.mjs";

const { airedCount, episodeState, mergeEpisodes } = await loadApp("lib/streaming/episodes.ts");
const { parseSkips, parseSubtitles } = await loadApp("lib/streaming/providers/owned.ts");

const AIRS = 1_800_000_000;
const show = (change = {}) => ({
  status: "airing",
  episodes: 12,
  nextAiringEpisode: { episode: 6, airingAt: AIRS },
  ...change,
});

test("an episode counts from the second it airs, not before", () => {
  assert.equal(airedCount(show(), AIRS - 1), 5);
  assert.equal(airedCount(show(), AIRS), 6);
  assert.equal(airedCount(show(), AIRS + 86_400 * 30), 6);
  assert.equal(episodeState(show(), 6, AIRS - 1), "upcoming");
  assert.equal(episodeState(show(), 6, AIRS), "out");
  assert.equal(episodeState(show(), 7, AIRS), "upcoming");
});

test("the first and last episode are counted right", () => {
  const first = show({ status: "upcoming", nextAiringEpisode: { episode: 1, airingAt: AIRS } });
  assert.equal(airedCount(first, AIRS - 1), 0);
  assert.equal(airedCount(first, AIRS), 1);
  const beyond = show({ nextAiringEpisode: { episode: 13, airingAt: AIRS } });
  assert.equal(airedCount(beyond, AIRS), 12);
});

test("without a next date, only a finished or upcoming show is known", () => {
  const count = (status, episodes = 12) =>
    airedCount({ status, episodes, nextAiringEpisode: null }, AIRS);
  assert.equal(count("finished"), 12);
  assert.equal(count("upcoming"), 0);
  for (const status of ["airing", "hiatus", "cancelled"]) assert.equal(count(status), null, status);
  assert.equal(count("finished", null), null);
  assert.equal(
    episodeState({ status: "hiatus", episodes: 12, nextAiringEpisode: null }, 3, AIRS),
    "unknown",
  );
});

test("without a next date, the episodes that were broadcast count, not the planned ones", () => {
  const known = { status: "airing", episodes: 12, nextAiringEpisode: null, airedEpisodes: 4 };
  assert.equal(airedCount(known, AIRS), 4);
  assert.equal(airedCount({ ...known, status: "hiatus", episodes: null }, AIRS), 4);
  assert.equal(airedCount({ ...known, airedEpisodes: 14 }, AIRS), 12);
  assert.equal(airedCount({ ...known, airedEpisodes: null }, AIRS), null);
});

test("episode lists merge titles and audio, and the aired count sets the length", () => {
  const merged = mergeEpisodes(3, [
    [{ number: 1, title: "One" }, { number: 9, title: "Stray" }],
    [{ number: 1, title: "Other", audio: ["sub"] }, { number: 2, title: null, audio: ["sub", "dub"] }],
    [{ number: 1, title: null, audio: ["dub"] }],
  ]);
  assert.deepEqual(merged, [
    { number: 1, title: "One", audio: ["sub", "dub"] },
    { number: 2, title: null, audio: ["sub", "dub"] },
    { number: 3, title: null, audio: [] },
  ]);
});

test("with no aired count, the highest believable episode sets the length", () => {
  assert.equal(mergeEpisodes(null, [[{ number: 4, title: null }]]).length, 4);
  assert.equal(mergeEpisodes(null, []).length, 0);
  const typo = [{ number: 2, title: null }, { number: 20_000_000, title: null }, { number: 1.5, title: null }];
  assert.equal(mergeEpisodes(null, [typo]).length, 2);
});

test("a skip range needs both ends in the right order", () => {
  const row = (intro_start, intro_end, outro_start = null, outro_end = null) => ({
    intro_start, intro_end, outro_start, outro_end,
  });
  assert.deepEqual(parseSkips(row(5, 90, 1300, 1390)), [
    { kind: "intro", from: 5, to: 90 },
    { kind: "outro", from: 1300, to: 1390 },
  ]);
  for (const bad of [row(null, 90), row(90, 5), row(5, 5), row(-1, 5)]) {
    assert.deepEqual(parseSkips(bad), []);
  }
});

test("only complete subtitle tracks over https are used", () => {
  const good = { url: "https://media.test/en.vtt", language: "en", label: "English" };
  assert.deepEqual(
    parseSubtitles([good, { ...good, url: "http://media.test/en.vtt" }, { url: good.url }, null]),
    [good],
  );
  assert.deepEqual(parseSubtitles("[]"), []);
});
