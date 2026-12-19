import assert from "node:assert/strict";
import { test } from "node:test";

import { airedCount, mergeEpisodes } from "../lib/streaming/episodes.ts";

test("aired count comes from the next broadcast, then the total", () => {
  const next = { episode: 6, airingAt: 1 };
  assert.equal(airedCount({ status: "airing", episodes: 12, nextAiringEpisode: next }), 5);
  assert.equal(airedCount({ status: "finished", episodes: 12, nextAiringEpisode: null }), 12);
  assert.equal(airedCount({ status: "upcoming", episodes: 12, nextAiringEpisode: null }), 0);
  assert.equal(airedCount({ status: "airing", episodes: null, nextAiringEpisode: null }), null);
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

test("with no aired count, the highest known episode sets the length", () => {
  assert.equal(mergeEpisodes(null, [[{ number: 4, title: null }]]).length, 4);
  assert.equal(mergeEpisodes(null, []).length, 0);
});
