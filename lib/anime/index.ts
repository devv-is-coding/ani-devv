import { cacheLife, cacheTag } from "next/cache";

import { unixNow } from "@/lib/clock";

import { detailLife, profiles, seasonOf, tags } from "./cache";
import { isNotFound } from "./errors";
import { interestSignal, withInterest } from "./interest";
import type { AiringResult, AnimeSource } from "./source";
import { anilistSource } from "./sources/anilist";
import type {
  AiringEntry,
  AnimeDetail,
  AnimeSummary,
  FeaturedAnime,
  Paginated,
  SearchQuery,
  Season,
} from "./types";

/**
 * Public data API.
 *
 * The single place the rest of the app talks to for anime data. Two jobs:
 *
 *  1. Bind the active provider. Swapping `anilistSource` for another adapter,
 *     or composing several, happens here and nowhere else.
 *  2. Own caching policy. Everything fetched goes through a `use cache` function
 *     with an explicit lifetime and tag, which is what keeps a 30 req/min
 *     upstream viable under real traffic.
 *
 * Constraint to respect when extending: `use cache` bodies cannot read
 * `cookies()`, `headers()`, or `searchParams`. Read those in the calling
 * component and pass the values in as arguments — they become part of the
 * cache key automatically. An AbortSignal can't be an argument either, so a
 * caller that can leave goes through `withInterest`.
 */
const source: AnimeSource = anilistSource;

const HOUR = 3600;
const DAY = 24 * HOUR;

export interface AiringWindowResult {
  /** The instant the window was built from, in Unix seconds. */
  now: number;
  entries: AiringEntry[];
}

/**
 * Null when the title doesn't exist, or is for adults only. It can't throw for
 * that: an error that crosses a cache boundary loses its type in production, so
 * the caller couldn't tell a missing title from a broken one.
 */
export async function getAnimeById(id: number): Promise<AnimeDetail | null> {
  "use cache";
  cacheTag(tags.all, tags.detail(id));
  let anime: AnimeDetail | null;
  try {
    anime = await source.getById(id);
  } catch (error) {
    if (!isNotFound(error)) throw error;
    anime = null;
  }
  cacheLife(detailLife(anime, unixNow()));
  return anime;
}

/** The same search written differently must not cost another request. */
export function normalizeQuery(query: SearchQuery): SearchQuery {
  const term = query.term?.trim().replace(/\s+/g, " ").toLowerCase();
  const known = {
    ...query,
    term: term || undefined,
    genres: query.genres?.length ? [...new Set(query.genres)].sort() : undefined,
    ids: query.ids?.length ? [...new Set(query.ids)].sort((a, b) => a - b) : undefined,
  };
  return Object.fromEntries(
    Object.entries(known)
      .filter(([, value]) => value !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
}

const searchKey = (query: SearchQuery) => `search:${JSON.stringify(query)}`;

async function cachedSearch(query: SearchQuery): Promise<Paginated<AnimeSummary>> {
  "use cache";
  cacheLife(profiles.search);
  cacheTag(tags.all, tags.search);
  return source.search(query, interestSignal(searchKey(query)));
}

/** Pass `signal` when the caller can leave before the answer comes. */
export async function searchAnime(
  query: SearchQuery,
  signal?: AbortSignal,
): Promise<Paginated<AnimeSummary>> {
  const normal = normalizeQuery(query);
  return withInterest(searchKey(normal), signal, () => cachedSearch(normal));
}

/**
 * The titles that trend most, in AniList's order. None is skipped for missing
 * artwork: a hero that says what is trending has to show exactly that.
 */
export async function getFeatured(
  limit = 10,
): Promise<{ now: number; items: FeaturedAnime[] }> {
  "use cache";
  cacheLife(profiles.featured);
  cacheTag(tags.all, tags.featured);
  // A few more, in case one can't be used at all.
  const items = await source.getFeatured(limit + 5);
  return { now: unixNow(), items: items.slice(0, limit) };
}

/** A few well-known covers for each genre, for the Genres page. */
export async function getGenreArtwork(
  genres: string[],
): Promise<Record<string, string[]>> {
  "use cache";
  cacheLife(profiles.detail);
  cacheTag(tags.all, tags.search);
  return source.getGenreArtwork(genres);
}

const recommendationsKey = (ids: number[]) => `recommendations:${ids.join(",")}`;

async function cachedRecommendations(ids: number[]): Promise<AnimeSummary[]> {
  "use cache";
  cacheLife(profiles.recommendations);
  cacheTag(tags.all, tags.recommendations);
  return source.getRecommendations(ids, interestSignal(recommendationsKey(ids)));
}

/** Suggestions from a few liked titles. The order of the ids doesn't matter. */
export async function getRecommendations(
  ids: number[],
  signal?: AbortSignal,
): Promise<AnimeSummary[]> {
  const sorted = [...new Set(ids)].sort((a, b) => a - b);
  return withInterest(recommendationsKey(sorted), signal, () => cachedRecommendations(sorted));
}

/**
 * The season we are in. The clock is read inside the cache boundary on purpose:
 * every visitor sees the same season until the entry revalidates.
 */
export async function getCurrentSeason(): Promise<{ season: Season; year: number }> {
  "use cache";
  cacheLife(profiles.season);
  return seasonOf(new Date());
}

/**
 * Broadcasts around now, with the reference time the window was built from.
 *
 * `now` is returned so the first render measures countdowns against the same
 * instant the schedule was queried for. The browser takes over from there.
 */
async function airingAround(
  direction: "next" | "past",
  hours: number,
  limit: number,
): Promise<AiringWindowResult> {
  "use cache";
  cacheLife(profiles.airing);
  cacheTag(tags.all, tags.airing);

  const now = unixNow();
  const { entries } = await source.getAiring(
    direction === "next"
      ? { from: now, to: now + hours * HOUR, order: "soonest", limit }
      : { from: now - hours * HOUR, to: now, order: "latest", limit },
  );
  return { now, entries };
}

export const getAiringSoon = (limit: number, hours = 48) =>
  airingAround("next", hours, limit);

export const getLatestReleases = (limit: number, hours = 48) =>
  airingAround("past", hours, limit);

const BLOCK_DAYS = 3;
/** Twelve pages. Three busy days have about 250 broadcasts. */
const MAX_PER_BLOCK = 600;

/** Three UTC days of broadcasts. `block` counts blocks since 1970. */
async function scheduleBlock(block: number): Promise<AiringResult> {
  "use cache";
  cacheLife(profiles.schedule);
  cacheTag(tags.all, tags.airing);
  const from = block * BLOCK_DAYS * DAY;
  return source.getAiring({
    // The API leaves both ends out, so the first second is asked for this way.
    from: from - 1,
    to: from + BLOCK_DAYS * DAY,
    order: "soonest",
    limit: MAX_PER_BLOCK,
  });
}

export interface WeekSchedule {
  entries: AiringEntry[];
  /** False when some days failed to load, or had more broadcasts than we fetch. */
  complete: boolean;
}

/** The blocks that cover yesterday to a week ahead. */
export function scheduleBlocks(now: number): number[] {
  const size = BLOCK_DAYS * DAY;
  const first = Math.floor((now - DAY) / size);
  const last = Math.floor((now + 7 * DAY) / size);
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/**
 * Every broadcast from yesterday to a week ahead. Wider than a week because a
 * visitor's "today" can start up to 14 hours before or after ours.
 *
 * It is cached in blocks of three days. When AniList's limit stops one of them,
 * the rest still shows, and the next visit only has to fetch what is missing.
 * Single days would fill fewer rows of each page and cost twice the requests.
 */
export async function getWeekSchedule(now: number): Promise<WeekSchedule> {
  const blocks = await Promise.allSettled(scheduleBlocks(now).map(scheduleBlock));
  const loaded = blocks.flatMap((block) => (block.status === "fulfilled" ? [block.value] : []));
  if (loaded.length === 0) throw (blocks[0] as PromiseRejectedResult).reason;
  return {
    entries: loaded.flatMap((block) => block.entries),
    complete: loaded.length === blocks.length && loaded.every((block) => block.complete),
  };
}

export { tags } from "./cache";
export { SourceError } from "./errors";
export * from "./types";
