/** Building the catalog and reading it, without a network or a database. */
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { zstdCompressSync } from "node:zlib";

import { loadApp } from "./load-app.mjs";

const { applyRecord } = await loadApp("lib/anime/sources/record.ts");
const { idsFrom, internalId } = await loadApp("lib/anime/ids.ts");
const { IdIndex, saveRecords } = await loadApp("lib/catalog/save.ts");
const { fits, matchBroadcasts } = await loadApp("lib/catalog/match.ts");
const { similarTitles } = await loadApp("lib/catalog/similar.ts");
const { accentOf, readCover, saysMissing } = await loadApp("lib/catalog/colors.ts");
const { runSync, retryAfterMs } = await loadApp("lib/catalog/sync.ts");
const { TASKS, minutesOf } = await loadApp("lib/catalog/tasks.ts");
const { SECTIONS } = await loadApp("lib/anime/versions.ts");
const { seasonOf, detailLife } = await loadApp("lib/anime/cache.ts");
const { readPositive } = await loadApp("lib/anime/load.ts");

const AT = "2026-12-19T00:00:00.000Z";
const LATER = "2026-12-20T00:00:00.000Z";
const DAY = 86_400;
const unix = (date) => Date.parse(date) / 1000;

const record = (provider, ids, fields = {}, more = {}) => ({
  provider, ids, at: AT, adult: false, fields: { romaji: "Show", ...fields }, ...more,
});

beforeEach((t) => {
  for (const name of ["bucket", "metrics", "providers"]) delete globalThis[Symbol.for(`anidevv.${name}`)];
  t.mock.method(console, "warn", () => {});
  globalThis.fetch = async () => {
    throw new TypeError("no network in tests");
  };
});

// Ids ---------------------------------------------------------------------------------

test("a title keeps AniList's number, and others never collide with one", () => {
  assert.equal(internalId({ anilist: 21, mal: 21, kitsu: 12 }), 21);
  const own = [{ mal: 21 }, { kitsu: 21 }, { anidb: 21 }].map(internalId);
  assert.equal(new Set([21, ...own]).size, 4);
  assert.deepEqual(own.map(idsFrom), [{ mal: 21 }, { kitsu: 21 }, { anidb: 21 }]);
  assert.ok(Math.max(...own) < 2 ** 31);
  assert.equal(internalId({}), null);
  assert.equal(internalId({ mal: -1, kitsu: 1.5 }), null);
});

test("a link that leads to another site's entry is a conflict, not a match", () => {
  const index = new IdIndex([[1, 10, 100, null], [2, 20, null, null]], [[3, 30, 300, null]]);
  assert.equal(index.resolve({ kitsu: 100, mal: 999 }, "kitsu"), 1);
  assert.equal(index.resolve({ kitsu: 200, mal: 20 }, "kitsu"), 2);
  // Kitsu's entry 101 says it is title 1, which already is Kitsu's entry 100.
  assert.equal(index.resolve({ kitsu: 101, mal: 10 }, "kitsu"), "conflict");
  assert.equal(index.resolve({ kitsu: 999 }, "kitsu"), null);
  assert.equal(index.isHidden({ kitsu: 300 }), true);
  assert.equal(index.isHidden({ anilist: 3 }), true);
});

// Merging -------------------------------------------------------------------------------

test("a field comes from the best provider that has it, in whatever order they answer", () => {
  const kitsu = record("kitsu", { kitsu: 1 }, { romaji: "From Kitsu", score: 70, genres: ["Drama"], popularity: 5 });
  const offline = record("offline", { anilist: 1 }, { romaji: "From offline", score: 80, genres: ["Action"] });
  const jikan = record("jikan", { mal: 1 }, { romaji: "From Jikan", genres: ["Comedy"], popularity: 999 });
  const orders = [[kitsu, offline, jikan], [jikan, offline, kitsu], [offline, jikan, kitsu]];
  for (const order of orders) {
    const row = order.reduce((current, one) => applyRecord(current, 1, one), null);
    assert.deepEqual([row.card.romaji, row.score, row.genres, row.popularity], ["From offline", 80, ["Comedy"], 5]);
    assert.deepEqual(row.provenance.genres, "jikan");
    assert.deepEqual([row.mal_id, row.kitsu_id], [1, 1]);
  }
});

test("nothing known is erased by an answer that doesn't know it", () => {
  const first = applyRecord(null, 1, record("kitsu", { kitsu: 1 }, { description: "Text", episodes: 12 }));
  const next = applyRecord(first, 1, record("kitsu", { kitsu: 1 }, { description: null, episodes: null }, { at: LATER }));
  assert.deepEqual([next.detail.description, next.episodes], ["Text", 12]);
});

test("an older answer never replaces a newer one, and the same one changes nothing", () => {
  const newer = applyRecord(null, 1, record("kitsu", { kitsu: 1 }, { episodes: 13 }, { at: LATER }));
  assert.equal(applyRecord(newer, 1, record("kitsu", { kitsu: 1 }, { episodes: 12 })), newer);
  assert.equal(applyRecord(newer, 1, record("kitsu", { kitsu: 1 }, { episodes: 13 }, { at: LATER })), newer);
  // A few more followers are stored, but are no reason to refresh a page.
  const followed = applyRecord(newer, 1, record("kitsu", { kitsu: 1 }, { popularity: 9 }, { at: "2026-12-21T00:00:00.000Z" }));
  assert.deepEqual([followed.popularity, followed.updated_at], [9, newer.updated_at]);
});

test("a score from a handful of people doesn't top the ranking", () => {
  const row = (score, popularity) => applyRecord(null, 1, record("kitsu", { kitsu: 1 }, { score, popularity })).rank_score;
  assert.ok(row(90, 100_000) > row(100, 3));
  assert.equal(applyRecord(null, 1, record("kitsu", { kitsu: 1 })).rank_score, null);
});

// Saving ----------------------------------------------------------------------------------

/** A catalog in memory, with the parts of the store that saving needs. */
function memoryStore(rows = [], hidden = []) {
  const all = new Map(rows.map((row) => [row.id, row]));
  const gone = new Map(hidden.map((row) => [row.id, row]));
  const calls = { write: 0, checked: [] };
  const ids = ({ id, mal_id, kitsu_id, anidb_id }) => [id, mal_id, kitsu_id, anidb_id];
  const match = (map, wanted) =>
    [...map.values()].filter((row) =>
      wanted.id.includes(row.id) || wanted.mal.includes(row.mal_id) ||
      wanted.kitsu.includes(row.kitsu_id) || wanted.anidb.includes(row.anidb_id)).map(ids);
  return {
    all, gone, calls,
    find: async (wanted) => {
      const full = { id: [], mal: [], kitsu: [], anidb: [], ...wanted };
      const deleted = ([id, ...rest]) => [id, ...rest, gone.get(id).reason === "deleted"];
      return { titles: match(all, full), hidden: match(gone, full).map(deleted) };
    },
    rows: async (list) => list.flatMap((id) => structuredClone(all.get(id)) ?? []),
    write: async (list) => {
      calls.write += list.length;
      for (const row of list) {
        all.set(row.id, row);
        // As the database does: a real answer brings a deleted title back.
        if (gone.get(row.id)?.reason === "deleted") gone.delete(row.id);
      }
    },
    checked: async (list) => calls.checked.push(...list),
    hide: async (list) => {
      for (const row of list) {
        gone.set(row.id, row);
        all.delete(row.id);
      }
    },
  };
}

test("the same title from two providers is one title", async () => {
  const store = memoryStore();
  await saveRecords(store, [record("offline", { anilist: 1, mal: 10, kitsu: 100 }, { genres: ["Action"] })]);
  const result = await saveRecords(store, [
    record("kitsu", { kitsu: 100 }, { description: "Text" }),
    record("jikan", { mal: 10 }, { english: "The Show" }),
  ]);
  assert.deepEqual([result.added, result.ids], [0, [1, 1]]);
  assert.equal(store.all.size, 1);
  const row = store.all.get(1);
  assert.deepEqual([row.detail.description, row.card.english, row.genres], ["Text", "The Show", ["Action"]]);
});

test("two titles with the same name stay two titles", async () => {
  const store = memoryStore();
  await saveRecords(store, [record("kitsu", { kitsu: 1 }), record("kitsu", { kitsu: 2 })]);
  assert.equal(store.all.size, 2);
});

test("a title without changes isn't written again, only noted as read", async () => {
  const store = memoryStore();
  await saveRecords(store, [record("kitsu", { anilist: 5, kitsu: 1 })]);
  const { updated } = await saveRecords(store, [record("kitsu", { kitsu: 1 })]);
  assert.deepEqual([updated, store.calls.write, store.calls.checked], [0, 1, [5]]);
});

test("a new title asks ARM for the number others use, and works without it", async () => {
  globalThis.fetch = async () => Response.json([{ anilist: 777, myanimelist: 8, kitsu: 1, anidb: null }]);
  const store = memoryStore();
  assert.deepEqual((await saveRecords(store, [record("kitsu", { kitsu: 1 })])).ids, [777]);
  globalThis.fetch = async () => {
    throw new TypeError("down");
  };
  const { ids } = await saveRecords(store, [record("kitsu", { kitsu: 2 })]);
  assert.deepEqual(ids, [internalId({ kitsu: 2 })]);
});

test("an adult title is removed, and no provider can bring it back", async () => {
  const store = memoryStore();
  await saveRecords(store, [record("offline", { anilist: 1, mal: 10, kitsu: 100 })]);
  await saveRecords(store, [record("kitsu", { kitsu: 100, anilist: 1, mal: 10 }, {}, { adult: true })]);
  assert.equal(store.all.size, 0);
  const { ids } = await saveRecords(store, [record("jikan", { mal: 10 })]);
  assert.deepEqual([ids, store.all.size], [[null], 0]);
});

test("an answer without a name isn't added", async () => {
  const store = memoryStore();
  await saveRecords(store, [record("kitsu", { kitsu: 1 }, { romaji: null })]);
  assert.equal(store.all.size, 0);
});

// Deleted pages --------------------------------------------------------------------------------

const deletedPage = (ids, change = {}) =>
  record("kitsu", ids, { romaji: "deleted", ...change }, { deleted: true, at: LATER });

test("a page its provider deleted leaves the catalog, and the next run doesn't add it again", async () => {
  const store = memoryStore();
  const { ids: [id] } = await saveRecords(store, [record("kitsu", { kitsu: 7 }), record("kitsu", { kitsu: 8 })]);
  const result = await saveRecords(store, [deletedPage({ kitsu: 7 })]);
  assert.deepEqual([result.removed, [...store.all.keys()]], [1, [internalId({ kitsu: 8 })]]);
  assert.deepEqual(store.gone.get(id).reason, "deleted");
  for (let run = 0; run < 2; run++) {
    const again = await saveRecords(store, [deletedPage({ kitsu: 7 })]);
    assert.deepEqual([again.removed, again.added, again.ids], [0, 0, [null]]);
  }
  assert.equal(store.all.size, 1);
});

test("a deleted page doesn't take away a title that another provider knows", async () => {
  const store = memoryStore();
  await saveRecords(store, [record("offline", { anilist: 1, mal: 10, kitsu: 7 }, { romaji: "Real name" })]);
  // The links of a deleted page are part of the mistake: here they lead to title 2.
  await saveRecords(store, [record("offline", { anilist: 2, mal: 20 }, { romaji: "The other" })]);
  const result = await saveRecords(store, [deletedPage({ kitsu: 7 }), deletedPage({ kitsu: 9, anilist: 2, mal: 20 })]);
  assert.equal(result.removed, 0);
  assert.deepEqual([store.all.get(1).card.romaji, store.all.get(2).card.romaji], ["Real name", "The other"]);
});

test("a deleted title comes back when a provider has a real answer about it", async () => {
  const store = memoryStore();
  await saveRecords(store, [record("kitsu", { kitsu: 7 })]);
  await saveRecords(store, [deletedPage({ kitsu: 7 })]);
  assert.equal(store.all.size, 0);
  const { added } = await saveRecords(store, [record("kitsu", { kitsu: 7 }, { romaji: "Restored" }, { at: "2026-12-21T00:00:00.000Z" })]);
  assert.deepEqual([added, store.gone.size], [1, 0]);
});

// Artwork --------------------------------------------------------------------------------------

const COVER = "https://media.kitsu.app/anime/7/a.jpg";

test("a title without a cover stays, and a cover is never replaced by nothing", async () => {
  const store = memoryStore();
  const { ids: [id] } = await saveRecords(store, [record("kitsu", { kitsu: 7 }, { cover: null })]);
  assert.equal(store.all.get(id).card.cover, null);
  await saveRecords(store, [record("kitsu", { kitsu: 7 }, { cover: COVER }, { at: LATER })]);
  await saveRecords(store, [record("kitsu", { kitsu: 7 }, { cover: null }, { at: "2026-12-21T00:00:00.000Z" })]);
  assert.deepEqual([store.all.get(id).card.cover, store.all.get(id).provenance.cover], [COVER, "kitsu"]);
});

test("every provider's cover is kept, best first, whoever answers first", () => {
  const other = "https://cdn.myanimelist.net/images/anime/1/2.jpg";
  const from = (name, ids, cover) => record(name, ids, { cover });
  const offlineFirst = applyRecord(
    applyRecord(null, 1, from("offline", { anilist: 1 }, other)), 1, from("kitsu", { kitsu: 7 }, COVER));
  const kitsuFirst = applyRecord(
    applyRecord(null, 1, from("kitsu", { kitsu: 7 }, COVER)), 1, from("offline", { anilist: 1 }, other));
  for (const { card } of [offlineFirst, kitsuFirst]) {
    assert.deepEqual([card.cover, card.covers], [COVER, [["kitsu", COVER], ["offline", other]]]);
  }
  // Rows from before this was kept start with the cover they have.
  const row = applyRecord(null, 1, from("kitsu", { kitsu: 7 }, COVER));
  delete row.card.covers;
  assert.equal(applyRecord(row, 1, from("offline", { anilist: 1 }, other)).card.covers.length, 2);
  // One that was looked at and refused isn't kept as an alternative either.
  const refused = { ...row, card: { ...row.card, refused: [other] } };
  assert.deepEqual(applyRecord(refused, 1, from("offline", { anilist: 1 }, other)).card.covers, [["kitsu", COVER]]);
});

test("a cover that was refused isn't taken over again, another one is", () => {
  const row = applyRecord(null, 1, record("kitsu", { kitsu: 7 }, { cover: null }));
  const refused = { ...row, card: { ...row.card, refused: [COVER] } };
  const again = applyRecord(refused, 1, record("kitsu", { kitsu: 7 }, { cover: COVER }, { at: LATER }));
  assert.equal(again.card.cover, null);
  const other = "https://cdn.myanimelist.net/images/anime/1/1.jpg";
  const next = applyRecord(again, 1, record("offline", { anilist: 1 }, { cover: other }));
  assert.deepEqual([next.card.cover, next.provenance.cover], [other, "offline"]);
});

test("only a picture that isn't there is refused, not a server that is down", async () => {
  const squares = (value) => Buffer.alloc(54, value);
  const step = (buffer) => ({ raw: () => ({ toBuffer: async () => buffer }) });
  const sharp = (image) => ({
    resize: () => {
      if (String(image) === "<html>") throw new Error("unsupported image format");
      return { removeAlpha: () => step(Buffer.from([200, 30, 30])), greyscale: () => step(squares(10)) };
    },
  });
  const answers = { 200: "picture", 404: "", 410: "", 403: "", 500: "" };
  const read = async (status, body = answers[status]) => {
    globalThis.fetch = async () => new Response(body, { status });
    return readCover(sharp, COVER);
  };
  assert.match((await read(200)).color, /^#[0-9a-f]{6}$/);
  assert.equal(await read(404), "refused");
  assert.equal(await read(410), "refused");
  assert.equal(await read(200, "<html>"), "refused");
  await assert.rejects(read(403), /answered 403/);
  await assert.rejects(read(500), /answered 500/);
  assert.equal(saysMissing(squares(240)), false);
});

test("missing covers are found by id, also while another provider is down", async (t) => {
  const real = setTimeout;
  t.mock.method(globalThis, "setTimeout", (fn, _ms, ...rest) => real(fn, 0, ...rest));
  const store = memoryStore();
  const { ids: [id] } = await saveRecords(store, [record("kitsu", { kitsu: 7 }, { cover: null })]);
  const due = { id, mal_id: null, kitsu_id: 7, anidb_id: null, tvdb_id: 9, season: 2, episodes_before: 0 };
  const asked = [];
  Object.assign(store, { artworkDue: async () => [due], artworkAsked: async (ids) => asked.push(...ids) });
  const poster = (n) => `https://static.tvmaze.com/uploads/images/medium_portrait/1/${n}.jpg`;
  globalThis.fetch = async (url) => {
    const address = String(url);
    // The offline database's host is down.
    if (!address.includes("tvmaze")) return new Response("", { status: 500 });
    if (address.includes("/seasons")) {
      return Response.json([1, 2].map((number) => ({ number, image: { medium: poster(number), original: poster(number) } })));
    }
    return Response.json({ id: 3, image: { medium: poster(99), original: poster(99) } });
  };
  const artwork = TASKS.find(({ name }) => name === "artwork");
  const result = await artwork.run({ store, now: new Date(), timeLeft: () => 60_000 }, {});
  assert.equal(store.all.get(id).card.cover, poster(2));
  assert.equal(store.all.get(id).provenance.cover, "tvmaze");
  assert.deepEqual(result.state.found, { tvmaze: 1 });
  assert.equal(result.state.problems.length, 1);
  assert.deepEqual(asked, []);
});

/** Runs the cover search a few times over 85 titles that only TVmaze could have a cover for. */
async function searchCovers(t, { runs, offline, tvmaze = () => Response.json(null, { status: 404 }), timeLeft }) {
  // A wait for a provider's limit moves the clock instead of taking its time.
  const [real, now] = [setTimeout, Date.now];
  let ahead = 0;
  t.mock.method(Date, "now", () => now() + ahead);
  t.mock.method(globalThis, "setTimeout", (fn, ms = 0, ...rest) => real(() => { ahead += ms; fn(...rest); }, 0));
  // Fresh copies: the offline database is kept in memory after the first answer.
  const { TASKS: tasks } = await loadApp("lib/catalog/tasks.ts");
  const task = tasks.find(({ name }) => name === "artwork");
  const finished = new Set();
  const asked = [];
  const store = {
    artworkDue: async () => Array.from({ length: 85 }, (_, i) => i + 1).filter((id) => !finished.has(id)).map((id) => ({
      id, mal_id: null, kitsu_id: null, anidb_id: null, tvdb_id: id, season: 1, episodes_before: 0,
    })),
    artworkAsked: async (ids) => ids.forEach((id) => finished.add(id)),
    rows: async () => [],
  };
  globalThis.fetch = async (url) => {
    const show = /thetvdb=(\d+)/.exec(String(url))?.[1];
    if (show === undefined) return offline();
    asked.push(Number(show));
    return tvmaze(Number(show));
  };
  const steps = [];
  let state = { jikanOffset: 80, tvmazeOffset: 40 };
  for (let run = 0; run < runs; run++) {
    const before = asked.length;
    const result = await task.run({ store, now: new Date(), timeLeft: timeLeft ?? (() => 60_000) }, state);
    // As the database keeps it.
    state = JSON.parse(JSON.stringify(result.state));
    steps.push({ asked: asked.slice(before), finished: finished.size, tried: state.tried.tvmaze, problems: state.problems });
  }
  return steps;
}
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
/** The offline database, without a single title in it. */
const offlineAnswer = () => new Response(zstdCompressSync(Buffer.from('{"lastUpdate":"2026-12-20"}\n')));
const offlineDown = () => new Response("", { status: 500 });

test("titles beyond a provider's limit get their turn in the next runs, each once", async (t) => {
  const steps = await searchCovers(t, { runs: 3, offline: offlineAnswer });
  assert.deepEqual(steps.map((step) => step.asked), [range(1, 40), range(41, 80), range(81, 85)]);
  // Only what was asked for waits a week, not the titles that had no turn.
  assert.deepEqual(steps.map((step) => step.finished), [40, 80, 85]);
  assert.deepEqual(steps.map((step) => step.tried), [[], [], []]);
});

test("nobody is asked twice for a title while the offline database is down", async (t) => {
  const steps = await searchCovers(t, { runs: 4, offline: offlineDown });
  assert.deepEqual(steps.map((step) => step.asked), [range(1, 40), range(41, 80), range(81, 85), []]);
  assert.deepEqual(steps.map((step) => step.finished), [0, 0, 0, 0]);
  assert.equal(steps[3].tried.length, 85);
});

test("a title that always fails doesn't hold up the titles after it", async (t) => {
  const tvmaze = (show) => new Response("", { status: show === 2 ? 500 : 404 });
  const [first, second] = await searchCovers(t, { runs: 2, offline: offlineAnswer, tvmaze });
  assert.deepEqual([...new Set(first.asked)], [1, 2]);
  assert.match(first.problems[0], /^tvmaze: /);
  assert.deepEqual(second.asked, range(3, 42));
});

test("a run without time asks nobody and marks nothing as asked", async (t) => {
  const [step] = await searchCovers(t, { runs: 1, offline: offlineAnswer, timeLeft: () => 0 });
  assert.deepEqual([step.asked, step.finished], [[], 0]);
});

test("every list hears about removed titles and new covers", () => {
  for (const [name, parts] of Object.entries(SECTIONS)) {
    if (name === "title") continue;
    for (const part of ["removed", "artwork", "colors"]) assert.ok(parts.includes(part), `${name} ${part}`);
  }
});

// Broadcasts -------------------------------------------------------------------------------

const title = (id, change = {}) => ({
  id, status: "airing", start: "2026-10-03", episodes: null, search: `|show ${id}|`,
  tvdb: 9, season: 1, before: 0, ...change,
});
const broadcast = (change = {}) => ({
  showId: 1, show: "Show 1", premiered: null, tvdbId: 9, season: 1, episode: 12, title: null,
  airingAt: unix("2026-12-19T14:30:00Z"), ...change,
});
const matched = (broadcasts, titles) =>
  matchBroadcasts(broadcasts, titles).rows.map(({ anime_id, episode }) => [anime_id, episode]);

test("a broadcast goes to the season it belongs to", () => {
  const first = title(1, { status: "finished", start: "2024-10-05", episodes: 12 });
  const second = title(2, { season: 2 });
  assert.deepEqual(matched([broadcast({ season: 2 })], [first, second]), [[2, 12]]);
  // Numbered differently, but only one of them is on air.
  assert.deepEqual(matched([broadcast({ season: 7 })], [first, second]), [[2, 12]]);
});

test("the second half of a season counts from 1 again", () => {
  const half = title(1, { status: "finished", start: "2026-04-04", episodes: 13 });
  const other = title(2, { before: 13 });
  assert.deepEqual(matched([broadcast({ episode: 25 })], [half, other]), [[2, 12]]);
});

test("a number that can't be right is left out instead of shown", () => {
  const old = title(1, { start: "2023-10-06" });
  assert.deepEqual(matched([broadcast({ episode: 11 })], [old]), []);
  assert.deepEqual(matched([broadcast({ episode: 24 })], [title(1)]), []);
  assert.equal(fits(title(1, { start: null }), 12, unix("2026-12-19")), false);
  assert.equal(fits(title(1, { episodes: 11 }), 12, unix("2026-12-19")), false);
  // A long-running show with its own count.
  assert.equal(fits(title(1, { start: "1999-10-20" }), 1180, unix("2026-12-19")), true);
});

test("a name alone is never enough", () => {
  const loose = (id, change) => title(id, { tvdb: null, season: null, search: "|my show|", ...change });
  const aired = broadcast({ tvdbId: null, show: "My Show" });
  assert.deepEqual(matched([aired], [loose(1)]), [[1, 12]]);
  assert.deepEqual(matched([aired], [loose(1), loose(2)]), []);
  assert.deepEqual(matched([aired], [loose(1, { start: "2026-12-01" })]), []);
  assert.deepEqual(matched([aired], [loose(1, { search: "|my show returns|" })]), []);
});

test("an episode on television and on a service is out when the first has it", () => {
  const tv = broadcast();
  const web = broadcast({ airingAt: tv.airingAt - 3600, title: "Named" });
  const { rows } = matchBroadcasts([tv, web], [title(1)]);
  assert.deepEqual([rows.length, rows[0].airing_at, rows[0].title], [1, web.airingAt, "Named"]);
});

// Suggestions and colors -------------------------------------------------------------------------

test("similar titles share rare tags, and never include the title's own story", () => {
  const item = (id, tags, related = [], weight = 0.5) => ({ id, tags, related, weight });
  const filler = Array.from({ length: 60 }, (_, i) => item(100 + i, ["common", `only ${i}`]));
  const found = similarTitles([
    item(1, ["common", "chess", "time travel"], [2]), item(2, ["common", "chess", "time travel"], [1]),
    item(3, ["chess", "time travel"]), item(4, ["chess", "time travel", "robots"]), item(5, ["time travel"]),
    ...filler,
  ]);
  assert.deepEqual(found.get(1), [3, 4, 5]);
  assert.equal(found.has(100), false);
});

test("the accent is the lively color, not the most common one", () => {
  const dark = Array.from({ length: 200 }, () => [12, 12, 14]).flat();
  const pink = Array.from({ length: 40 }, () => [230, 70, 140]).flat();
  assert.equal(accentOf(Uint8Array.from([...dark, ...pink])), "#e6468c");
  assert.equal(accentOf(new Uint8Array()), null);
});

// The sync ------------------------------------------------------------------------------------------

function syncStore(rows = []) {
  const written = new Map(rows.map((row) => [row.task, row]));
  return { written, readSync: async () => [...written.values()], writeSync: async (row) => written.set(row.task, row) };
}
const task = (name, run, more = {}) => ({ name, provider: "kitsu", clients: [], minutes: 60, run, ...more });
const run = (store, tasks, more = {}) => runSync({ store, tasks, budgetMs: 60_000, log: () => {}, ...more });

test("one task that fails doesn't stop the others, and waits longer each time", async () => {
  const store = syncStore();
  const tasks = [
    task("broken", async () => { throw new Error("Kitsu is down"); }),
    task("fine", async () => ({ updated: 2, state: { page: 3 } })),
  ];
  const reports = await run(store, tasks);
  assert.deepEqual(reports.map(({ task, ok }) => [task, ok]), [["broken", false], ["fine", true]]);
  const broken = store.written.get("broken");
  assert.deepEqual([broken.failures_in_a_row, broken.last_success, broken.error], [1, null, "Kitsu is down"]);
  const fine = store.written.get("fine");
  assert.deepEqual([fine.updated, fine.state, fine.error], [2, { page: 3 }, null]);
  assert.ok(Date.parse(fine.next_due) - Date.now() > 59 * 60_000);

  // Neither is due again yet.
  assert.equal((await run(store, tasks)).length, 0);
  assert.equal((await run(store, tasks, { only: ["fine"] })).length, 1);

  const minutes = [1, 2, 3, 9].map((failures) => retryAfterMs(failures, 60) / 60_000);
  assert.deepEqual(minutes, [10, 20, 40, 60]);
  assert.equal(retryAfterMs(1, 60, { retryAfter: 7200 }), 7_200_000);
});

test("pages only hear about changes someone can see", async () => {
  const store = syncStore();
  const changes = [{ updated: 1 }, { updated: 0 }, { updated: 5, changed: false }];
  const seen = [];
  for (const result of changes) {
    await run(store, [task("list", async () => result)], { only: ["list"] });
    seen.push(store.written.get("list").changed_at);
  }
  assert.ok(seen[0]);
  assert.deepEqual(seen, [seen[0], seen[0], seen[0]]);
});

test("a run stops in time, and what is left is due at once", async () => {
  const store = syncStore();
  const tasks = [task("long", async () => ({ done: false })), task("next", async () => ({}))];
  assert.equal((await run(store, tasks, { budgetMs: 1000 })).length, 0);
  await run(store, [tasks[0]]);
  assert.ok(Date.parse(store.written.get("long").next_due) <= Date.now());
});

test("a task that isn't set up is skipped, and its schedule can be changed", async () => {
  assert.equal((await run(syncStore(), [task("jikan", async () => ({}), { enabled: () => false })])).length, 0);
  process.env.SYNC_AIRING_MINUTES = "5";
  assert.equal(minutesOf("AIRING", 60), 5);
  process.env.SYNC_AIRING_MINUTES = "often";
  assert.equal(minutesOf("AIRING", 60), 60);
  delete process.env.SYNC_AIRING_MINUTES;
  assert.equal(new Set(TASKS.map(({ name }) => name)).size, TASKS.length);
});

test("a day that fails to load removes nothing from the schedule", async (t) => {
  const real = setTimeout;
  t.mock.method(globalThis, "setTimeout", (fn, _ms, ...rest) => real(fn, 0, ...rest));
  const windows = [];
  const store = {
    candidates: async () => [title(1)],
    writeAiring: async (from, to, rows) => (windows.push([from.getTime() < to.getTime(), rows.length]), rows.length),
  };
  const show = { id: 1, name: "Show 1", type: "Animation", language: "Japanese", externals: { thetvdb: 9 } };
  const item = {
    name: "Twelve", season: 1, number: 12, type: "regular", airtime: "23:30", airstamp: "2026-12-19T14:30:00Z", show,
  };
  let broken = false;
  globalThis.fetch = async (url) => {
    if (broken && String(url).includes("2026-12-21")) return new Response("", { status: 500 });
    return Response.json(String(url).includes("country=JP&date=2026-12-19") ? [item] : []);
  };
  const airing = TASKS.find(({ name }) => name === "airing");
  const context = { store, now: new Date("2026-12-19T12:00:00Z"), timeLeft: () => 60_000 };
  await airing.run(context, {});
  broken = true;
  await airing.run(context, {});
  assert.deepEqual(windows, [[true, 1], [false, 1]]);
});

test("saved titles are looked up by id, and what can't be found is reported", async () => {
  const store = Object.assign(memoryStore([], [{ id: 666, mal_id: null, kitsu_id: null, anidb_id: null }]), {
    saved: async () => ({ found: [], missing: [5, 6, 666] }),
  });
  globalThis.fetch = async (url) => {
    const address = decodeURIComponent(String(url));
    if (address.includes("/mappings?")) {
      return Response.json({ data: [{ id: "1", attributes: { externalId: "5" }, relationships: { item: { data: { id: "50", type: "anime" } } } }] });
    }
    if (address.includes("arm.")) return Response.json([null]);
    return Response.json({ data: [{ id: "50", type: "anime", attributes: { canonicalTitle: "Found", status: "finished" } }] });
  };
  const saved = TASKS.find(({ name }) => name === "saved");
  const result = await saved.run({ store, now: new Date(), timeLeft: () => 60_000 }, {});
  assert.deepEqual(result.state, { found: 0, hidden: 1, unresolved: [6] });
  assert.equal(store.all.get(5).card.romaji, "Found");
});

// Reading it ------------------------------------------------------------------------------------------

const CATALOG = { NEXT_PUBLIC_SUPABASE_URL: "https://db.test", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x" };
const card = (id) => ({ id, title: { romaji: `Show ${id}` }, coverImage: {}, genres: [], status: "airing" });

/** Answers as the database would, by function name. */
function database(answers) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const name = /rpc\/catalog_(\w+)$/.exec(String(url))?.[1];
    calls.push({ name: name ?? new URL(url).hostname, args: init.body && JSON.parse(init.body), headers: init.headers });
    const answer = name ? answers[name] : answers.kitsu;
    if (answer === undefined) return Response.json({ message: "down" }, { status: 500 });
    return Response.json(answer);
  };
  return calls;
}

test("pages read the catalog, with the public key and no provider", async () => {
  const calls = database({
    versions: { airing: 5 },
    detail: { ready: true, hidden: false, anime: { ...card(1), studios: ["MAPPA"], streaming: [{ site: "Hulu", url: "https://hulu.com" }], trailer: "abc" } },
    search: { ready: true, items: [card(2)], hasNext: true },
  });
  const { getAnimeById, searchAnime } = await loadApp("lib/anime/index.ts", { env: CATALOG });
  const anime = await getAnimeById(1);
  assert.deepEqual([anime.studios[0].name, anime.streamingLinks[0].site, anime.trailer.site], ["MAPPA", "Hulu", "youtube"]);
  const { items, pageInfo } = await searchAnime({ term: "Steins;Gate", page: 2 });
  assert.deepEqual([items[0].id, pageInfo], [2, { currentPage: 2, hasNextPage: true }]);
  const search = calls.find(({ name }) => name === "search");
  assert.equal(search.args.query.term, "steins gate");
  assert.equal(search.headers.apikey, CATALOG.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  assert.deepEqual([...new Set(calls.map(({ name }) => name))], ["versions", "detail", "search"]);
});

test("a title that is missing or for adults is a 404, not a reason to ask elsewhere", async () => {
  for (const hidden of [true, false]) {
    const calls = database({ versions: null, detail: { ready: true, hidden, anime: hidden ? card(1) : null }, kitsu: { data: [] } });
    const { getAnimeById } = await loadApp("lib/anime/index.ts", { env: CATALOG });
    assert.equal(await getAnimeById(1), null);
    assert.deepEqual(calls.map(({ name }) => name), ["versions", "detail"]);
  }
});

const KITSU = {
  data: [
    { id: "7", type: "anime", attributes: { canonicalTitle: "Live", status: "current", subtype: "TV" } },
    { id: "8", type: "anime", attributes: { canonicalTitle: "Adult", nsfw: true } },
  ],
};

test("while the catalog is empty or down, lists come from Kitsu", async () => {
  for (const search of [{ ready: false }, undefined]) {
    const calls = database({ search, kitsu: KITSU });
    const { searchAnime } = await loadApp("lib/anime/index.ts", { env: CATALOG });
    const { items } = await searchAnime({ sort: "popularity" });
    assert.deepEqual(items.map((anime) => anime.title.romaji), ["Live"]);
    assert.ok(calls.some(({ name }) => name === "kitsu.app"));
  }
});

test("without broadcast times the schedule says so, and invents nothing", async () => {
  database({ kitsu: KITSU });
  const { getWeekSchedule } = await loadApp("lib/anime/index.ts", { env: CATALOG });
  assert.deepEqual(await getWeekSchedule(unix(AT)), { entries: [], complete: false });
});

test("genre covers are asked for a few genres at a time, and each cover shows once", async () => {
  const asked = [];
  globalThis.fetch = async (url, init) => {
    const { names } = JSON.parse(init.body);
    asked.push(names);
    // Every genre has the same best-known title, then titles of its own.
    const genres = Object.fromEntries(names.map((name) => [name, [
      { id: 1, cover: "shared", others: ["second"] }, ...[2, 3, 4].map((n) => ({ id: `${name}${n}`, cover: `${name}${n}` })),
    ]]));
    return Response.json({ ready: true, genres });
  };
  const { catalogSource } = await loadApp("lib/anime/sources/catalog.ts", { env: CATALOG });
  const genres = ["Action", "Comedy", "Drama", "Horror", "Mecha", "Music", "Sports"];
  const covers = await catalogSource.getGenreArtwork(genres);
  // All of them at once takes longer than the database allows a visitor's query.
  assert.ok(asked.every((names) => names.length <= 3), JSON.stringify(asked));
  assert.deepEqual(asked.flat(), genres);
  assert.deepEqual(Object.keys(covers), genres);
  assert.deepEqual(covers.Action, [["shared", "second"], ["Action2"], ["Action3"]]);
  assert.deepEqual(covers.Sports, [["Sports2"], ["Sports3"], ["Sports4"]]);
});

test("genres that take too long together are asked for one by one", async () => {
  const asked = [];
  globalThis.fetch = async (url, init) => {
    const { names } = JSON.parse(init.body);
    asked.push(names.join());
    if (names.includes("Horror") && names.length > 1) return Response.json({ message: "statement timeout" }, { status: 500 });
    return Response.json({ ready: true, genres: Object.fromEntries(names.map((name) => [name, [{ id: name, cover: name }]])) });
  };
  const { catalogSource } = await loadApp("lib/anime/sources/catalog.ts", { env: CATALOG });
  const covers = await catalogSource.getGenreArtwork(["Action", "Comedy", "Drama", "Horror", "Mecha", "Music"]);
  assert.deepEqual(Object.values(covers).flat(2), ["Action", "Comedy", "Drama", "Horror", "Mecha", "Music"]);
  assert.deepEqual(asked, ["Action,Comedy,Drama", "Horror,Mecha,Music", "Horror", "Mecha", "Music"]);
});

test("the week covers yesterday to a week ahead, at every hour", async () => {
  const calls = database({ versions: {}, broadcasts: { ready: true, complete: true, entries: [] } });
  const { getWeekSchedule } = await loadApp("lib/anime/index.ts", { env: CATALOG });
  for (let hour = 0; hour < 24; hour++) {
    const now = unix(AT) + hour * 3600;
    await getWeekSchedule(now);
    const { args } = calls.at(-1);
    assert.ok(args.after < now - DAY && args.before > now + 7 * DAY, `hour ${hour}`);
  }
});

test("a new version is a new cache key, and an outage of it isn't an error", async () => {
  const { SECTIONS, versionOf } = await loadApp("lib/anime/versions.ts");
  const parts = SECTIONS.airing;
  assert.notEqual(versionOf({ aired: 1 }, parts), versionOf({ aired: 2 }, parts));
  assert.equal(versionOf({ trending: 1 }, parts), versionOf({ trending: 2 }, parts));
  database({});
  const { getVersions } = await loadApp("lib/anime/index.ts", { env: CATALOG });
  assert.deepEqual(await getVersions(), {});
});

test("without a database the site asks the providers straight away", async () => {
  const calls = database({ kitsu: KITSU });
  const { searchAnime } = await loadApp("lib/anime/index.ts", { env: { NEXT_PUBLIC_SUPABASE_URL: undefined } });
  await searchAnime({ sort: "popularity" });
  assert.deepEqual([...new Set(calls.map(({ name }) => name))], ["kitsu.app"]);
});

// Small rules --------------------------------------------------------------------------------------------

test("seasons start in January, April, July and October", () => {
  const season = (date) => Object.values(seasonOf(new Date(date))).join(" ");
  assert.equal(season("2026-12-31T23:59:59Z"), "fall 2026");
  assert.equal(season("2027-01-01T00:00:00Z"), "winter 2027");
  assert.equal(season("2027-04-01T00:00:00Z"), "spring 2027");
  assert.equal(season("2027-09-30T00:00:00Z"), "summer 2027");
});

test("a title is read again soon after its next episode", () => {
  const life = (seconds) => detailLife({ status: "airing", nextAiringEpisode: { episode: 2, airingAt: 1000 + seconds } }, 1000).revalidate;
  assert.deepEqual([life(3600), life(-50), life(9 * DAY)], [3660, 300, DAY]);
});

test("ids and episodes in an address are plain numbers in range", () => {
  assert.equal(readPositive("12", 5000), 12);
  for (const bad of ["0", "-1", "1.5", "1e3", "0x10", " 1", "01", "", "abc", "5001", "99999999999"]) {
    assert.equal(readPositive(bad, 5000), null, bad);
  }
});

test("the same search written differently is one search", async () => {
  const { normalizeQuery } = await loadApp("lib/anime/index.ts");
  const plain = normalizeQuery({ term: "one piece", genres: ["Action", "Comedy"], page: 1 });
  const messy = normalizeQuery({
    page: 1, genres: ["Comedy", "Action", "Action"], term: "  One   PIECE ", season: undefined,
  });
  assert.equal(JSON.stringify(messy), JSON.stringify(plain));
  assert.deepEqual(normalizeQuery({ term: "  ", ids: [] }), {});
});
