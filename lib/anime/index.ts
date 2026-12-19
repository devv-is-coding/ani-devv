import { cacheLife, cacheTag } from "next/cache";

import { profiles, seasonOf, tags } from "./cache";
import { isNotFound } from "./errors";
import type { AnimeSource } from "./source";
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
 *  2. Own caching policy. Every fetching export is a `use cache` boundary with
 *     an explicit lifetime and tag, which is what keeps a 30 req/min upstream
 *     viable under real traffic.
 *
 * Constraint to respect when extending: `use cache` bodies cannot read
 * `cookies()`, `headers()`, or `searchParams`. Read those in the calling
 * component and pass the values in as arguments — they become part of the
 * cache key automatically.
 */
const source: AnimeSource = anilistSource;

const HOUR = 3600;

export interface AiringWindowResult {
  /** The instant the window was built from, in Unix seconds. */
  now: number;
  entries: AiringEntry[];
}

/**
 * Null when the title doesn't exist. It can't throw for that: an error that
 * crosses a cache boundary loses its type in production, so the caller couldn't
 * tell a missing title from a broken one.
 */
export async function getAnimeById(id: number): Promise<AnimeDetail | null> {
  "use cache";
  cacheLife(profiles.detail);
  cacheTag(tags.all, tags.detail(id));
  try {
    return await source.getById(id);
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

export async function searchAnime(query: SearchQuery): Promise<Paginated<AnimeSummary>> {
  "use cache";
  cacheLife(profiles.search);
  cacheTag(tags.all, tags.search);
  return source.search(query);
}

/** Trending titles that have the wide artwork the home page hero needs. */
export async function getFeatured(limit = 5): Promise<FeaturedAnime[]> {
  "use cache";
  cacheLife(profiles.featured);
  cacheTag(tags.all, tags.featured);
  const items = await source.getFeatured(limit * 3);
  return items.filter((item) => item.bannerImage && item.description).slice(0, limit);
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

/**
 * Suggestions from a few liked titles. Callers should pass ids sorted, so people
 * with the same favourites share one cache entry.
 */
export async function getRecommendations(ids: number[]): Promise<AnimeSummary[]> {
  "use cache";
  cacheLife(profiles.recommendations);
  cacheTag(tags.all, tags.recommendations);
  return source.getRecommendations(ids);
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

  const now = Math.floor(Date.now() / 1000);
  const entries = await source.getAiring(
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

/**
 * Nine days from yesterday. Wider than a week because a visitor's "today" can
 * start up to 14 hours before or after ours.
 */
export async function getWeekSchedule(): Promise<AiringWindowResult> {
  "use cache";
  cacheLife(profiles.schedule);
  cacheTag(tags.all, tags.airing);

  const now = Math.floor(Date.now() / 1000);
  const from = now - 24 * HOUR;
  const entries = await source.getAiring({
    from,
    to: from + 9 * 24 * HOUR,
    order: "soonest",
    limit: 500,
  });
  return { now, entries };
}

export { tags } from "./cache";
export { SourceError } from "./errors";
export type * from "./types";
