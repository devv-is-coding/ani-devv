/** The metadata providers with made-up answers. Nothing here uses the network. */
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { loadApp } from "./load-app.mjs";

const { createProvider } = await loadApp("lib/anime/sources/http.ts");
const { announcedDate, isDeletedPage, mapKitsu } = await loadApp("lib/anime/sources/kitsu.ts");
const { jikanMinutes, mapJikan } = await loadApp("lib/anime/sources/jikan.ts");
const { mapBroadcasts } = await loadApp("lib/anime/sources/tvmaze.ts");
const { parseAnidb } = await loadApp("lib/anime/sources/anidb.ts");
const { armLookup } = await loadApp("lib/anime/sources/arm.ts");
const offline = await loadApp("lib/anime/sources/offline.ts");
const { searchable, searchText, toFormat, parseDate, artwork } = await loadApp(
  "lib/anime/sources/normalize.ts",
);
const { kitsuQuery, liveSource } = await loadApp("lib/anime/sources/live.ts");
const { toGenres } = await loadApp("lib/anime/genres.ts");

const AT = "2026-12-19T00:00:00.000Z";
const json = (data, init) => new Response(JSON.stringify(data), init);

let sent;
/** Answers requests in order. A function is called with the address. */
function answers(...list) {
  globalThis.fetch = async (url, init) => {
    sent.push({ url: String(url), init });
    const next = list.length > 1 ? list.shift() : list[0];
    if (next instanceof Error) throw next;
    return typeof next === "function" ? next(String(url), init) : next.clone();
  };
}
beforeEach((t) => {
  sent = [];
  for (const name of ["bucket", "metrics", "providers"]) delete globalThis[Symbol.for(`anidevv.${name}`)];
  t.mock.method(console, "error", () => {});
  // Waiting between tries is real otherwise.
  const real = setTimeout;
  t.mock.method(globalThis, "setTimeout", (fn, _ms, ...rest) => real(fn, 0, ...rest));
});
const provider = (options = {}) =>
  createProvider({ name: "kitsu", rule: { limit: 100, burst: 100, windowMs: 60_000 }, ...options });

// The shared client -----------------------------------------------------------------

test("a failure is tried again, a missing title isn't", async () => {
  answers(new TypeError("fetch failed"), json({}, { status: 502 }), json({ id: 1 }), json({}, { status: 404 }));
  const client = provider();
  assert.deepEqual(await client.json("https://x.test/1"), { id: 1 });
  assert.equal(sent.length, 3);
  await assert.rejects(client.json("https://x.test/2"), (error) => error.kind === "not_found");
  assert.equal(sent.length, 4);
  assert.deepEqual(client.stats(), { requests: 4, failed: 2, rateLimited: 0 });
});

test("after a long 429 nothing more is sent to that provider, and others go on", async () => {
  answers(json({}, { status: 429, headers: { "retry-after": "60" } }), json({ ok: 1 }));
  const client = provider();
  await assert.rejects(client.json("https://x.test/a"), (e) => e.kind === "rate_limited" && e.retryAfter === 60);
  await assert.rejects(client.json("https://x.test/b"), (e) => e.kind === "rate_limited");
  assert.equal(sent.length, 1);
  assert.equal(client.stats().rateLimited, 1);
  assert.deepEqual(await provider({ name: "tvmaze" }).json("https://y.test"), { ok: 1 });
});

test("a provider that keeps failing is left alone for a while", async () => {
  answers(json({}, { status: 500 }));
  const client = provider({ attempts: 1 });
  for (let i = 0; i < 6; i++) await assert.rejects(client.json("https://x.test"));
  assert.equal(sent.length, 4);
});

test("a timeout and a broken answer have their own kind", async () => {
  answers(Object.assign(new Error("late"), { name: "TimeoutError" }), new Response("<html>"));
  const client = provider({ attempts: 1 });
  await assert.rejects(client.json("https://x.test"), (e) => e.kind === "timeout");
  await assert.rejects(client.json("https://x.test"), (e) => e.kind === "invalid_response");
});

test("an unchanged file is recognized by its ETag", async () => {
  answers(new Response(null, { status: 304 }));
  assert.deepEqual(await offline.downloadSeasonLinks('"v1"'), { data: null, etag: '"v1"' });
  assert.equal(sent[0].init.headers["If-None-Match"], '"v1"');
});

test("no provider address points at AniList", async () => {
  answers((url) => json({ data: [], url }));
  await liveSource.search({ term: "show" });
  await liveSource.getById(21);
  await liveSource.getFeatured(5);
  assert.ok(sent.length >= 3);
  for (const { url } of sent) assert.doesNotMatch(new URL(url).hostname, /anilist/);
});

// Kitsu -----------------------------------------------------------------------------

const kitsuTitle = (attributes = {}, relationships = {}) => ({
  id: "12",
  type: "anime",
  attributes: {
    titles: { en: "The Show", en_jp: "Shou", ja_jp: "ショー" },
    canonicalTitle: "Shou", status: "current", subtype: "TV", startDate: "2026-10-03",
    episodeCount: 12, episodeLength: 24, averageRating: "81.6", userCount: 900, nsfw: false,
    posterImage: { medium: "https://media.kitsu.app/anime/12/m.jpg", large: "https://evil.test/l.jpg" },
    synopsis: "One<br>two &amp; three", youtubeVideoId: "abcdefghijk", createdAt: AT,
    ...attributes,
  },
  relationships,
});

test("a Kitsu title becomes the site's own fields", () => {
  const [record] = mapKitsu({
    data: [kitsuTitle({}, {
      mappings: { data: [{ id: "1", type: "mappings" }, { id: "2", type: "mappings" }] },
      categories: { data: [{ id: "3", type: "categories" }, { id: "4", type: "categories" }] },
      streamingLinks: { data: [{ id: "5", type: "streamingLinks" }, { id: "6", type: "streamingLinks" }] },
    })],
    included: [
      { id: "1", type: "mappings", attributes: { externalSite: "anilist/anime", externalId: "77" } },
      { id: "2", type: "mappings", attributes: { externalSite: "myanimelist/anime", externalId: "88" } },
      { id: "3", type: "categories", attributes: { title: "Science Fiction" } },
      { id: "4", type: "categories", attributes: { title: "Action" } },
      { id: "5", type: "streamingLinks", attributes: { url: "http://www.hulu.com/show" },
        relationships: { streamer: { data: { id: "9", type: "streamers" } } } },
      { id: "6", type: "streamingLinks", attributes: { url: "https://funimation.com/show" },
        relationships: { streamer: { data: { id: "10", type: "streamers" } } } },
      { id: "9", type: "streamers", attributes: { siteName: "Hulu" } },
      { id: "10", type: "streamers", attributes: { siteName: "Funimation" } },
    ],
  }, AT);
  assert.deepEqual(record.ids, { kitsu: 12, anilist: 77, mal: 88 });
  const { fields } = record;
  assert.deepEqual([fields.romaji, fields.english, fields.native], ["Shou", "The Show", "ショー"]);
  assert.deepEqual([fields.season, fields.seasonYear, fields.status], ["fall", 2026, "airing"]);
  assert.deepEqual([fields.score, fields.popularity, fields.trailer], [82, 900, "abcdefghijk"]);
  assert.deepEqual(fields.genres, ["Action", "Sci-Fi"]);
  assert.deepEqual(fields.streaming, [{ site: "Hulu", url: "https://www.hulu.com/show" }]);
  assert.equal(fields.description, "One\ntwo & three");
  // Only known hosts reach the image optimizer.
  assert.deepEqual([fields.cover, fields.coverLarge], ["https://media.kitsu.app/anime/12/m.jpg", null]);
  assert.equal(record.adult, false);
});

test("adult titles are recognized whichever way Kitsu says it", () => {
  for (const change of [{ nsfw: true }, { ageRating: "R18" }]) {
    assert.equal(mapKitsu({ data: [kitsuTitle(change)] }, AT)[0].adult, true);
  }
});

test("Kitsu's deleted pages are recognized, real titles with such a name aren't", () => {
  const page = (canonicalTitle, change = {}) => ({ canonicalTitle, titles: { en_jp: canonicalTitle }, status: "tba", ...change });
  for (const a of [
    page("Delete"), page("deleted"), page("DeleteG"), page("Deleted 2"),
    page("delete", { status: "finished", startDate: "2020-01-01", synopsis: "Duplicate of entry 12." }),
  ]) assert.equal(isDeletedPage(a), true, a.canonicalTitle);
  for (const a of [
    page("Delete Beach", { status: "finished", startDate: "2017-01-01" }), page("Delete Beach"),
    page("Deleted", { titles: { en_jp: "Deleted", ja_jp: "本当の題名" } }),
    page("Delete", { status: "finished", startDate: "2020-01-01", synopsis: "A girl forgets everything." }),
    // No artwork, no description and no date: unfinished, but not deleted.
    page("A New Show", { posterImage: null, synopsis: null }), page(null, { titles: {} }),
  ]) assert.equal(isDeletedPage(a), false, a.canonicalTitle);
});

test("deleted pages aren't in the live lists either", async () => {
  answers(() => json({ data: [
    kitsuTitle(), { ...kitsuTitle({ canonicalTitle: "deleted", titles: {}, status: "tba", startDate: null }), id: "13" },
  ] }));
  const { items } = await liveSource.search({ sort: "popularity" });
  assert.deepEqual(items.map(({ title }) => title.romaji), ["Shou"]);
});

test("a new Kitsu picture keeps its address, instead of one that stops after 15 minutes", () => {
  const stored = "https://kitsu-production-media.s3.us-west-002.backblazeb2.com/anime/50/poster_image/a.jpg";
  const lasting = "https://media.kitsu.app/anime/50/poster_image/a.jpg";
  assert.equal(artwork(`${stored}?X-Amz-Expires=900&X-Amz-Signature=x`), lasting);
  const [{ fields }] = mapKitsu({ data: [kitsuTitle({ posterImage: { original: `${stored}?X-Amz-Expires=900` } })] }, AT);
  assert.deepEqual([fields.cover, fields.coverLarge], [lasting, lasting]);
  for (const url of [
    "https://evil.test/kitsu-production-media.s3.backblazeb2.com/anime/a.jpg",
    "https://s4.anilist.co/file/anilistcdn/media/anime/cover/a.jpg", "https://media.kitsu.app.evil.test/anime/a.jpg",
  ]) assert.equal(artwork(url), null, url);
});

test("a placeholder date doesn't become an invented one", () => {
  assert.deepEqual(announcedDate("2027-12-31", false), { year: 2027, month: null, day: null });
  assert.deepEqual(announcedDate("2027-04-30", false), { year: 2027, month: 4, day: null });
  assert.deepEqual(announcedDate("2027-01-09", false), { year: 2027, month: 1, day: 9 });
  assert.deepEqual(announcedDate("2020-12-31", true), { year: 2020, month: 12, day: 31 });
  const [{ fields }] = mapKitsu({ data: [kitsuTitle({ status: "tba", startDate: "2027-12-31" })] }, AT);
  assert.deepEqual([fields.season, fields.status], [undefined, "upcoming"]);
});

// The others --------------------------------------------------------------------------

test("a Jikan title becomes the site's own fields", () => {
  assert.equal(jikanMinutes("1 hr 55 min"), 115);
  assert.equal(jikanMinutes("24 min per ep"), 24);
  assert.equal(jikanMinutes("Unknown"), null);
  const record = mapJikan({
    mal_id: 5, title: "Shou", title_english: "The Show", type: "TV", status: "Currently Airing",
    score: 8.16, season: "fall", year: 2026, duration: "24 min per ep", rating: "PG-13",
    genres: [{ mal_id: 1, name: "Action" }, { mal_id: 2, name: "Suspense" }],
    aired: { from: "2026-10-03T00:00:00+00:00", to: null },
    images: { jpg: { image_url: "https://cdn.myanimelist.net/images/anime/1/2.jpg" } },
  }, AT);
  assert.deepEqual(record.ids, { mal: 5 });
  assert.deepEqual([record.fields.status, record.fields.score, record.fields.genres], ["airing", 82, ["Action", "Thriller"]]);
  assert.deepEqual(record.fields.startDate, { year: 2026, month: 10, day: 3 });
  assert.equal(mapJikan({ mal_id: 1, rating: "Rx - Hentai" }, AT).adult, true);
});

const episode = (change = {}, show = {}) => ({
  name: "Start", season: 1, number: 3, type: "regular", airtime: "23:30",
  airstamp: "2026-12-19T14:30:00+00:00", ...change,
  show: { id: 1, name: "Show", type: "Animation", language: "Japanese", externals: { thetvdb: 9 }, ...show },
});

test("only broadcasts with a known time and number are kept", () => {
  const [found, ...rest] = mapBroadcasts([
    episode(),
    episode({ airtime: "" }), // A whole-day release: its time is only a guess.
    episode({ number: null }),
    episode({ type: "significant_special" }),
    episode({}, { language: "English" }),
    episode({}, { type: "Scripted" }),
  ]);
  assert.equal(rest.length, 0);
  assert.deepEqual([found.episode, found.tvdbId, found.title], [3, 9, "Start"]);
  assert.equal(found.airingAt, Date.parse("2026-12-19T14:30:00Z") / 1000);
  assert.equal(mapBroadcasts([episode({ name: "Episode 3" })])[0].title, null);
});

test("AniDB's answer is read, and an error isn't taken for a title", () => {
  const xml = `<?xml version="1.0"?><anime id="69" restricted="false"><startdate>2026-10-03</startdate>
    <titles><title xml:lang="x-jat" type="main">Shou</title><title xml:lang="en" type="official">A &amp; B</title></titles>
    <episodes><episode id="2"><epno type="1">2</epno><airdate>2026-10-10</airdate><title xml:lang="en">Two</title></episode>
    <episode id="1"><epno type="1">1</epno><title xml:lang="en">One</title></episode>
    <episode id="3"><epno type="3">C1</epno><title xml:lang="en">Opening</title></episode></episodes></anime>`;
  const { record, episodes } = parseAnidb(xml, AT);
  assert.deepEqual([record.ids.anidb, record.fields.romaji, record.fields.english], [69, "Shou", "A & B"]);
  assert.deepEqual(episodes.map(({ number, title }) => [number, title]), [[1, "One"], [2, "Two"]]);
  assert.equal(parseAnidb("<error>Banned</error>", AT), null);
});

test("ARM's answers keep the order that was asked in", async () => {
  answers(json([{ anilist: 1, myanimelist: 2, kitsu: 3, anidb: null }, null]));
  assert.deepEqual(await armLookup("kitsu", [3, 4]), [{ anilist: 1, mal: 2, kitsu: 3, anidb: null }, null]);
  assert.deepEqual(JSON.parse(sent[0].init.body), [{ kitsu: 3 }, { kitsu: 4 }]);
});

const entry = (change = {}) => ({
  sources: ["https://anilist.co/anime/7", "https://myanimelist.net/anime/8", "https://kitsu.app/anime/9"],
  title: "Shou", type: "TV", episodes: 5, status: "ONGOING", animeSeason: { season: "FALL", year: 2026 },
  picture: "https://cdn.myanimelist.net/images/anime/1/2.jpg", duration: { value: 1440, unit: "SECONDS" },
  score: { arithmeticMean: 8.23 }, synonyms: ["ショー", "The Show"], studios: ["studio one co., ltd."], tags: ["action"],
  ...change,
});

test("an offline entry gives ids and facts, and no length while a show airs", () => {
  const { ids, fields } = offline.mapOffline(entry(), AT);
  assert.deepEqual(ids, { anilist: 7, mal: 8, kitsu: 9 });
  assert.deepEqual([fields.season, fields.seasonYear, fields.duration, fields.score], ["fall", 2026, 24, 82]);
  assert.equal(fields.episodes, null);
  assert.equal(offline.mapOffline(entry({ status: "FINISHED" }), AT).fields.episodes, 5);
  assert.deepEqual(fields.studios, ["Studio One"]);
  assert.equal(fields.synonyms[0], "The Show");
});

test("adult entries are told apart from shows that are only violent", () => {
  const adult = (...tags) => offline.isAdultEntry({ tags });
  assert.equal(adult("hentai"), true);
  assert.equal(adult("18 restricted"), true);
  assert.equal(adult("erotica", "adult audience only"), true);
  assert.equal(adult("adult audience only", "violence"), false);
  assert.equal(adult("nudity"), false);
});

// Values --------------------------------------------------------------------------------

test("names, dates and formats are made the same", () => {
  assert.equal(searchable("Steins;Gate: ０"), "steins gate 0");
  assert.equal(searchText(["Show!", "show", null, "ショー"]), "|show|ショー|");
  assert.equal(toFormat("TV", 12), "tv_short");
  assert.equal(toFormat("TV", null), "tv");
  assert.equal(toFormat("toString", null), "unknown");
  assert.deepEqual(parseDate("2026-12"), { year: 2026, month: 12, day: null });
  assert.equal(parseDate("soon"), null);
  assert.deepEqual(toGenres(["magical girl", "Action", "Hentai", "ACTION", null]), ["Action", "Mahou Shoujo"]);
  assert.equal(artwork("https://s4.anilist.co/file/a.jpg"), null);
});

test("the live search never sends a filter Kitsu doesn't know", () => {
  assert.equal(kitsuQuery({ genres: ["Sci-Fi", "Slice of Life"], sort: "popularity" }),
    "filter[categories]=science-fiction%2Cslice-of-life&sort=-userCount");
  assert.equal(kitsuQuery({ term: "a&b" }), "filter[text]=a%26b");
  assert.equal(kitsuQuery({ status: "hiatus" }), null);
  // Otherwise the newest would be the ones announced furthest ahead.
  assert.match(kitsuQuery({ sort: "newest" }), /filter\[status\]=current/);
});
