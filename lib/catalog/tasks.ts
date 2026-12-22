import { seasonOf } from "@/lib/anime/cache";
import { idsFrom, internalId, type ProviderIds } from "@/lib/anime/ids";
import { anidb, anidbAnime, anidbEnabled } from "@/lib/anime/sources/anidb";
import { arm } from "@/lib/anime/sources/arm";
import type { ProviderClient } from "@/lib/anime/sources/http";
import {
  jikan,
  jikanDetail,
  jikanEnabled,
  jikanList,
  jikanRecommendations,
} from "@/lib/anime/sources/jikan";
import {
  KITSU_PAGE,
  kitsu,
  kitsuAnime,
  kitsuEpisodes,
  kitsuIdsOf,
  kitsuRelations,
  type EpisodeRecord,
} from "@/lib/anime/sources/kitsu";
import {
  OFFLINE_FORMAT,
  downloadOffline,
  downloadSeasonLinks,
  github,
  mapOffline,
  offlineHash,
  offlineIds,
  readSource,
} from "@/lib/anime/sources/offline";
import {
  applyRecord,
  type AnimeRecord,
  type CatalogRelation,
  type RecordFields,
} from "@/lib/anime/sources/record";
import { tvmaze, tvmazeDay, tvmazePoster, type Broadcast } from "@/lib/anime/sources/tvmaze";

import { readCover, loadSharp } from "./colors";
import { matchBroadcasts } from "./match";
import { IdIndex, chunks, lookUp, saveRecords } from "./save";
import { similarTitles } from "./similar";
import type { CatalogStore, CoverlessRow, IndexRow, LinkRow } from "./store";

/**
 * What the sync job does, one task per kind of data. Each has its own schedule,
 * its own limits and its own record of what went wrong (sync.ts), so one that
 * fails leaves the others alone.
 */
export interface TaskContext {
  store: CatalogStore;
  now: Date;
  /** Milliseconds until this run has to stop. */
  timeLeft(): number;
}

export interface TaskResult {
  updated?: number;
  added?: number;
  /** Titles taken out because a provider deleted them. */
  removed?: number;
  /** Whether a visitor could see a difference. Follows the two counts when left out. */
  changed?: boolean;
  /** Notes for the next run. */
  state?: Record<string, unknown>;
  /** False when there is more to do, so the next run goes on right away. */
  done?: boolean;
  note?: string;
}

export interface Task {
  name: string;
  provider: string;
  /** Whose requests are counted for it. */
  clients: ProviderClient[];
  /** Minutes between runs. `SYNC_<NAME>_MINUTES` changes it. */
  minutes: number;
  enabled?: () => boolean;
  run(context: TaskContext, state: Record<string, unknown>): Promise<TaskResult>;
}

const HOUR = 60;
const DAY = 24 * HOUR;
const DAY_MS = 86_400_000;
/** Too little time left to start another request. */
const STOP_MS = 15_000;

/** `SYNC_<NAME>_MINUTES`, or the usual value. */
export function minutesOf(name: string, usual: number): number {
  const value = Number(process.env[`SYNC_${name}_MINUTES`] || NaN);
  return Number.isFinite(value) && value >= 0 ? value : usual;
}

const sum = (results: TaskResult[]): { updated: number; added: number; removed: number } => ({
  updated: results.reduce((total, { updated = 0 }) => total + updated, 0),
  added: results.reduce((total, { added = 0 }) => total + added, 0),
  removed: results.reduce((total, { removed = 0 }) => total + removed, 0),
});

const text = (value: unknown) => (typeof value === "string" ? value : null);

/** Pages of a Kitsu list, saved as they come in. */
async function kitsuPages(
  { store, timeLeft }: TaskContext,
  query: string,
  { pages, stop }: { pages: number; stop?: (records: AnimeRecord[]) => boolean },
): Promise<{ updated: number; added: number; removed: number }> {
  const results: TaskResult[] = [];
  for (let page = 1; page <= pages && timeLeft() > STOP_MS; page++) {
    const { records, hasNext } = await kitsuAnime(query, { page, mappings: true });
    results.push(await saveRecords(store, records));
    if (!hasNext || stop?.(records)) break;
  }
  return sum(results);
}

// The offline database ------------------------------------------------------------

type OfflineFile = Awaited<ReturnType<typeof downloadOffline>>;
/** Two tasks read the same file. When both run, it is downloaded once. */
let lastOffline: OfflineFile | null = null;

async function readOffline(etag: string | null): Promise<OfflineFile> {
  if (lastOffline?.data && lastOffline.etag !== etag) return lastOffline;
  const file = await downloadOffline(etag);
  if (file.data) lastOffline = file;
  return file;
}

const indexOf = ({ titles, hidden }: Awaited<ReturnType<CatalogStore["index"]>>) =>
  new IdIndex(
    titles.map(([id, mal, kitsu, anidb]: IndexRow) => [id, mal, kitsu, anidb]),
    hidden,
  );

/** Every title and its ids. Entries that didn't change since last week are skipped. */
const offline: Task = {
  name: "offline",
  provider: "offline",
  clients: [github],
  minutes: 6 * HOUR,
  async run({ store, timeLeft }, state) {
    const { data, etag } = await readOffline(
      state.format === OFFLINE_FORMAT ? text(state.etag) : null,
    );
    if (!data) return { state };
    const all = await store.index();
    const index = indexOf(all);
    const hashes = new Map(all.titles.map((row) => [row[0], row[4]]));

    const idOf = new Map<string, number>();
    for (const entry of data.entries) {
      const ids = offlineIds(entry);
      const id = index.resolve(ids) ?? internalId(ids);
      if (typeof id === "number") for (const source of entry.sources) idOf.set(source, id);
    }
    const records = data.entries.flatMap((entry): AnimeRecord[] => {
      const record = mapOffline(entry, data.date);
      if (internalId(record.ids) === null || index.isHidden(record.ids)) return [];
      const own = idOf.get(entry.sources[0]);
      const related = new Set((entry.relatedAnime ?? []).flatMap((url) => idOf.get(url) ?? []));
      record.fields.relations = [...related]
        .filter((id) => id !== own)
        .map((id): CatalogRelation => ({ id, relation: "Related" }));
      const id = index.resolve(record.ids);
      return typeof id === "number" && hashes.get(id) === offlineHash(record) ? [] : [record];
    });

    const results: TaskResult[] = [];
    for (const batch of chunks(records)) {
      // What was saved has its hash, so the next run goes on from here.
      if (timeLeft() < STOP_MS) return { ...sum(results), state, done: false };
      results.push(await saveRecords(store, batch, { index, hash: offlineHash }));
    }
    return { ...sum(results), state: { etag, date: data.date, format: OFFLINE_FORMAT } };
  },
};

/** Which season of which show each title is, to match broadcasts with. */
const links: Task = {
  name: "links",
  provider: "offline",
  clients: [github],
  minutes: DAY,
  async run({ store }, state) {
    const { data, etag } = await downloadSeasonLinks(text(state.etag));
    if (!data) return { state, changed: false };
    const all = await store.index();
    if (all.titles.length === 0) return { state, changed: false, done: false };
    const index = indexOf(all);
    const rows = new Map<number, LinkRow>();
    for (const link of data) {
      const id = index.resolve(link);
      if (typeof id !== "number" || rows.has(id)) continue;
      rows.set(id, {
        anime_id: id,
        tvdb_id: link.tvdb,
        season: link.season,
        episodes_before: link.offset,
      });
    }
    for (const batch of chunks([...rows.values()], 2000)) await store.writeLinks(batch);
    return { updated: rows.size, changed: false, state: { etag } };
  },
};

/** "You might also like", for titles that people's own suggestions aren't known for. */
const similar: Task = {
  name: "similar",
  provider: "local",
  clients: [github],
  minutes: 7 * DAY,
  async run({ store, timeLeft }, state) {
    const all = await store.index();
    const { data } = await readOffline(null);
    if (!data || all.titles.length === 0) return { state, changed: false, done: false };
    const index = indexOf(all);
    const followers = new Map(all.titles.map((row) => [row[0], row[5]]));
    const idOf = (ids: ProviderIds) => {
      const id = index.resolve(ids);
      return typeof id === "number" ? id : null;
    };
    const found = similarTitles(
      data.entries.flatMap((entry) => {
        const id = idOf(offlineIds(entry));
        if (id === null) return [];
        const people = followers.get(id) ?? null;
        return [
          {
            id,
            tags: entry.tags ?? [],
            related: (entry.relatedAnime ?? []).flatMap((url) => {
              const source = readSource(url);
              return (source && idOf({ [source.site]: source.id })) ?? [];
            }),
            weight:
              people === null
                ? Math.min(0.4, entry.sources.length / 25)
                : Math.min(1, Math.log10(1 + people) / 5),
          },
        ];
      }),
    );
    let updated = 0;
    for (const batch of chunks([...found].map(([id, picks]) => ({ id, picks })), 1000)) {
      if (timeLeft() < STOP_MS) return { updated, changed: false, state, done: false };
      updated += await store.writeSimilar(batch);
    }
    return { updated, changed: false, state };
  },
};

// Broadcasts ------------------------------------------------------------------------

const DAYS_BACK = 2;
const DAYS_AHEAD = 9;

/**
 * When episodes air. TVmaze caches its schedule for an hour, so asking more often
 * would only give the same answer. That an episode came out needs no request: its
 * time passes.
 */
const airing: Task = {
  name: "airing",
  provider: "tvmaze",
  clients: [tvmaze],
  minutes: HOUR,
  async run({ store, now }, state) {
    const dates = Array.from({ length: DAYS_BACK + DAYS_AHEAD + 1 }, (_, i) =>
      new Date(now.getTime() + (i - DAYS_BACK) * DAY_MS).toISOString().slice(0, 10),
    );
    const days = await Promise.allSettled(dates.map(tvmazeDay));
    const broadcasts = days.flatMap((day): Broadcast[] =>
      day.status === "fulfilled" ? day.value : [],
    );
    const failed = days.filter((day) => day.status === "rejected");
    if (failed.length === days.length) throw failed[0].reason;

    const shows = [...new Set(broadcasts.flatMap(({ tvdbId }) => tvdbId ?? []))];
    const { rows, unmatched } = matchBroadcasts(broadcasts, await store.candidates(shows));
    // An episode that is gone from the schedule is only removed when every day was
    // read, and some of it was understood.
    const complete = failed.length === 0 && rows.length > 0;
    const from = new Date(Date.parse(dates[0]) + DAY_MS);
    const to = complete ? new Date(Date.parse(dates[dates.length - 1])) : from;
    const updated = await store.writeAiring(from, to, rows);
    return {
      updated,
      state: { ...state, matched: rows.length, unmatched: unmatched.slice(0, 60) },
      note:
        `${rows.length} broadcasts matched, ${unmatched.length} shows not` +
        (failed.length > 0 ? `, ${failed.length} days failed` : ""),
    };
  },
};

/** Starts and ends shows by what was really broadcast. Runs every time. */
const status: Task = {
  name: "status",
  provider: "local",
  clients: [],
  minutes: 0,
  run: async ({ store }) => ({ updated: await store.settle() }),
};

// Lists from Kitsu ------------------------------------------------------------------

/** Moving further down than this isn't worth refreshing a page for. */
const TOP = 20;

/** Follower counts of what is on now, and the ranking worked out from them. */
const trending: Task = {
  name: "trending",
  provider: "kitsu",
  clients: [kitsu],
  minutes: 30,
  async run(context, state) {
    const result = await kitsuPages(context, "filter[status]=current&sort=-userCount", { pages: 5 });
    const basis = await context.store.trends();
    const top = (await context.store.featured(TOP)).items.map(({ id }) => id);
    return {
      ...result,
      changed: JSON.stringify(top) !== JSON.stringify(state.top),
      state: { top, basis },
      note: `ranked by ${basis}`,
    };
  },
};

const season: Task = {
  name: "season",
  provider: "kitsu",
  clients: [kitsu],
  minutes: 6 * HOUR,
  async run(context) {
    const current = seasonOf(context.now);
    return sum([
      await kitsuPages(context, "filter[status]=current&sort=-userCount", { pages: 25 }),
      await kitsuPages(
        context,
        `filter[season]=${current.season}&filter[seasonYear]=${current.year}&sort=-userCount`,
        { pages: 15 },
      ),
    ]);
  },
};

const upcoming: Task = {
  name: "upcoming",
  provider: "kitsu",
  clients: [kitsu],
  minutes: 12 * HOUR,
  run: async (context) =>
    sum([
      await kitsuPages(context, "filter[status]=upcoming,unreleased&sort=-userCount", { pages: 12 }),
      await kitsuPages(context, "filter[status]=tba&sort=-userCount", { pages: 8 }),
    ]),
};

const popular: Task = {
  name: "popular",
  provider: "kitsu",
  clients: [kitsu],
  minutes: 3 * HOUR,
  run: (context) => kitsuPages(context, "sort=-userCount", { pages: 5 }),
};

/** New titles. Kitsu sorts by when they were added, so it stops at the last one seen. */
const discovery: Task = {
  name: "discovery",
  provider: "kitsu",
  clients: [kitsu],
  minutes: 6 * HOUR,
  async run(context, state) {
    const seen = text(state.newest) ?? "";
    let newest = seen;
    const result = await kitsuPages(context, "sort=-createdAt", {
      pages: 10,
      stop(records) {
        const dates = records.map(({ fields }) => fields.addedAt ?? "").sort();
        const last = dates.at(-1) ?? "";
        if (last > newest) newest = last;
        return dates.length === 0 || dates[0] <= seen;
      },
    });
    return { ...result, changed: result.added > 0, state: { newest } };
  },
};

/** Turns Kitsu's ids of related titles into the catalog's. */
async function addRelations(store: CatalogStore, records: AnimeRecord[], kitsuIds: number[]) {
  const relations = await kitsuRelations(kitsuIds);
  const others = [...new Set([...relations.values()].flat().map((item) => item.kitsu))];
  const known = new IdIndex((await store.find({ kitsu: others })).titles, []);
  for (const record of records) {
    record.fields.relations = (relations.get(record.ids.kitsu!) ?? []).flatMap(
      ({ kitsu: other, relation }) => {
        const id = known.get("kitsu", other);
        return id === null ? [] : [{ id, relation }];
      },
    );
  }
}

/** Reads titles by their Kitsu ids, with everything their page shows. */
async function refresh(
  { store, timeLeft }: TaskContext,
  titles: Array<[id: number, kitsu: number]>,
): Promise<TaskResult & { done: boolean }> {
  const results: TaskResult[] = [];
  for (const batch of chunks(titles, KITSU_PAGE)) {
    if (timeLeft() < STOP_MS) return { ...sum(results), done: false };
    const kitsuIds = batch.map(([, id]) => id);
    const { records } = await kitsuAnime(`filter[id]=${kitsuIds.join(",")}`);
    if (records.length > 0) await addRelations(store, records, kitsuIds);
    results.push(await saveRecords(store, records, { add: false }));
    // Gone from Kitsu. What another provider knows stays, and so does the rest at first.
    const answered = new Set(records.map(({ ids }) => ids.kitsu));
    const gone = batch.flatMap(([id, kitsuId]) => (answered.has(kitsuId) ? [] : [id]));
    if (gone.length > 0) results.push({ removed: await store.gone(gone) });
  }
  return { ...sum(results), done: true };
}

/**
 * Every title in turn: what is on air or coming twice a day, what was never read
 * next, and the rest once a month. Kitsu changes the date of every title daily, so
 * it can't say which of them really changed.
 */
const details: Task = {
  name: "details",
  provider: "kitsu",
  clients: [kitsu],
  minutes: 0,
  async run(context) {
    const hours = Math.max(1, Math.round(minutesOf("DETAILS_AIRING", 12 * HOUR) / 60));
    // It can go on for hours, so it leaves half of the time to the tasks after it.
    const until = Math.max(context.timeLeft() / 2, STOP_MS);
    const results: TaskResult[] = [];
    while (context.timeLeft() > until) {
      const due = await context.store.due(3 * KITSU_PAGE, hours, 30);
      if (due.length === 0) return { ...sum(results), done: true };
      results.push(await refresh(context, due));
    }
    return { ...sum(results), done: false };
  },
};

/**
 * The titles members saved, daily. One that isn't in the catalog is looked up by
 * its id. Nothing is ever taken out of a list: a title that can't be found keeps
 * what was saved with it, and its number is noted here.
 */
const saved: Task = {
  name: "saved",
  provider: "kitsu",
  clients: [kitsu, arm],
  minutes: DAY,
  async run(context) {
    const { store } = context;
    const { found, missing } = await store.saved();
    const { titles } = await store.find({ id: found });
    const known = titles.flatMap(([id, , kitsuId]): Array<[number, number]> =>
      kitsuId ? [[id, kitsuId]] : [],
    );
    const results: TaskResult[] = [await refresh(context, known)];

    const hidden = new Set((await store.find({ id: missing })).hidden.map(([id]) => id));
    const unresolved: number[] = [];
    for (const batch of chunks(missing.filter((id) => !hidden.has(id)), KITSU_PAGE)) {
      const kitsuIds = await kitsuIdsOf(batch);
      const wanted = [...new Set(kitsuIds.values())];
      const records =
        wanted.length > 0 ? (await kitsuAnime(`filter[id]=${wanted.join(",")}`)).records : [];
      for (const record of records) {
        const id = batch.find((one) => kitsuIds.get(one) === record.ids.kitsu)!;
        record.ids = { ...idsFrom(id), kitsu: record.ids.kitsu };
      }
      const { ids, ...counts } = await saveRecords(store, records);
      results.push(counts);
      unresolved.push(...batch.filter((id) => !ids.includes(id)));
    }
    return {
      ...sum(results),
      changed: false,
      state: { found: found.length, hidden: hidden.size, unresolved: unresolved.slice(0, 500) },
      note: `${found.length} saved titles known, ${unresolved.length} not matched`,
    };
  },
};

// The rest --------------------------------------------------------------------------

const ANIDB_PER_RUN = 5;

async function orNone(list: Promise<EpisodeRecord[]>): Promise<EpisodeRecord[]> {
  try {
    return await list;
  } catch (error) {
    if ((error as { kind?: string }).kind === "not_found") return [];
    throw error;
  }
}

/** Names of episodes, from Kitsu and, where a client is registered, from AniDB. */
const episodes: Task = {
  name: "episodes",
  provider: "kitsu",
  clients: [kitsu, anidb],
  minutes: 0,
  async run({ store, timeLeft }) {
    let updated = 0;
    let asked = 0;
    // A long show takes many requests. Half of the time stays for the tasks after it.
    const until = Math.max(timeLeft() / 2, STOP_MS);
    for (const [id, kitsuId, anidbId] of await store.episodesDue(20)) {
      if (timeLeft() < until) break;
      let list = kitsuId ? await orNone(kitsuEpisodes(kitsuId, 60)) : [];
      const named = list.some(({ title }) => title);
      if (!named && anidbId && anidbEnabled() && asked++ < ANIDB_PER_RUN) {
        const answer = await anidbAnime(anidbId);
        if (answer?.episodes.length) list = answer.episodes;
        if (answer) await saveRecords(store, [answer.record], { add: false });
      }
      await store.writeEpisodes([{ anime_id: id, episodes: list }]);
      updated++;
    }
    return { updated, changed: false };
  },
};

const COVERS_PER_RUN = 300;

/**
 * Looks at every new cover once. One that isn't there, or that only says "missing",
 * is taken off. The next provider's takes its place and is looked at in turn. When
 * there is none, the artwork task looks for another.
 */
const colors: Task = {
  name: "colors",
  provider: "local",
  clients: [],
  minutes: 0,
  async run({ store, timeLeft }) {
    const sharp = await loadSharp();
    if (!sharp) return { changed: false, note: "skipped, the image library isn't installed" };
    let updated = 0;
    let refused = 0;
    let failed = 0;
    let reason: unknown;
    for (const batch of chunks(await store.colorsDue(COVERS_PER_RUN), 6)) {
      if (timeLeft() < STOP_MS) break;
      const found = await Promise.allSettled(
        batch.map(async ([id, cover]) => ({ id, cover, answer: await readCover(sharp, cover) })),
      );
      const read = found.flatMap((one) => (one.status === "fulfilled" ? [one.value] : []));
      const bad = read.filter(({ answer }) => answer === "refused");
      const good = read.flatMap(({ id, cover, answer }) =>
        answer === "refused" ? [] : [{ id, cover, color: answer.color }],
      );
      if (good.length > 0) await store.writeColors(good);
      if (bad.length > 0) await store.refuseCovers(bad.map(({ id, cover }) => ({ id, cover })));
      updated += good.length;
      refused += bad.length;
      failed += found.length - read.length;
      reason ??= found.find((one) => one.status === "rejected")?.reason;
      // The network or a whole picture server is down.
      if (failed >= 30 && updated + refused === 0) throw reason;
    }
    const notes = [
      refused > 0 ? `${refused} covers taken off` : "",
      failed > 0 ? `${failed} couldn't be read now` : "",
    ].filter(Boolean);
    return { updated, changed: refused > 0, note: notes.join(", ") || undefined };
  },
};

type Picture = Partial<Pick<{ [F in keyof RecordFields]: RecordFields[F] | null }, "cover" | "coverLarge">>;

const ARTWORK_PER_RUN = 500;

/** A provider that is asked for one title at a time, so only for some in each run. */
interface CoverProvider {
  provider: AnimeRecord["provider"];
  perRun: number;
  enabled(): boolean;
  /** Whether it can know the title. */
  knows(row: CoverlessRow): boolean;
  find(row: CoverlessRow): Promise<Picture | null | undefined>;
}

const COVER_PROVIDERS: CoverProvider[] = [
  {
    provider: "jikan",
    perRun: 40,
    enabled: jikanEnabled,
    knows: (row) => Boolean(row.mal_id),
    find: async (row) => (await jikanDetail(row.mal_id!)).record.fields,
  },
  {
    provider: "anidb",
    perRun: 5,
    enabled: anidbEnabled,
    knows: (row) => Boolean(row.anidb_id),
    find: async (row) => (await anidbAnime(row.anidb_id!))?.record.fields,
  },
  {
    provider: "tvmaze",
    perRun: 40,
    enabled: () => true,
    // Only titles that are a whole season: half of one shares its poster with the other.
    knows: (row) => Boolean(row.tvdb_id && row.season) && row.episodes_before === 0,
    find: (row) => tvmazePoster(row.tvdb_id!, row.season!),
  },
];

/** The ids that `state.tried` holds for a provider. What a run saved is only JSON. */
function triedBefore(state: Record<string, unknown>, provider: string): Set<number> {
  const ids = (state.tried as Record<string, unknown> | undefined)?.[provider];
  return new Set(Array.isArray(ids) ? ids.filter((id) => Number.isSafeInteger(id)) : []);
}

/**
 * Covers for titles that Kitsu has none for, from the other providers. They are found
 * by id only, so a picture can't come from another season or a title of the same
 * name. Each title is tried once a week until it has one. A title that a provider
 * had no turn for stays due, and `state.tried` remembers who was asked already.
 */
const artworkTask: Task = {
  name: "artwork",
  provider: "offline",
  clients: [github, jikan, anidb, tvmaze],
  minutes: DAY,
  async run({ store, timeLeft }, state) {
    const due = new Map((await store.artworkDue(ARTWORK_PER_RUN)).map((row) => [row.id, row]));
    if (due.size === 0) return { state };
    const total = due.size;
    const results: TaskResult[] = [];
    const from: Record<string, number> = {};
    const problems: string[] = [];
    // Takes over only the picture: the provider's other answers have their own tasks.
    const save = async (
      provider: AnimeRecord["provider"],
      found: Array<{ id: number } & Picture>,
      at = new Date().toISOString(),
    ) => {
      const covers = new Map(found.filter(({ cover }) => cover).map((one) => [one.id, one]));
      for (const ids of chunks([...covers.keys()])) {
        const rows = (await store.rows(ids)).flatMap((row) => {
          const { cover, coverLarge } = covers.get(row.id)!;
          if (row.card.cover) return [];
          const next = applyRecord({ ...row, seen: {} }, row.id, {
            provider, at, adult: false, ids: {}, fields: { cover, coverLarge: coverLarge ?? cover },
          });
          // Its answer about the rest of the title has its own date, which stays.
          return next.card.cover ? [{ ...next, seen: row.seen }] : [];
        });
        if (rows.length === 0) continue;
        results.push({ updated: await store.write(rows) });
        from[provider] = (from[provider] ?? 0) + rows.length;
        for (const { id } of rows) due.delete(id);
      }
    };
    /** One provider that fails must not keep the next from being asked. */
    const attempt = async (provider: string, work: () => Promise<void>): Promise<boolean> => {
      try {
        await work();
        return true;
      } catch (error) {
        problems.push(`${provider}: ${(error as Error).message}`);
        return false;
      }
    };
    const offlineAnswered = await attempt("offline", async () => {
      const { data } = await readOffline(null);
      if (!data) return;
      const wanted = new IdIndex(
        [...due.values()].map((row) => [row.id, row.mal_id, row.kitsu_id, row.anidb_id]),
        [],
      );
      const found = data.entries.flatMap((entry) => {
        const id = wanted.resolve(offlineIds(entry));
        return typeof id === "number" ? [{ id, ...mapOffline(entry, data.date).fields }] : [];
      });
      await save("offline", found, data.date);
    });

    const tried: Record<string, Set<number>> = {};
    /** Titles that some provider had no turn for. */
    const waiting = new Set<number>();
    for (const { provider, perRun, enabled, knows, find } of COVER_PROVIDERS) {
      if (!enabled()) continue;
      const asked = (tried[provider] = triedBefore(state, provider));
      const left = [...due.values()].filter((row) => knows(row) && !asked.has(row.id));
      await attempt(provider, async () => {
        for (const row of left.slice(0, perRun)) {
          if (timeLeft() < STOP_MS) break;
          // Before asking, so that one title that always fails can't hold up the rest.
          asked.add(row.id);
          const picture = await find(row).catch((error) => {
            if ((error as { kind?: string }).kind === "not_found") return null;
            throw error;
          });
          await save(provider, [{ id: row.id, ...picture }]);
        }
      });
      for (const { id } of left) if (!asked.has(id)) waiting.add(id);
    }

    // The offline database is asked for all of them at once, so without it nobody is done.
    const finished = offlineAnswered ? [...due.keys()].filter((id) => !waiting.has(id)) : [];
    if (finished.length > 0) await store.artworkAsked(finished);
    const stillDue = offlineAnswered ? waiting : new Set(due.keys());
    const found = Object.entries(from).map(([provider, count]) => `${count} from ${provider}`);
    return {
      ...sum(results),
      state: {
        asked: total,
        found: from,
        problems,
        // Only titles that are still due, so this can't grow.
        tried: Object.fromEntries(
          Object.entries(tried).map(([name, ids]) => [name, [...ids].filter((id) => stillDue.has(id))]),
        ),
      },
      note: [`${total - due.size} of ${total} missing covers found`, ...found, ...problems].join(", "),
      // More than one run's worth was missing.
      done: total < ARTWORK_PER_RUN || problems.length > 0,
    };
  },
};

const JIKAN_TITLES = 40;

/** Better English titles, genres and people's own suggestions, where Jikan is set up. */
const jikanTask: Task = {
  name: "jikan",
  provider: "jikan",
  clients: [jikan],
  minutes: 12 * HOUR,
  enabled: jikanEnabled,
  async run({ store, timeLeft }) {
    const results: TaskResult[] = [];
    for (const path of ["seasons/now", "seasons/upcoming"]) {
      for (let page = 1; page <= 6 && timeLeft() > STOP_MS; page++) {
        const { records, hasNext } = await jikanList(path, page);
        results.push(await saveRecords(store, records));
        if (!hasNext) break;
      }
    }
    const top = (await store.featured(JIKAN_TITLES)).items.map(({ id }) => id);
    for (const [, malId] of (await store.find({ id: top })).titles) {
      if (!malId || timeLeft() < STOP_MS) continue;
      const { record, relations } = await jikanDetail(malId);
      const picks = await jikanRecommendations(malId);
      const known = await lookUp(
        store,
        [...relations.map(({ mal }) => mal), ...picks].map((mal) => ({ mal })),
      );
      record.fields.relations = relations.flatMap(({ mal, relation }) => {
        const id = known.get("mal", mal);
        return id === null ? [] : [{ id, relation }];
      });
      record.fields.recommendations = picks.flatMap((mal) => known.get("mal", mal) ?? []);
      results.push(await saveRecords(store, [record], { add: false }));
    }
    return sum(results);
  },
};

/** In the order they run: what others build on first, what can take long last. */
export const TASKS: readonly Task[] = [
  offline,
  links,
  // Broadcasts are matched by when a title started, which these two know.
  season,
  upcoming,
  airing,
  status,
  trending,
  popular,
  discovery,
  saved,
  jikanTask,
  similar,
  details,
  artworkTask,
  episodes,
  colors,
];
