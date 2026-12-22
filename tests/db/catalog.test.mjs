/** The catalog's tables and functions in a real Postgres. Run with `npm run test:db`. */
import assert from "node:assert/strict";
import test, { before, beforeEach } from "node:test";

import { emptyProject, migrations } from "./setup.mjs";

const ANA = "00000000-0000-4000-8000-000000000001";
const HOUR = 3600;
const DAY = 24 * HOUR;

let db;
const now = () => Math.floor(Date.now() / 1000);
const iso = (seconds) => new Date(seconds * 1000).toISOString();
const date = (daysFromNow) => iso(now() + daysFromNow * DAY).slice(0, 10);

/** Calls a function as one role, the way Supabase's API does. */
async function call(role, name, args = {}) {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}`);
    const names = Object.keys(args);
    const list = names.map((key, i) => `"${key}" => $${i + 1}`).join(", ");
    const { rows } = await tx.query(`select public.catalog_${name}(${list}) as r`, Object.values(args));
    return rows[0].r;
  });
}
const site = (name, args) => call("anon", name, args);
const job = (name, args) => call("service_role", name, args);

const row = (id, change = {}) => {
  const romaji = change.romaji ?? `Show ${id}`;
  const fields = Object.fromEntries(Object.entries(change).filter(([key]) => !["romaji", "detail", "card"].includes(key)));
  return {
    id, mal_id: null, kitsu_id: id + 5000, anidb_id: null,
    card: { romaji, english: null, native: null, cover: `https://media.kitsu.app/anime/${id}.jpg`, coverLarge: null, color: null, ...change.card },
    detail: { synonyms: [], banner: null, description: "Text", studios: ["Studio"], duration: 24, startDate: null, endDate: null,
      favourites: null, trailer: null, streaming: [], relations: [], ...change.detail },
    search: `|${romaji.toLowerCase()}|`, genres: [], season: null, season_year: null, format: "tv", status: "finished",
    episodes: 12, score: 70, rank_score: 70, popularity: 1000 - id, start_date: "2020-01-01", recommendations: [], added_at: null,
    provenance: {}, seen: {}, source_hash: null, updated_at: "2026-12-01T00:00:00Z", checked_at: null, ...fields,
  };
};
const write = (...titles) => job("write", { titles: JSON.stringify(titles) });
const search = async (query) => (await site("search", { query: JSON.stringify(query) }));
const found = async (query) => (await search(query)).items.map(({ id }) => id);
const air = (rows, from = now() - 2 * DAY, to = now() + 9 * DAY) =>
  job("write_airing", { after: iso(from), before: iso(to), broadcasts: JSON.stringify(rows) });
const status = async (id) => (await db.query("select status from public.catalog_anime where id = $1", [id])).rows[0].status;

before(async () => {
  db = await emptyProject();
  for (const migration of migrations) await db.exec(migration);
});
beforeEach(async () => {
  await db.exec(`truncate public.catalog_anime, public.catalog_hidden, public.catalog_sync cascade;
    delete from public.library_entries`);
});

// Access ------------------------------------------------------------------------------

test("visitors can read the catalog and change nothing", async () => {
  await write(row(1));
  assert.deepEqual(await found({}), [1]);
  for (const [name, args] of [
    ["write", { titles: "[]" }], ["hide", { titles: "[]" }], ["settle"], ["trends"], ["saved"], ["sync_read"],
    ["sync_write", { status: "{}" }], ["index", { after: 0, count: 1 }], ["write_colors", { colors: "[]" }],
  ]) {
    for (const role of ["anon", "authenticated"]) {
      await assert.rejects(call(role, name, args), /permission denied/, `${role} ${name}`);
    }
  }
  for (const sql of [
    "insert into public.catalog_hidden (id) values (1)", "update public.catalog_anime set score = 1",
    "delete from public.catalog_airing", "select * from public.catalog_history",
    "select state, error from public.catalog_sync",
  ]) {
    await assert.rejects(db.transaction(async (tx) => {
      await tx.exec("set local role anon");
      await tx.query(sql);
    }), /permission denied/, sql);
  }
});

test("every catalog table has row level security, and every function is one or the other", async () => {
  const { rows: open } = await db.query(`select relname from pg_class where relname like 'catalog\\_%'
    and relkind = 'r' and not relrowsecurity`);
  assert.deepEqual(open, []);
  const { rows } = await db.query(`select proname from pg_proc where proname like 'catalog\\_%'
    and has_function_privilege('anon', oid, 'execute') order by proname`);
  assert.deepEqual(rows.map(({ proname }) => proname.replace("catalog_", "")), [
    "broadcasts", "card", "detail", "featured", "genre_covers", "ready", "recommended", "search", "status", "versions",
  ]);
});

test("the job sees which titles are saved, but not by whom, and changes no list", async () => {
  await write(row(1));
  await db.query("insert into auth.users (id) values ($1) on conflict do nothing", [ANA]);
  for (const id of [1, 900]) {
    await db.query("insert into public.library_entries (user_id, anime_id, status, anime) values ($1, $2, 'planning', $3)",
      [ANA, id, { id, title: `Saved ${id}` }]);
  }
  assert.deepEqual(await job("saved"), { found: [1], missing: [900] });
  await assert.rejects(db.transaction(async (tx) => {
    await tx.exec("set local role service_role");
    await tx.query("select * from public.library_entries");
  }), /permission denied/);
  // Not even removing a title from the catalog touches a saved one.
  await job("hide", { titles: JSON.stringify([{ id: 1 }]) });
  const { rows } = await db.query("select anime_id, anime from public.library_entries order by anime_id");
  assert.deepEqual(rows.map(({ anime }) => anime.title), ["Saved 1", "Saved 900"]);
});

// Search --------------------------------------------------------------------------------

test("an empty catalog says that it isn't ready", async () => {
  for (const answer of [await search({}), await site("detail", { anime: 1 }), await site("featured", { count: 3 })]) {
    assert.equal(answer.ready, false);
  }
});

test("a whole title comes first, then titles that start with the words", async () => {
  await write(
    row(1, { romaji: "A Naruto Tribute", popularity: 900 }), row(2, { romaji: "Naruto Shippuuden", popularity: 800 }),
    row(3, { romaji: "Naruto", popularity: 10 }), row(4, { romaji: "Bleach", popularity: 999 }),
  );
  assert.deepEqual(await found({ term: "naruto" }), [3, 2, 1]);
  assert.deepEqual(await found({ term: "shippuuden naruto" }), [2]);
  // Misspelled: the closest titles, by popularity where they are equally close.
  assert.deepEqual(await found({ term: "narutto" }), [1, 2, 3]);
  assert.deepEqual(await found({ term: "zzzzzz" }), []);
});

test("search words are only ever words", async () => {
  await write(row(1));
  for (const term of ["%", "'; drop table public.catalog_anime; --", "$$", "\\", "|", "%1$s", "_"]) {
    assert.ok(Array.isArray((await search({ term })).items), term);
  }
  await search({ genres: ["'); select 1; --"], season: "' or true", format: "'" });
  assert.deepEqual(await found({}), [1]);
});

test("filters and sorting work together", async () => {
  await write(
    row(1, { genres: ["Action", "Drama"], season: "fall", season_year: 2026, status: "airing", rank_score: 60, start_date: date(-30), added_at: "2026-01-01", romaji: "B" }),
    row(2, { genres: ["Action"], season: "fall", season_year: 2025, format: "movie", rank_score: 90, start_date: date(-400), added_at: "2026-03-01", romaji: "c" }),
    row(3, { genres: ["Drama"], status: "upcoming", start_date: date(60), rank_score: null, popularity: 5000, added_at: "2026-02-01", romaji: "a" }),
  );
  assert.deepEqual(await found({ genres: ["Action"] }), [1, 2]);
  assert.deepEqual(await found({ genres: ["Action", "Drama"] }), [1]);
  assert.deepEqual(await found({ season: "fall", seasonYear: 2026 }), [1]);
  assert.deepEqual(await found({ format: "movie" }), [2]);
  assert.deepEqual(await found({ status: "upcoming" }), [3]);
  assert.deepEqual(await found({ ids: [3, 1, 77] }), [3, 1]);
  assert.deepEqual(await found({ sort: "popularity" }), [3, 1, 2]);
  assert.deepEqual(await found({ sort: "score" }), [2, 1, 3]);
  assert.deepEqual(await found({ sort: "recent" }), [2, 3, 1]);
  assert.deepEqual(await found({ sort: "title" }), [3, 1, 2]);
  // Nothing that isn't out yet.
  assert.deepEqual(await found({ sort: "newest" }), [1, 2]);
});

test("pages don't repeat or skip a title, also when all sort the same", async () => {
  await write(...Array.from({ length: 23 }, (_, i) => row(i + 1, { popularity: 5 })));
  const pages = await Promise.all([1, 2, 3].map((page) => search({ sort: "popularity", perPage: 10, page })));
  assert.deepEqual(pages.map(({ hasNext }) => hasNext), [true, true, false]);
  const ids = pages.flatMap(({ items }) => items.map(({ id }) => id));
  assert.deepEqual([ids.length, new Set(ids).size], [23, 23]);
  assert.equal((await search({ perPage: 5000 })).items.length, 23);
  assert.deepEqual((await search({ page: 9 })).items, []);
});

// One title --------------------------------------------------------------------------------

test("a title's page has related titles, suggestions and episode names", async () => {
  await write(
    row(1, { status: "airing", recommendations: [3, 2, 99], detail: { relations: [{ id: 2, relation: "Sequel" }, { id: 98, relation: "Prequel" }] } }),
    row(2), row(3),
  );
  await air([{ anime_id: 1, episode: 3, airing_at: now() - DAY, title: "Third" }, { anime_id: 1, episode: 4, airing_at: now() + 6 * DAY, title: "Spoiler" }]);
  await job("write_episodes", { lists: JSON.stringify([{ anime_id: 1, episodes: [{ number: 1, title: "First", aired: null }, { number: 2, title: null, aired: null }] }]) });
  const { anime, hidden } = await site("detail", { anime: 1 });
  assert.equal(hidden, false);
  assert.deepEqual(anime.relations.map(({ relation, anime }) => [relation, anime.id]), [["Sequel", 2]]);
  assert.deepEqual(anime.recommendations.map(({ id }) => id), [3, 2]);
  assert.deepEqual(anime.episodeList, [{ number: 1, title: "First" }, { number: 3, title: "Third" }]);
  assert.deepEqual([anime.airedEpisodes, anime.nextAiringEpisode.episode], [3, 4]);
  assert.equal((await site("detail", { anime: 77 })).anime, null);
});

test("an adult title is gone from everywhere and stays a 404", async () => {
  await write(row(1, { genres: ["Action"] }), row(2, { recommendations: [1], detail: { relations: [{ id: 1, relation: "Sequel" }] } }));
  await air([{ anime_id: 1, episode: 1, airing_at: now() + HOUR, title: null }]);
  await job("hide", { titles: JSON.stringify([{ id: 1, mal_id: 11 }]) });
  assert.deepEqual(await site("detail", { anime: 1 }), { ready: true, hidden: true, anime: null });
  assert.deepEqual(await found({}), [2]);
  const { anime } = await site("detail", { anime: 2 });
  assert.deepEqual([anime.relations, anime.recommendations], [[], []]);
  assert.deepEqual((await site("broadcasts", { after: 0, before: now() + DAY, latest: false, count: 10 })).entries, []);
  assert.deepEqual((await job("find", { ids: JSON.stringify({ id: [], mal: [11], kitsu: [], anidb: [] }) })).hidden, [[1, 11, null, null, false]]);
});

test("a suggestion that several liked titles share comes first", async () => {
  await write(row(1, { recommendations: [5, 4] }), row(2, { recommendations: [4, 1] }), row(3), row(4), row(5));
  const { items } = await site("recommended", { ids: [1, 2] });
  assert.deepEqual(items.map(({ id }) => id), [4, 5]);
});

// Broadcasts ----------------------------------------------------------------------------------

const broadcasts = (from, to, latest = false, count = 10) =>
  site("broadcasts", { after: from, before: to, latest, count });

test("broadcasts come in order, and the list says when it was cut off", async () => {
  await write(row(1), row(2));
  const at = now();
  await air([
    { anime_id: 1, episode: 1, airing_at: at - 2 * HOUR, title: null }, { anime_id: 2, episode: 7, airing_at: at - HOUR, title: null },
    { anime_id: 1, episode: 2, airing_at: at + HOUR, title: null }, { anime_id: 404, episode: 1, airing_at: at, title: null },
  ]);
  const past = await broadcasts(at - DAY, at, true);
  assert.deepEqual(past.entries.map(({ anime, episode }) => [anime.id, episode]), [[2, 7], [1, 1]]);
  assert.equal(past.entries[0].minutes, 24);
  assert.equal(past.complete, true);
  const all = await broadcasts(at - DAY, at + DAY, false, 2);
  assert.deepEqual([all.complete, all.entries.map(({ airingAt }) => airingAt)], [false, [at - 2 * HOUR, at - HOUR]]);
});

test("a later time is a delay, an earlier one is only a correction", async () => {
  await write(row(1));
  const at = now() + DAY;
  const show = async () => (await broadcasts(now(), now() + 9 * DAY)).entries[0];
  const set = (airing_at) => air([{ anime_id: 1, episode: 5, airing_at, title: null }]);
  assert.equal(await set(at), 1);
  assert.equal(await set(at), 0);
  await set(at + 7 * DAY);
  const { delayedFrom, airingAt } = await show();
  assert.deepEqual([delayedFrom, airingAt], [at, at + 7 * DAY]);
  // Moved once more: what people were first told still counts.
  await set(at + 7 * DAY + 2 * HOUR);
  assert.equal((await show()).delayedFrom, at);
  await set(at - 2 * HOUR);
  assert.equal((await show()).delayedFrom, null);
});

test("what leaves the schedule is removed, but never what already aired", async () => {
  await write(row(1));
  const at = now();
  await air([
    { anime_id: 1, episode: 1, airing_at: at - DAY, title: null }, { anime_id: 1, episode: 2, airing_at: at + DAY, title: null },
    { anime_id: 1, episode: 3, airing_at: at + 8 * DAY, title: null },
  ]);
  await air([{ anime_id: 1, episode: 3, airing_at: at + 8 * DAY, title: null }]);
  const left = async () => (await broadcasts(at - 2 * DAY, at + 9 * DAY)).entries.map(({ episode }) => episode);
  assert.deepEqual(await left(), [1, 3]);
  // An incomplete answer covers no time at all, so it removes nothing.
  await air([], at, at);
  assert.deepEqual(await left(), [1, 3]);
});

test("a show starts and ends with its broadcasts, not with its planned length", async () => {
  await write(
    row(1, { status: "upcoming" }), row(2, { status: "airing", episodes: 12 }), row(3, { status: "airing", episodes: null }),
    row(4, { status: "finished" }), row(5, { status: "upcoming" }),
  );
  const at = now();
  await air([
    { anime_id: 1, episode: 1, airing_at: at - HOUR, title: null }, { anime_id: 2, episode: 12, airing_at: at - HOUR, title: null },
    { anime_id: 3, episode: 12, airing_at: at - HOUR, title: null }, { anime_id: 4, episode: 12, airing_at: at - HOUR, title: null },
    { anime_id: 4, episode: 13, airing_at: at + DAY, title: null }, { anime_id: 5, episode: 1, airing_at: at + HOUR, title: null },
  ]);
  assert.equal(await job("settle"), 3);
  assert.deepEqual(await Promise.all([1, 2, 3, 4, 5].map(status)), ["airing", "finished", "airing", "airing", "upcoming"]);
  assert.equal(await job("settle"), 0);
  const { rows } = await db.query("select provenance from public.catalog_anime where id = 1");
  assert.equal(rows[0].provenance.status, "tvmaze");
});

test("an old broadcast says nothing about how far a show is now", async () => {
  await write(row(1, { status: "airing" }));
  await air([{ anime_id: 1, episode: 3, airing_at: now() - 20 * DAY, title: null }]);
  assert.equal((await search({})).items[0].airedEpisodes, null);
});

// Ranking ------------------------------------------------------------------------------------------

test("trending is the growth in followers, and followers until that is known", async () => {
  const fresh = { checked_at: iso(now()), status: "airing", start_date: date(-30) };
  await write(
    ...Array.from({ length: 60 }, (_, i) => row(i + 1, { ...fresh, popularity: 1000 + i })),
    row(100, { popularity: 300_000, start_date: "1999-10-20", checked_at: iso(now()) }),
  );
  assert.equal(await job("trends"), "followers");
  assert.deepEqual(await found({ sort: "trending", perPage: 2 }), [60, 59]);

  await db.exec("update public.catalog_history set day = current_date - 4");
  await write(row(7, { ...fresh, popularity: 1406 }), row(100, { popularity: 300_100, start_date: "1999-10-20", checked_at: iso(now()) }));
  assert.equal(await job("trends"), "growth");
  assert.deepEqual(await found({ sort: "trending", perPage: 2 }), [7, 100]);
  const { items } = await site("featured", { count: 1 });
  assert.deepEqual([items[0].id, items[0].description], [7, "Text"]);
});

test("a count that wasn't read lately is no sign of a trend", async () => {
  await write(row(1, { popularity: 90_000, checked_at: iso(now() - 20 * DAY) }));
  await job("trends");
  const { rows } = await db.query("select count(*)::int as n from public.catalog_history");
  assert.equal(rows[0].n, 0);
});

// The job's own work ---------------------------------------------------------------------------------

test("writing a title again keeps what only the database works out", async () => {
  await write(row(1, { status: "airing", start_date: date(-5), checked_at: iso(now()) }));
  await job("trends");
  await write(row(1, { romaji: "Renamed", status: "airing", start_date: date(-5) }));
  const { rows } = await db.query("select trend, card ->> 'romaji' as romaji from public.catalog_anime");
  assert.deepEqual(rows, [{ trend: 999, romaji: "Renamed" }]);
  const [whole] = await job("rows", { ids: "{1}" });
  assert.equal("trend" in whole, false);
});

test("what is on air is read most often, then what was never read", async () => {
  const at = now();
  await write(
    row(1, { status: "finished", checked_at: iso(at - 5 * DAY) }), row(2, { status: "airing", checked_at: iso(at - DAY) }),
    row(3, { status: "finished", checked_at: null }), row(4, { status: "airing", checked_at: iso(at - HOUR) }),
    row(5, { status: "finished", checked_at: iso(at - 40 * DAY) }), row(6, { kitsu_id: null }),
  );
  const due = await job("due", { count: 10, airing_hours: 12, other_days: 30 });
  assert.deepEqual(due.map(([id]) => id), [2, 3, 5]);
});

test("people's own suggestions aren't replaced by worked-out ones", async () => {
  await write(row(1, { recommendations: [9], provenance: { recommendations: "jikan" } }), row(2));
  const titles = JSON.stringify([{ id: 1, picks: [2] }, { id: 2, picks: [1] }]);
  assert.equal(await job("write_similar", { titles }), 1);
  const { rows } = await db.query("select recommendations from public.catalog_anime order by id");
  assert.deepEqual(rows.map((r) => r.recommendations), [[9], [1]]);
});

test("a cover is asked for its color once, and again when it changes", async () => {
  await write(row(1));
  const [[, cover]] = await job("colors_due", { count: 5 });
  await job("write_colors", { colors: JSON.stringify([{ id: 1, cover, color: null }]) });
  assert.deepEqual(await job("colors_due", { count: 5 }), []);
  await write(row(1, { card: { cover: "https://media.kitsu.app/anime/new.jpg", colorOf: cover } }));
  assert.equal((await job("colors_due", { count: 5 })).length, 1);
});

// Deleted titles and missing covers -------------------------------------------------------------

const daysAgo = (days) => iso(now() - days * DAY);
const hiddenRows = async () =>
  (await db.query("select id, reason from public.catalog_hidden order by id")).rows.map((r) => [r.id, r.reason]);

test("a title Kitsu no longer has is taken out only after days, and if nobody else has it", async () => {
  await write(
    row(1, { seen: { kitsu: daysAgo(9) } }), row(2, { seen: { kitsu: daysAgo(9), offline: daysAgo(9) } }),
    row(3, { seen: { kitsu: daysAgo(9) } }),
  );
  assert.equal(await job("gone", { ids: [1, 2, 3] }), 0);
  // Asking again the same day proves nothing.
  assert.equal(await job("gone", { ids: [1, 2, 3] }), 0);
  // Title 3 was there after all.
  await job("checked", { ids: [3] });
  await db.query("update public.catalog_anime set seen = seen || jsonb_build_object('gone', $1::text) where seen ? 'gone'", [daysAgo(4)]);
  assert.equal(await job("gone", { ids: [1, 2, 3] }), 1);
  assert.deepEqual([await found({}), await hiddenRows()], [[2, 3], [[1, "deleted"]]]);
});

test("a deleted title can come back, an adult one can't become only deleted", async () => {
  await write(row(1), row(2), row(3));
  await job("hide", { titles: JSON.stringify([{ id: 1, kitsu_id: 5001, reason: "deleted" }, { id: 2, reason: "deleted" }]) });
  assert.deepEqual(await found({}), [3]);
  assert.deepEqual((await job("find", { ids: JSON.stringify({ kitsu: [5001] }) })).hidden, [[1, null, 5001, null, true]]);
  assert.equal(typeof (await site("versions")).removed, "number");
  assert.equal((await site("status")).deleted, 2);
  await job("hide", { titles: JSON.stringify([{ id: 2, reason: "adult" }]) });
  await job("hide", { titles: JSON.stringify([{ id: 2, reason: "deleted" }]) });
  await write(row(1));
  assert.deepEqual([await found({}), await hiddenRows()], [[1, 3], [[2, "adult"]]]);
});

const noCover = { card: { cover: null } };

test("missing covers are asked for once a week, best known first", async () => {
  await write(
    row(1, { ...noCover, popularity: 5, checked_at: daysAgo(1) }), row(2, { ...noCover, popularity: 50, checked_at: daysAgo(1) }),
    // Kitsu wasn't asked about this one yet, so its own cover comes first.
    row(3, noCover), row(4),
  );
  const due = async () => (await job("artwork_due", { count: 5 })).map(({ id }) => id);
  assert.deepEqual(await due(), [2, 1]);
  await job("artwork_asked", { ids: [2] });
  assert.deepEqual(await due(), [1]);
  await db.query("update public.catalog_anime set seen = jsonb_build_object('artwork', $1::text) where id = 2", [daysAgo(8)]);
  assert.deepEqual(await due(), [1, 2]);
  assert.equal((await site("status")).withoutCover, 3);
});

test("a refused cover makes place for the next provider's, until there is none", async () => {
  const [kitsu, mal, simkl] = ["https://media.kitsu.app/anime/1.jpg", "https://cdn.myanimelist.net/images/anime/1/1.jpg", "https://simkl.in/posters/1.jpg"];
  await write(row(1, { provenance: { cover: "kitsu", coverLarge: "kitsu" }, card: { covers: [["kitsu", kitsu], ["offline", mal], ["tvmaze", simkl]] } }), row(2));
  const shown = async () => (await search({ sort: "title" })).items.map(({ coverImage }) => coverImage);
  const [first, plain] = await shown();
  assert.deepEqual([first.large, first.others], [kitsu, [mal, simkl]]);
  assert.deepEqual(plain.others, []);
  const refuse = (cover) => job("refuse_covers", { covers: JSON.stringify([{ id: 1, cover }]) });
  const saved = async () => (await db.query("select card, provenance from public.catalog_anime where id = 1")).rows[0];
  await refuse(kitsu);
  assert.deepEqual([(await shown())[0].large, (await shown())[0].others], [mal, [simkl]]);
  assert.deepEqual((await saved()).provenance, { cover: "offline", coverLarge: "offline" });
  // The new one is looked at as well.
  assert.ok((await job("colors_due", { count: 5 })).some(([id, cover]) => id === 1 && cover === mal));
  await refuse(mal);
  await refuse(simkl);
  const { card, provenance } = await saved();
  assert.deepEqual([card.cover, card.covers, card.refused, provenance], [null, [], [kitsu, mal, simkl], {}]);
  // Without a cover it is still a list: the site goes through it.
  assert.deepEqual([(await shown())[0].large, (await shown())[0].others], [null, []]);
});

test("a refused cover is taken off and remembered, but not one that was replaced meanwhile", async () => {
  await write(row(1, { source_hash: "x", provenance: { cover: "kitsu" } }), row(2));
  const bad = "https://media.kitsu.app/anime/1.jpg";
  await job("refuse_covers", { covers: JSON.stringify([{ id: 1, cover: bad }, { id: 2, cover: "https://media.kitsu.app/anime/old.jpg" }]) });
  const [one, two] = (await job("rows", { ids: [1, 2] })).sort((a, b) => a.id - b.id);
  assert.deepEqual([one.card.cover, one.card.refused, one.provenance, one.source_hash], [null, [bad], {}, null]);
  assert.equal(two.card.cover, "https://media.kitsu.app/anime/2.jpg");
  assert.doesNotMatch(JSON.stringify(await search({})), /refused/);
});

test("the status and the versions follow the sync, without its notes", async () => {
  const at = now();
  await write(row(1), row(2));
  await air([{ anime_id: 1, episode: 1, airing_at: at - HOUR, title: null }, { anime_id: 2, episode: 1, airing_at: at + HOUR, title: null }]);
  await job("sync_write", { status: JSON.stringify({
    task: "airing", provider: "tvmaze", changed_at: iso(at), updated: 2, added: 0, failed_requests: 1, rate_limited: 0,
    failures_in_a_row: 0, state: { secret: 1 }, error: "hidden",
  }) });
  assert.deepEqual(await site("versions"), { airing: at, aired: at - HOUR, removed: null });
  const one = await site("versions", { anime: 2 });
  assert.deepEqual([one.aired, typeof one.title], [null, "number"]);
  assert.equal(await site("versions", { anime: 404 }), null);
  const report = await site("status");
  assert.deepEqual([report.titles, report.broadcastsAhead, report.tasks[0].failedRequests], [2, 1, 1]);
  assert.doesNotMatch(JSON.stringify(report), /secret|hidden/);
});

test("a list reads one page of titles, not the whole catalog", async () => {
  await db.exec(`insert into public.catalog_anime (id, card, detail, search, format, status, popularity, trend)
    select i, jsonb_build_object('romaji', 'Show ' || i), jsonb_build_object('description', repeat('text ', 60)),
      '|show ' || i || '|', 'tv', 'finished', (i * 7919) % 10007, i % 97
    from generate_series(1, 5000) i;
    analyze public.catalog_anime`);
  const blocks = async (statement) => {
    await db.query(statement);
    const { rows } = await db.query(`explain (analyze, buffers, format json) ${statement}`);
    const plan = rows[0]["QUERY PLAN"][0].Plan;
    return plan["Shared Hit Blocks"] + plan["Shared Read Blocks"];
  };
  for (const sort of ["popularity", "trending"]) {
    assert.ok((await blocks(`select public.catalog_search('{"sort":"${sort}"}')`)) < 400, sort);
  }
  assert.ok((await blocks("select public.catalog_featured(5)")) < 400, "featured");

  const popular = (await db.query("select id from public.catalog_anime order by popularity desc, id limit 48")).rows;
  const pages = [await found({ sort: "popularity" }), await found({ sort: "popularity", page: 2 })];
  assert.deepEqual(pages.flat(), popular.map(({ id }) => id));
});
