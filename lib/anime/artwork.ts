import type { CoverImage } from "./types";

/**
 * Where artwork may come from. The address goes to the image optimizer, so this is
 * the list that next.config.ts uses as well.
 *
 * Besides Kitsu, MyAnimeList and TVmaze these are the hosts that the offline
 * database points to for titles the others have no picture of. Two it also names
 * are left out: AniList, which this site asks nothing of, and Anime-Planet, which
 * refuses requests that don't come from a browser.
 */
export const ARTWORK_HOSTS: ReadonlyArray<[host: string, folder: string]> = [
  ["media.kitsu.app", "/anime/"],
  ["cdn.myanimelist.net", "/images/anime/"],
  ["static.tvmaze.com", "/uploads/images/"],
  ["cdn.anisearch.com", "/images/anime/cover/"],
  ["cdn.anidb.net", "/images/main/"],
  ["simkl.in", "/posters/"],
  ["u.livechart.me", "/anime/"],
  ["cdn.animenewsnetwork.com", "/thumbnails/"],
];

/**
 * Kitsu's storage. For a picture uploaded lately Kitsu only gives an address in
 * there, which stops working after 15 minutes. The same file is at the same path
 * on its public image host, where it stays.
 */
const KITSU_STORAGE = /^https:\/\/kitsu-production-media\.[\w.-]+\.backblazeb2\.com(\/anime\/[^?#]+)/;

/** What the site can show of an address. Null when it isn't a picture from a known host. */
export function artwork(url: string | null | undefined): string | null {
  if (!url) return null;
  const stored = KITSU_STORAGE.exec(url)?.[1];
  if (stored) return `https://media.kitsu.app${stored}`;
  return ARTWORK_HOSTS.some(([host, folder]) => url.startsWith(`https://${host}${folder}`)) ? url : null;
}

/** Every usable address once, in the order to try them. */
export const artworkSources = (urls: ReadonlyArray<string | null | undefined>): string[] => [
  ...new Set(urls.flatMap((url) => artwork(url) ?? [])),
];

/** A title's covers from every provider that has one, best first. */
export const coversOf = ({ extraLarge, large, others }: CoverImage): string[] =>
  artworkSources([extraLarge, large, ...(others ?? [])]);

/** How many a saved record keeps besides its cover: the database limits its size. */
export const FALLBACK_COVERS = 3;

/** The same for the small record of a title that lists and libraries use. */
export const refCovers = ({
  cover,
  fallbackCovers = [],
}: {
  cover: string | null;
  fallbackCovers?: string[];
}): string[] => artworkSources([cover, ...fallbackCovers]);
