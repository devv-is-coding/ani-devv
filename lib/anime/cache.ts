import { seasonOfMonth } from "./sources/normalize";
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
  versions: "anime:versions",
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
 * - `schedule` a week's line-up moves rarely
 * - `search`   long tail, and the query is part of the cache key
 * - `versions` decides how soon visitors see a change, so it is read every
 *              minute. The old one is kept for long: without it an outage of the
 *              database would also hide everything that is still cached
 */
export const profiles = {
  detail: "days",
  season: "days",
  featured: "hours",
  airing: "minutes",
  schedule: "hours",
  recommendations: "days",
  search: "hours",
  versions: { stale: 60, revalidate: 60, expire: 7 * 86_400 },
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
    const untilAired = next.airingAt - now + 60;
    const revalidate = Math.min(Math.max(untilAired, 5 * 60), DAY);
    return life(revalidate, revalidate + DAY);
  }
  if (anime.status === "finished" || anime.status === "cancelled") return life(DAY, 7 * DAY);
  // Airing, paused or announced without a date: one can appear at any time.
  return life(6 * HOUR, 2 * DAY);
}

/** The anime season containing a given date. Winter starts in January. */
export const seasonOf = (date: Date): { season: Season; year: number } => ({
  season: seasonOfMonth(date.getUTCMonth() + 1),
  year: date.getUTCFullYear(),
});
