import { cacheLife, cacheTag } from "next/cache";

import { profiles, seasonOf, tags } from "./cache";
import { anilistSource } from "./sources/anilist";
import type { AnimeSource } from "./source";
import type {
  AnimeDetail,
  AnimeSummary,
  Paginated,
  Season,
  SearchQuery,
} from "./types";

/**
 * Public data API.
 *
 * The single place the rest of the app talks to for anime data. Two jobs:
 *
 *  1. Bind the active provider. Swapping `anilistSource` for another adapter,
 *     or composing several, happens here and nowhere else.
 *  2. Own caching policy. Every export is a `use cache` boundary with an
 *     explicit lifetime and tag, which is what keeps a 30 req/min upstream
 *     viable under real traffic.
 *
 * Constraint to respect when extending: `use cache` bodies cannot read
 * `cookies()`, `headers()`, or `searchParams`. Read those in the calling
 * component and pass the values in as arguments — they become part of the
 * cache key automatically.
 */
const source: AnimeSource = anilistSource;

export async function getAnimeById(id: number): Promise<AnimeDetail> {
  "use cache";
  cacheLife(profiles.detail);
  cacheTag(tags.all, tags.detail(id));

  return source.getById(id);
}

export async function searchAnime(
  query: SearchQuery,
): Promise<Paginated<AnimeSummary>> {
  "use cache";
  cacheLife(profiles.search);
  cacheTag(tags.all, tags.search);

  return source.search(query);
}

export async function getTrending(limit = 24): Promise<AnimeSummary[]> {
  "use cache";
  cacheLife(profiles.trending);
  cacheTag(tags.all, tags.trending);

  return source.getTrending(limit);
}

export async function getSeasonal(
  season: Season,
  year: number,
  limit = 24,
): Promise<AnimeSummary[]> {
  "use cache";
  cacheLife(profiles.seasonal);
  cacheTag(tags.all, tags.seasonal(season, year));

  return source.getSeasonal(season, year, limit);
}

/**
 * Current season's line-up.
 *
 * `Date.now()` is non-deterministic, so it is read inside the cache boundary on
 * purpose: the resolved season is baked into the entry and every visitor sees
 * the same one until it revalidates. Seasons turn over four times a year, so a
 * daily revalidation is comfortably inside the tolerance.
 */
export async function getCurrentSeason(limit = 24): Promise<{
  season: Season;
  year: number;
  items: AnimeSummary[];
}> {
  "use cache";
  cacheLife(profiles.seasonal);

  const { season, year } = seasonOf(new Date());
  cacheTag(tags.all, tags.seasonal(season, year));

  return { season, year, items: await source.getSeasonal(season, year, limit) };
}

/**
 * Upcoming episodes, with the reference time the window was built from.
 *
 * `now` is returned rather than read in the component because countdowns must
 * be measured against the same instant the schedule was queried for — and
 * because reading a clock during render is impure. It is only as stale as this
 * entry's short lifetime allows.
 */
export async function getAiringSoon(
  limit = 12,
  withinHours = 24,
): Promise<{ now: number; items: AnimeSummary[] }> {
  "use cache";
  cacheLife(profiles.airing);
  cacheTag(tags.all, tags.airing);

  const now = Math.floor(Date.now() / 1000);
  return { now, items: await source.getAiringSoon(limit, withinHours) };
}

export { tags, seasonOf } from "./cache";
export { SourceError, isNotFound } from "./errors";
export type * from "./types";
