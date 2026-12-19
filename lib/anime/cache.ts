import type { Season } from "./types";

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
 * - `detail`   synopsis/studio/links are effectively static once published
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
