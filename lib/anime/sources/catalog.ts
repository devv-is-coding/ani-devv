import { recordFailure, recordOk } from "@/lib/monitoring/metrics";
import { supabaseConfig } from "@/lib/supabase/config";
import { callRpc } from "@/lib/supabase/rpc";

import { SourceError } from "../errors";
import type { AnimeSource } from "../source";
import type {
  AiringEntry,
  AnimeDetail,
  AnimeSummary,
  FeaturedAnime,
  RelatedAnime,
} from "../types";
import type { Versions } from "../versions";
import { searchable } from "./normalize";
import type { CatalogLink } from "./record";

/**
 * The site's own catalog, in its database. The sync job (lib/catalog/) fills it
 * from several providers, so a page never waits for any of them.
 *
 * The answers are made by the functions in supabase/migrations/, already in the
 * shape of `../types.ts`. `ready` is false while the catalog is still empty.
 */
type Ready<T> = T & { ready: boolean };

interface DetailRow
  extends Omit<AnimeDetail, "streamingLinks" | "studios" | "trailer" | "relations"> {
  studios: string[];
  streaming: CatalogLink[];
  trailer: string | null;
  relations: RelatedAnime[];
}

const TIMEOUT_MS = 8000;
/** Failures in a row before the database is left alone, and for how long. */
const REST_AFTER = 3;
const REST_MS = 20_000;
const health = { failures: 0, restUntil: 0 };
/**
 * Genres in one question. All 18 together take about four seconds, and the database
 * stops a visitor's query after three.
 */
const GENRES_AT_ONCE = 3;

async function call<T>(
  name: string,
  args: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<T> {
  if (!supabaseConfig) throw new SourceError("upstream", "No database is set up");
  if (Date.now() < health.restUntil) {
    throw new SourceError("upstream", "The catalog failed several times and is left alone for now");
  }
  const startedAt = performance.now();
  try {
    const answer = await callRpc<T>(supabaseConfig, `catalog_${name}`, args, {
      signal,
      timeoutMs: TIMEOUT_MS,
    });
    health.failures = 0;
    recordOk("catalog", performance.now() - startedAt);
    return answer;
  } catch (error) {
    const kind = error instanceof SourceError ? error.kind : "unknown";
    if (kind !== "cancelled") {
      recordFailure("catalog", kind, performance.now() - startedAt);
      if (++health.failures >= REST_AFTER) {
        health.failures = 0;
        health.restUntil = Date.now() + REST_MS;
      }
    }
    throw error;
  }
}

async function read<T>(...args: Parameters<typeof call>): Promise<T> {
  const answer = await call<Ready<T>>(...args);
  if (!answer.ready) throw new SourceError("upstream", "The catalog is still empty");
  return answer;
}

/** YouTube is the only site the catalog has trailers from. */
export const youtubeTrailer = (id: string | null) =>
  id
    ? { id, site: "youtube", thumbnail: null, url: `https://www.youtube.com/watch?v=${id}` }
    : null;

/** The site's lists need a number to tell entries apart. The names have none. */
export const toLinks = (links: CatalogLink[]) =>
  links.map(({ site, url }, id) => ({ id, site, url, note: null, color: null, iconUrl: null }));
export const toStudios = (names: string[]) => names.map((name, id) => ({ id, name }));

export const readVersions = (anime?: number): Promise<Versions> =>
  call<Versions | null>("versions", anime === undefined ? {} : { anime }).then((v) => v ?? {});

export interface SyncStatus {
  titles: number;
  broadcastsAhead: number;
  tasks: Array<{
    task: string;
    provider: string;
    lastAttempt: string | null;
    lastSuccess: string | null;
    nextDue: string | null;
    changedAt: string | null;
    updated: number;
    added: number;
    failedRequests: number;
    rateLimited: number;
    failuresInARow: number;
  }>;
}
export const readSyncStatus = () => call<SyncStatus>("status");

export const catalogSource: AnimeSource = {
  name: "catalog",

  async getById(id) {
    const { anime, hidden } = await read<{ anime: DetailRow | null; hidden: boolean }>("detail", {
      anime: id,
    });
    if (hidden || !anime) return null;
    const { streaming, studios, trailer, ...rest } = anime;
    return {
      ...rest,
      studios: toStudios(studios),
      streamingLinks: toLinks(streaming),
      trailer: youtubeTrailer(trailer),
    };
  },

  async search(query, signal) {
    // The catalog holds its titles without punctuation, so the words need the same.
    const term = query.term && searchable(query.term);
    if (term === "") {
      return { items: [], pageInfo: { currentPage: query.page ?? 1, hasNextPage: false } };
    }
    const { items, hasNext } = await read<{ items: AnimeSummary[]; hasNext: boolean }>(
      "search",
      { query: { ...query, term } },
      signal,
    );
    return { items, pageInfo: { currentPage: query.page ?? 1, hasNextPage: hasNext } };
  },

  async getFeatured(limit) {
    return (await read<{ items: FeaturedAnime[] }>("featured", { count: limit })).items;
  },

  async getAiring({ from, to, order, limit }) {
    const { entries, complete } = await read<{ entries: AiringEntry[]; complete: boolean }>(
      "broadcasts",
      { after: from, before: to, latest: order === "latest", count: limit },
    );
    return { entries, complete };
  },

  async getGenreArtwork(genres) {
    const found: Record<string, Array<{ id: number; cover: string; others?: string[] }>> = {};
    const add = async (names: string[]) =>
      Object.assign(found, (await read<{ genres: typeof found }>("genre_covers", { names })).genres);
    // One after another: side by side they slow each other down past the same limit.
    for (let i = 0; i < genres.length; i += GENRES_AT_ONCE) {
      const names = genres.slice(i, i + GENRES_AT_ONCE);
      try {
        await add(names);
      } catch {
        // A database that was idle can be too slow even for these. A real outage fails again.
        for (const name of names) await add([name]);
      }
    }
    // The biggest shows top several genres, so each cover is used only once.
    const used = new Set<number>();
    return Object.fromEntries(
      genres.map((genre) => {
        const fresh = (found[genre] ?? []).filter(({ id }) => !used.has(id)).slice(0, 3);
        for (const { id } of fresh) used.add(id);
        return [genre, fresh.map(({ cover, others = [] }) => [cover, ...others])];
      }),
    );
  },

  async getRecommendations(ids, signal) {
    return (await read<{ items: AnimeSummary[] }>("recommended", { ids }, signal)).items;
  },
};
