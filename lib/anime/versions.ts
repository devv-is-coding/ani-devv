/**
 * What each part of the site depends on, as names of sync tasks (lib/catalog/).
 * The server and the browser both use this, so they agree on what changed.
 *
 * Every list also follows `CARDS`: a deleted title was taken out, a missing cover was
 * found, or one that can't be shown was taken off.
 *
 * `aired` moves by itself when an episode comes out, and `title` when the title
 * in question changes.
 */
const CARDS = ["removed", "artwork", "colors"] as const;

export const SECTIONS = {
  airing: ["airing", "status", "aired", ...CARDS],
  trending: ["trending", ...CARDS],
  season: ["season", "status", ...CARDS],
  upcoming: ["upcoming", "discovery", ...CARDS],
  popular: ["popular", ...CARDS],
  recent: ["discovery", ...CARDS],
  title: ["title", "aired"],
} as const satisfies Record<string, readonly string[]>;

export type Section = keyof typeof SECTIONS;

/** When each part of the catalog last changed, in Unix seconds. */
export type Versions = Record<string, number | null>;

/** One short value that is different as soon as any of the parts is. */
export const versionOf = (versions: Versions, parts: readonly string[]): string =>
  parts.map((part) => versions[part] ?? 0).join(".");
