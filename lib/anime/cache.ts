import type { AnimeSummary, Season } from "./types";

/**
 * Cache tag vocabulary.
 *
 * Tags are namespaced so a targeted revalidation (one title) never invalidates
 * a broad rail (all of trending). Build tags through these helpers rather than
 * writing string literals at call sites.
 */
export const tags = {
  /** Everything this source produces — the blunt instrument. */
  all: "anime",
  detail: (id: number) => `anime:detail:${id}`,
  featured: "anime:featured",
  recommendations: "anime:recommendations",
  airing: "anime:airing",
  search: "anime:search",
} as const;

/**
 * How long each class of data stays fresh, chosen by how fast it actually
 * changes upstream:
 *
 * - `detail`   shared by everything about well-known titles. A single title
 *              uses `detailLife`, because airing shows change every week
 * - `season`   which season it is changes four times a year
 * - `featured` re-ranks over hours, not minutes
 * - `airing`   a countdown is wrong the moment it is stale
 * - `schedule` a week's line-up moves rarely, and costs several requests
 * - `search`   long tail, and the query is part of the cache key
 */
export const profiles = {
  detail: "days",
  season: "days",
  featured: "hours",
  airing: "minutes",
  schedule: "hours",
  recommendations: "days",
  search: "hours",
} as const;

const HOUR = 3600;
const DAY = 24 * HOUR;

/**
 * How long one title stays fresh, in seconds. A finished show hardly changes. An
 * airing one is out of date as soon as its next episode airs, so it is fetched
 * again shortly after that. `now` is when the title was fetched.
 */
export function detailLife(
  anime: Pick<AnimeSummary, "status" | "nextAiringEpisode"> | null,
  now: number,
): { stale: number; revalidate: number; expire: number } {
  const life = (revalidate: number, expire: number) => ({ stale: 300, revalidate, expire });
  // A missing title can be added any day.
  if (!anime) return life(HOUR, DAY);
  const next = anime.nextAiringEpisode;
  if (next) {
    // AniList needs a few minutes to move on to the following episode.
    const untilAired = next.airingAt - now + 10 * 60;
    const revalidate = Math.min(Math.max(untilAired, 10 * 60), DAY);
    return life(revalidate, revalidate + DAY);
  }
  if (anime.status === "finished" || anime.status === "cancelled") return life(DAY, 7 * DAY);
  // Airing, paused or announced without a date: one can appear at any time.
  return life(6 * HOUR, 2 * DAY);
}

/** The anime season containing a given date. */
export function seasonOf(date: Date): { season: Season; year: number } {
  const month = date.getUTCMonth(); // 0-indexed
  const year = date.getUTCFullYear();

  if (month <= 1) return { season: "winter", year }; // Jan–Feb
  if (month <= 4) return { season: "spring", year }; // Mar–May
  if (month <= 7) return { season: "summer", year }; // Jun–Aug
  if (month <= 10) return { season: "fall", year }; // Sep–Nov
  // December belongs to the winter season of the following year.
  return { season: "winter", year: year + 1 };
}
