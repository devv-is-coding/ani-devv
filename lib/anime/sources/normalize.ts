import { MAX_EPISODES, type FuzzyDate, type MediaFormat, type Season } from "../types";

/** Turning what providers send into the site's own values. Pure functions. */

/** A count or number an anime can really have. One typo upstream must not matter. */
export const episodeNumber = (value: unknown): number | null =>
  typeof value === "number" && Number.isInteger(value) && value > 0 && value <= MAX_EPISODES
    ? value
    : null;

/** Descriptions can hold a little HTML. They are shown as plain text, so it goes. */
export function plainText(input: string | null | undefined): string | null {
  if (!input) return null;
  const text = input
    .replace(/\r\n?/g, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&mdash;/g, "—")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text || null;
}

export { artwork } from "../artwork";

/** "2026-12-19", "2026-12" or "2026". Null for anything else. */
export function parseDate(value: string | null | undefined): FuzzyDate | null {
  const match = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?(?:T|$)/.exec(value ?? "");
  if (!match) return null;
  const [year, month, day] = match.slice(1).map((part) => (part ? Number(part) : null));
  return year ? { year, month, day } : null;
}

/** January starts winter, as in the season names the data itself uses. */
export function seasonOfMonth(month: number): Season {
  return (["winter", "spring", "summer", "fall"] as const)[Math.floor((month - 1) / 3)];
}

/** A TV show this short is its own format here. Minutes. */
const SHORT_EPISODE = 15;

export function toFormat(type: string | null | undefined, minutes: number | null): MediaFormat {
  const known: Record<string, MediaFormat> = {
    tv: "tv",
    movie: "movie",
    ova: "ova",
    ona: "ona",
    special: "special",
    "tv special": "special",
    music: "music",
  };
  const format = known[type?.toLowerCase() ?? ""] ?? "unknown";
  return format === "tv" && minutes !== null && minutes <= SHORT_EPISODE ? "tv_short" : format;
}

/**
 * What titles are compared by: lower case, with every run of punctuation as one
 * space, so "Steins;Gate" is found by "steins gate". Letters of any script stay.
 */
export const searchable = (text: string): string =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Every title, between bars, so a search can tell a whole title from a part. */
export function searchText(titles: Array<string | null | undefined>): string {
  const unique = new Set(titles.flatMap((title) => (title ? [searchable(title)] : [])));
  unique.delete("");
  let text = "|";
  for (const title of unique) {
    if (text.length + title.length > 1500) break;
    text += `${title}|`;
  }
  return text;
}
