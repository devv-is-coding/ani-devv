/** The AniList client with made-up answers. Nothing here uses the network. */
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { loadApp } from "./load-app.mjs";

const { mapAiring, mapDetail, mapSummaries } = await loadApp("lib/anime/sources/anilist/map.ts");
const { normalizeQuery, scheduleBlocks } = await loadApp("lib/anime/index.ts");
const { readPositive } = await loadApp("lib/anime/load.ts");

const media = (change = {}) => ({
  id: 1, title: { romaji: "Show" }, status: "RELEASING", format: "TV", episodes: 12, isAdult: false, ...change,
});
const answer = (data, { status = 200, headers = {} } = {}) =>
  new Response(JSON.stringify(data), { status, headers });

let sent;
/** Every load gets its own queue and count, as a new server would. */
async function freshClient(answers) {
  for (const name of ["bucket", "anilist-queue", "metrics"]) delete globalThis[Symbol.for(`anidevv.${name}`)];
  sent = [];
  globalThis.fetch = async (url, init) => {
    sent.push(JSON.parse(init.body));
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return typeof next === "function" ? next(init) : (next ?? answer({ data: { ok: true } }));
  };
  return loadApp("lib/anime/sources/anilist/client.ts");
}

beforeEach((t) => t.mock.method(console, "error", () => {}));
/** Retries wait for real otherwise. */
const quick = (t) => {
  const real = setTimeout;
  t.mock.method(globalThis, "setTimeout", (fn, _ms, ...rest) => real(fn, 0, ...rest));
};

test("the same question asked twice at once is sent once", async () => {
  const { anilistQuery } = await freshClient([]);
  const [a, b] = await Promise.all([anilistQuery("q", { id: 1 }), anilistQuery("q", { id: 1 })]);
  assert.equal(a, b);
  assert.equal(sent.length, 1);
  await anilistQuery("q", { id: 2 });
  assert.equal(sent.length, 2);
});

test("on Cloudflare no request waits for another one's answer", async (t) => {
  t.mock.getter(globalThis.navigator, "userAgent", () => "Cloudflare-Workers");
  // Both the first request's answer and its timers stop when its visitor is gone.
  const { anilistQuery } = await freshClient([() => new Promise(() => {})]);
  void anilistQuery("q", { id: 1 });
  assert.deepEqual(await anilistQuery("q", { id: 1 }), { ok: true });
  assert.equal(sent.length, 2);
  assert.equal(globalThis[Symbol.for("anidevv.anilist-queue")], undefined);
});

test("a failure is tried again, a missing title isn't", async (t) => {
  quick(t);
  const { anilistQuery } = await freshClient([
    new TypeError("fetch failed"), answer({}, { status: 502 }), answer({ data: { id: 1 } }),
    answer({ errors: [{ message: "Not Found.", status: 404 }] }),
  ]);
  assert.deepEqual(await anilistQuery("q"), { id: 1 });
  assert.equal(sent.length, 3);
  await assert.rejects(anilistQuery("missing"), (error) => error.kind === "not_found");
  assert.equal(sent.length, 4);
});

test("three failures in a row are reported with what went wrong", async (t) => {
  quick(t);
  const { anilistQuery } = await freshClient([1, 2, 3].map(() => answer({}, { status: 500 })));
  await assert.rejects(anilistQuery("q"), (error) => error.kind === "upstream");
  assert.equal(sent.length, 3);
});

test("after a long 429 nobody waits, and nothing more is sent", async () => {
  const { anilistQuery } = await freshClient([
    answer({}, { status: 429, headers: { "retry-after": "60", "x-ratelimit-limit": "30" } }),
  ]);
  await assert.rejects(anilistQuery("a"), (error) => error.kind === "rate_limited" && error.retryAfter === 60);
  await assert.rejects(anilistQuery("b"), (error) => error.kind === "rate_limited");
  assert.equal(sent.length, 1);
});

test("a request nobody waits for is never sent, and the next one asking gets an answer", async () => {
  const { anilistQuery } = await freshClient([]);
  for (let i = 0; i < 10; i++) await anilistQuery("warm up", { i });
  const leaving = new AbortController();
  const gone = anilistQuery("late", {}, leaving.signal);
  leaving.abort();
  await assert.rejects(gone, (error) => error.kind === "cancelled");
  assert.equal(sent.length, 10);
});

test("broken answers have their own kind", async () => {
  const { anilistQuery } = await freshClient([
    new Response("<html>", { status: 200 }), answer({ data: null }),
  ]);
  await assert.rejects(anilistQuery("a"), (error) => error.kind === "invalid_response");
  await assert.rejects(anilistQuery("b"), (error) => error.kind === "invalid_response");
});

test("adult titles count as missing on their own page and are dropped from every list", () => {
  assert.throws(() => mapDetail(media({ isAdult: true })), (error) => error.kind === "not_found");
  assert.throws(() => mapDetail(null), (error) => error.kind === "not_found");
  assert.equal(mapDetail(media()).id, 1);
  assert.deepEqual(mapSummaries([media(), media({ id: 2, isAdult: true }), null]).map((a) => a.id), [1]);
  assert.deepEqual(mapAiring([{ episode: 1, airingAt: 5, media: media({ isAdult: true }) }]), []);
  const related = media({
    relations: { edges: [{ relationType: "SEQUEL", node: media({ id: 2, type: "ANIME", isAdult: true }) }] },
  });
  assert.deepEqual(mapDetail(related).relations, []);
});

test("an impossible episode count is unknown, not a list of millions", () => {
  for (const episodes of [0, -1, 5001, 10 ** 9, 1.5]) {
    assert.equal(mapDetail(media({ episodes })).episodes, null, String(episodes));
  }
});

test("ids and episodes in an address are plain numbers in range", () => {
  assert.equal(readPositive("12", 5000), 12);
  for (const bad of ["0", "-1", "1.5", "1e3", "0x10", " 1", "01", "", "abc", "5001", "99999999999"]) {
    assert.equal(readPositive(bad, 5000), null, bad);
  }
});

test("the same search written differently is one search", () => {
  const plain = normalizeQuery({ term: "one piece", genres: ["Action", "Comedy"], page: 1 });
  const messy = normalizeQuery({
    page: 1, genres: ["Comedy", "Action", "Action"], term: "  One   PIECE ", season: undefined,
  });
  assert.equal(JSON.stringify(messy), JSON.stringify(plain));
  assert.deepEqual(normalizeQuery({ term: "  ", ids: [] }), {});
});

test("the schedule blocks cover yesterday to a week ahead, at every hour", () => {
  const DAY = 86_400;
  for (let hour = 0; hour < 24 * 6; hour++) {
    const now = 1_800_000_000 + hour * 3600;
    const blocks = scheduleBlocks(now);
    assert.ok(blocks[0] * 3 * DAY <= now - DAY);
    assert.ok((blocks.at(-1) + 1) * 3 * DAY > now + 7 * DAY);
    assert.ok(blocks.length <= 4);
  }
});

test("the trending titles keep AniList's order, also those without a banner", async () => {
  const list = [
    media({ id: 1, bannerImage: "x", description: "Text" }), media({ id: 2 }),
    media({ id: 3, isAdult: true }), media({ id: 4 }), media({ id: 5 }), media({ id: 6 }),
  ];
  await freshClient([answer({ data: { Page: { media: list } } })]);
  const { getFeatured } = await loadApp("lib/anime/index.ts");
  const { items } = await getFeatured(4);
  assert.deepEqual(items.map((anime) => anime.id), [1, 2, 4, 5]);
  assert.equal(items[1].bannerImage, null);
});
