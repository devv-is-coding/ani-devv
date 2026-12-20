import type { SourceError } from "@/lib/anime/errors";
import type { ProviderIds } from "@/lib/anime/ids";
import type { EpisodeRecord } from "@/lib/anime/sources/kitsu";
import type { CatalogRow } from "@/lib/anime/sources/record";
import { callRpc, type RpcConfig } from "@/lib/supabase/rpc";

/**
 * What the sync job does with the database. Every method is one function in
 * supabase/migrations/, and only the secret key may call them.
 */

/** [id, MyAnimeList, Kitsu, AniDB] */
export type IdRow = [id: number, mal: number | null, kitsu: number | null, anidb: number | null];
/** The same, and whether it is hidden because it was deleted rather than for adults. */
export type HiddenIdRow = [...IdRow, deleted?: boolean];
export type IndexRow = [...IdRow, hash: string | null, popularity: number | null];

export interface Found {
  titles: IdRow[];
  hidden: HiddenIdRow[];
}

export interface TaskStatus {
  task: string;
  provider: string;
  last_attempt: string | null;
  last_success: string | null;
  next_due: string | null;
  changed_at: string | null;
  updated: number;
  added: number;
  failed_requests: number;
  rate_limited: number;
  failures_in_a_row: number;
  state: Record<string, unknown>;
  error: string | null;
}

export interface Candidate {
  id: number;
  status: CatalogRow["status"];
  /** "2026-10-03" */
  start: string | null;
  episodes: number | null;
  search: string;
  tvdb: number | null;
  season: number | null;
  before: number | null;
}

export interface AiringRow {
  anime_id: number;
  episode: number;
  /** Unix seconds. */
  airing_at: number;
  title: string | null;
}

export interface LinkRow {
  anime_id: number;
  tvdb_id: number;
  season: number | null;
  episodes_before: number;
}

export interface HiddenRow {
  id: number;
  mal_id: number | null;
  kitsu_id: number | null;
  anidb_id: number | null;
  reason: "adult" | "deleted";
}

export interface CoverlessRow {
  id: number;
  mal_id: number | null;
  kitsu_id: number | null;
  anidb_id: number | null;
  tvdb_id: number | null;
  season: number | null;
  episodes_before: number | null;
}

export type CatalogStore = ReturnType<typeof createStore>;

const INDEX_PAGE = 10_000;
const ATTEMPTS = 3;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createStore(config: RpcConfig) {
  /** Every function can safely run twice, so one that failed is simply called again. */
  async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await callRpc<T>(config, `catalog_${name}`, args, { timeoutMs: 65_000 });
      } catch (error) {
        if (attempt === ATTEMPTS || !(error as SourceError).retryable) throw error;
        await sleep(1000 * 2 ** attempt);
      }
    }
  }

  return {
    async index(): Promise<{ titles: IndexRow[]; hidden: HiddenIdRow[] }> {
      const all = { titles: [] as IndexRow[], hidden: [] as HiddenIdRow[] };
      for (let after = 0; ; ) {
        const page = await call<typeof all>("index", { after, count: INDEX_PAGE });
        all.titles.push(...page.titles);
        all.hidden.push(...page.hidden);
        const full = [page.titles, page.hidden].filter((rows) => rows.length === INDEX_PAGE);
        if (full.length === 0) break;
        // Both lists go on from the same id, so stop at the one that got less far.
        after = Math.min(...full.map((rows) => rows[rows.length - 1][0]));
      }
      const unique = <T extends HiddenIdRow | IndexRow>(rows: T[]) => [
        ...new Map(rows.map((row) => [row[0], row])).values(),
      ];
      return { titles: unique(all.titles), hidden: unique(all.hidden) };
    },
    find: (ids: { id?: number[] } & { [K in Exclude<keyof ProviderIds, "anilist">]?: number[] }) =>
      call<Found>("find", { ids: { id: [], mal: [], kitsu: [], anidb: [], ...ids } }),
    rows: (ids: number[]) =>
      ids.length > 0 ? call<CatalogRow[]>("rows", { ids }) : Promise.resolve([]),
    write: (titles: CatalogRow[]) => call<number>("write", { titles }),
    checked: (ids: number[]) => call<void>("checked", { ids }),
    hide: (titles: HiddenRow[]) => call<void>("hide", { titles }),
    /** Titles Kitsu no longer has. Answers how many were taken out of the catalog. */
    gone: (ids: number[]) => call<number>("gone", { ids }),
    artworkDue: (count: number) => call<CoverlessRow[]>("artwork_due", { count }),
    artworkAsked: (ids: number[]) => call<void>("artwork_asked", { ids }),
    refuseCovers: (covers: Array<{ id: number; cover: string }>) =>
      call<void>("refuse_covers", { covers }),
    candidates: (shows: number[]) => call<Candidate[]>("candidates", { shows }),
    writeAiring: (after: Date, before: Date, broadcasts: AiringRow[]) =>
      call<number>("write_airing", {
        after: after.toISOString(),
        before: before.toISOString(),
        broadcasts,
      }),
    writeLinks: (links: LinkRow[]) => call<void>("write_links", { links }),
    writeEpisodes: (lists: Array<{ anime_id: number; episodes: EpisodeRecord[] }>) =>
      call<void>("write_episodes", { lists }),
    writeSimilar: (titles: Array<{ id: number; picks: number[] }>) =>
      call<number>("write_similar", { titles }),
    writeColors: (colors: Array<{ id: number; cover: string; color: string | null }>) =>
      call<void>("write_colors", { colors }),
    settle: () => call<number>("settle"),
    trends: () => call<"growth" | "followers">("trends"),
    featured: (count: number) => call<{ items: Array<{ id: number }> }>("featured", { count }),
    due: (count: number, airingHours: number, otherDays: number) =>
      call<Array<[id: number, kitsu: number]>>("due", {
        count,
        airing_hours: airingHours,
        other_days: otherDays,
      }),
    episodesDue: (count: number) =>
      call<Array<[id: number, kitsu: number | null, anidb: number | null]>>("episodes_due", { count }),
    colorsDue: (count: number) => call<Array<[id: number, cover: string]>>("colors_due", { count }),
    saved: () => call<{ found: number[]; missing: number[] }>("saved"),
    readSync: () => call<TaskStatus[]>("sync_read"),
    writeSync: (status: TaskStatus) => call<void>("sync_write", { status }),
  };
}
