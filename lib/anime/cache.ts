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
  trending: "anime:trending",
  seasonal: (season: Season, year: number) => `anime:seasonal:${season}:${year}`,
  airing: "anime:airing",
  search: "anime:search",
} as const;

/**
 * How long each class of data stays fresh, chosen by how fast it actually
 * changes upstream:
 *
 * - `detail`   synopsis/studio/links are effectively static once published
 * - `seasonal` a season's line-up is settled; new entries appear rarely
 * - `trending` re-ranks over hours, not minutes
 * - `airing`   a countdown is wrong the moment it is stale
 * - `search`   long tail, and the query is part of the cache key
 */
export const profiles = {
  detail: "days",
  seasonal: "days",
  trending: "hours",
  airing: "minutes",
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
