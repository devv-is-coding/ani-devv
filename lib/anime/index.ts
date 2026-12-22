import { cacheLife, cacheTag } from "next/cache";

import { unixNow } from "@/lib/clock";
import { supabaseConfig } from "@/lib/supabase/config";

import { detailLife, profiles, seasonOf, tags } from "./cache";
import { interestSignal, withInterest } from "./interest";
import type { AiringResult, AnimeSource } from "./source";
import { catalogSource, readVersions } from "./sources/catalog";
import { liveSource } from "./sources/live";
import type {
  AiringEntry,
  AnimeDetail,
  AnimeSummary,
  FeaturedAnime,
  Paginated,
  SearchQuery,
  Season,
} from "./types";
import { SECTIONS, versionOf, type Section, type Versions } from "./versions";

/**
 * Public data API.
 *
 * The single place the rest of the app talks to for anime data. Two jobs:
 *
 *  1. Choose the source: the site's own catalog, and the providers directly only
 *     while that can't be read.
 *  2. Own caching policy. Everything fetched goes through a `use cache` function
 *     with an explicit lifetime and tag.
 *
 * Constraint to respect when extending: `use cache` bodies cannot read
 * `cookies()`, `headers()`, or `searchParams`. Read those in the calling
 * component and pass the values in as arguments — they become part of the
 * cache key automatically. An AbortSignal can't be an argument either, so a
 * caller that can leave goes through `withInterest`.
 *
 * The arguments called `version` are only there for the key. When the catalog
 * changes, its version does too, and the old entry is no longer looked at.
 */
const SOURCES = { catalog: catalogSource, live: liveSource } satisfies Record<string, AnimeSource>;
type SourceName = keyof typeof SOURCES;

/**
 * Asks the catalog, then the providers. The switch is outside the cached
 * functions on purpose. While the catalog is down, Next.js keeps serving what it
 * had from it until that expires, and a thinner answer never replaces it.
 */
async function ask<T>(load: (from: SourceName) => Promise<T>, signal?: AbortSignal): Promise<T> {
  if (supabaseConfig) {
    try {
      return await load("catalog");
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }
  return load("live");
}

type Life = "minutes" | "hours" | "days" | { stale: number; revalidate: number; expire: number };

/** A live answer is a stopgap, so it makes room for the catalog soon. */
function keep(from: SourceName, life: Life) {
  // It takes either kind, but its types only allow one at a time.
  (cacheLife as (life: Life) => void)(from === "live" ? "minutes" : life);
}

const HOUR = 3600;
const DAY = 24 * HOUR;

// Versions ------------------------------------------------------------------------

async function cachedVersions(anime?: number): Promise<Versions> {
  "use cache";
  cacheTag(tags.all, tags.versions);
  cacheLife(profiles.versions);
  return readVersions(anime);
}

/** When each part of the catalog last changed. Empty when nobody can say. */
export async function getVersions(anime?: number): Promise<Versions> {
  if (!supabaseConfig) return {};
  try {
    return await cachedVersions(anime);
  } catch {
    return {};
  }
}

const sectionVersion = async (section: Section) => versionOf(await getVersions(), SECTIONS[section]);

// One title -----------------------------------------------------------------------

async function cachedAnime(
  id: number,
  version: string,
  from: SourceName,
): Promise<AnimeDetail | null> {
  "use cache";
  cacheTag(tags.all, tags.detail(id));
  const anime = await SOURCES[from].getById(id);
  keep(from, detailLife(anime, unixNow()));
  return anime;
}

/** Null when the title doesn't exist, or is for adults only. */
export async function getAnimeById(id: number): Promise<AnimeDetail | null> {
  const version = versionOf(await getVersions(id), SECTIONS.title);
  return ask((from) => cachedAnime(id, version, from));
}

// Lists ---------------------------------------------------------------------------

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

async function cachedSearch(
  query: SearchQuery,
  version: string,
  from: SourceName,
): Promise<Paginated<AnimeSummary>> {
  "use cache";
  keep(from, profiles.search);
  cacheTag(tags.all, tags.search);
  return SOURCES[from].search(query, interestSignal(searchKey(query)));
}

/** Pass `signal` when the caller can leave before the answer comes. */
export async function searchAnime(
  query: SearchQuery,
  signal?: AbortSignal,
  version = "",
): Promise<Paginated<AnimeSummary>> {
  const normal = normalizeQuery(query);
  return withInterest(searchKey(normal), signal, () =>
    ask((from) => cachedSearch(normal, version, from), signal),
  );
}

/** A list on the home page. It follows the catalog as soon as that changes. */
export const getSection = async (
  section: Section,
  query: SearchQuery,
): Promise<Paginated<AnimeSummary>> =>
  searchAnime(query, undefined, await sectionVersion(section));

async function cachedFeatured(
  limit: number,
  version: string,
  from: SourceName,
): Promise<{ now: number; items: FeaturedAnime[] }> {
  "use cache";
  keep(from, profiles.featured);
  cacheTag(tags.all, tags.featured);
  return { now: unixNow(), items: await SOURCES[from].getFeatured(limit) };
}

/**
 * The titles that trend most, in order. The ranking is worked out by the sync job
 * from how fast each title gains followers. None is skipped for missing artwork: a
 * hero that says what is trending has to show exactly that.
 */
export async function getFeatured(limit = 10): Promise<{ now: number; items: FeaturedAnime[] }> {
  const version = await sectionVersion("trending");
  return ask((from) => cachedFeatured(limit, version, from));
}

async function cachedArtwork(
  genres: string[],
  from: SourceName,
): Promise<Record<string, string[][]>> {
  "use cache";
  keep(from, profiles.detail);
  cacheTag(tags.all, tags.search);
  return SOURCES[from].getGenreArtwork(genres);
}

/** A few well-known covers for each genre, for the Genres page. */
export const getGenreArtwork = (genres: string[]) =>
  ask((from) => cachedArtwork(genres, from));

const recommendationsKey = (ids: number[]) => `recommendations:${ids.join(",")}`;

async function cachedRecommendations(ids: number[], from: SourceName): Promise<AnimeSummary[]> {
  "use cache";
  keep(from, profiles.recommendations);
  cacheTag(tags.all, tags.recommendations);
  return SOURCES[from].getRecommendations(ids, interestSignal(recommendationsKey(ids)));
}

/** Suggestions from a few liked titles. The order of the ids doesn't matter. */
export async function getRecommendations(
  ids: number[],
  signal?: AbortSignal,
): Promise<AnimeSummary[]> {
  const sorted = [...new Set(ids)].sort((a, b) => a - b);
  return withInterest(recommendationsKey(sorted), signal, () =>
    ask((from) => cachedRecommendations(sorted, from), signal),
  );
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

// Broadcasts ----------------------------------------------------------------------

export interface AiringWindowResult {
  /** The instant the window was built from, in Unix seconds. */
  now: number;
  entries: AiringEntry[];
}

/**
 * Broadcasts around now, with the reference time the window was built from.
 *
 * `now` is returned so the first render measures countdowns against the same
 * instant the schedule was queried for. The browser takes over from there.
 */
async function cachedAiring(
  direction: "next" | "past",
  hours: number,
  limit: number,
  version: string,
  from: SourceName,
): Promise<AiringWindowResult> {
  "use cache";
  keep(from, profiles.airing);
  cacheTag(tags.all, tags.airing);

  const now = unixNow();
  const { entries } = await SOURCES[from].getAiring(
    direction === "next"
      ? { from: now, to: now + hours * HOUR, order: "soonest", limit }
      : { from: now - hours * HOUR, to: now + 1, order: "latest", limit },
  );
  return { now, entries };
}

async function airingAround(direction: "next" | "past", hours: number, limit: number) {
  const version = await sectionVersion("airing");
  return ask((from) => cachedAiring(direction, hours, limit, version, from));
}

export const getAiringSoon = (limit: number, hours = 48) => airingAround("next", hours, limit);

export const getLatestReleases = (limit: number, hours = 48) => airingAround("past", hours, limit);

/** Three busy days have about 250 broadcasts. */
const MAX_PER_WEEK = 1000;

export interface WeekSchedule {
  entries: AiringEntry[];
  /** False when the times aren't known, or there were more than we fetch. */
  complete: boolean;
}

async function cachedWeek(
  day: number,
  version: string,
  from: SourceName,
): Promise<AiringResult> {
  "use cache";
  keep(from, profiles.schedule);
  cacheTag(tags.all, tags.airing);
  return SOURCES[from].getAiring({
    // Both ends are left out, so the first second is asked for this way.
    from: (day - 1) * DAY - 1,
    to: (day + 8) * DAY,
    order: "soonest",
    limit: MAX_PER_WEEK,
  });
}

/**
 * Every broadcast from yesterday to a week ahead. Wider than a week because a
 * visitor's "today" can start up to 14 hours before or after ours.
 */
export async function getWeekSchedule(now: number): Promise<WeekSchedule> {
  const version = await sectionVersion("airing");
  return ask((from) => cachedWeek(Math.floor(now / DAY), version, from));
}

export { tags } from "./cache";
export { SourceError } from "./errors";
export * from "./types";
export * from "./versions";
