import assert from "node:assert/strict";
import { test } from "node:test";

import { airedCount, mergeEpisodes } from "../lib/streaming/episodes.ts";
import { playlistId, youtubePlaylists } from "../lib/streaming/providers/youtube.ts";
import { nextIndex, parseEpisodeNumber } from "../lib/streaming/youtube-match.ts";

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

test("only youtube.com playlist links are accepted", () => {
  const id = "PLwLSw1_eDZl1234567890";
  assert.equal(playlistId(`https://www.youtube.com/playlist?list=${id}`), id);
  assert.equal(playlistId(`https://evil-youtube.com/playlist?list=${id}`), null);
  assert.equal(playlistId("https://www.youtube.com/@channel"), null);
  assert.equal(playlistId("https://www.youtube.com/playlist?list=a b<script>"), null);
  assert.equal(playlistId("not a url"), null);
});

test("the same playlist listed twice gives one source", async () => {
  const link = { url: "https://www.youtube.com/playlist?list=PLabcdefghijk", note: "Muse Asia" };
  const sources = await youtubePlaylists.getSources({ streamingLinks: [link, link] }, 1);
  assert.equal(sources.length, 1);
  assert.equal(sources[0].label, "Muse Asia");
});

test("episode numbers are read from common title styles", () => {
  assert.equal(parseEpisodeNumber("Spy x Family - Episode 05 [English Sub]"), 5);
  assert.equal(parseEpisodeNumber("《BLEACH》#12 (Multi Subs)"), 12);
  assert.equal(parseEpisodeNumber("第3話"), 3);
  assert.equal(parseEpisodeNumber("Official trailer 2026"), null);
});

test("playlist search corrects an offset, then a reversed order, then stops", () => {
  const tried = new Set([4]);
  assert.equal(nextIndex({ episode: 5, count: 13, index: 4, found: 4, tried }), 5);
  assert.equal(nextIndex({ episode: 5, count: 12, index: 4, found: 8, tried }), 1);
  assert.equal(nextIndex({ episode: 5, count: 12, index: 4, found: 5, tried }), null);
  assert.equal(nextIndex({ episode: 5, count: 12, index: 4, found: null, tried }), null);
  assert.equal(nextIndex({ episode: 5, count: 5, index: 4, found: 4, tried: new Set([4, 3]) }), null);
});
