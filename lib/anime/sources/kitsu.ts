import { toGenres } from "../genres";
import { idsFrom } from "../ids";
import type { FuzzyDate, MediaStatus } from "../types";
import { armLookup } from "./arm";
import { createProvider, type GetOptions } from "./http";
import { artwork, episodeNumber, parseDate, plainText, seasonOfMonth, toFormat } from "./normalize";
import type { AnimeRecord, CatalogLink } from "./record";

/**
 * Kitsu, https://kitsu.app. Its API is public and needs no key. It isn't ours to
 * host, so everything here must work without it too.
 *
 * Verified quirks: a page holds at most 20; `updatedAt` changes on every title
 * each day, so it can't tell what changed; `/trending/anime` lists all-time
 * favorites, not what people watch now.
 */
export const KITSU_PAGE = 20;
const BASE = (process.env.KITSU_BASE_URL || "https://kitsu.app/api/edge").replace(/\/$/, "");

export const kitsu = createProvider({
  name: "kitsu",
  // Kitsu publishes no limit. This is what one careful client needs.
  rule: { limit: 90, burst: 10, windowMs: 60_000 },
  timeoutMs: 15_000,
  headers: { Accept: "application/vnd.api+json" },
});

interface Resource<A> {
  id: string;
  type: string;
  attributes: A;
  relationships?: Record<string, { data?: { id: string; type: string } | Array<{ id: string; type: string }> | null }>;
}
interface AnimeAttributes {
  slug?: string;
  createdAt?: string;
  synopsis?: string | null;
  titles?: Record<string, string | null>;
  canonicalTitle?: string | null;
  abbreviatedTitles?: Array<string | null> | null;
  averageRating?: string | null;
  userCount?: number | null;
  favoritesCount?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  ageRating?: string | null;
  subtype?: string | null;
  status?: string | null;
  posterImage?: Record<string, unknown> | null;
  coverImage?: Record<string, unknown> | null;
  episodeCount?: number | null;
  episodeLength?: number | null;
  youtubeVideoId?: string | null;
  nsfw?: boolean | null;
}
export type KitsuAnime = Resource<AnimeAttributes>;
export interface KitsuList {
  data: KitsuAnime[];
  included?: Array<Resource<Record<string, unknown>>>;
  meta?: { count?: number };
  links?: { next?: string };
}

const STATUS: Record<string, MediaStatus> = {
  current: "airing",
  finished: "finished",
  tba: "upcoming",
  unreleased: "upcoming",
  upcoming: "upcoming",
};

/** Services that closed. Their old addresses lead nowhere. */
const CLOSED = new Set(["funimation", "animelab", "daisuki", "viewster", "viz", "contv"]);

/**
 * A date that isn't known yet is written as the last day it could be: the last of
 * the month, or of the year. Shown as it is, it would be an invented date.
 */
export function announcedDate(value: string | null | undefined, released: boolean): FuzzyDate | null {
  const date = parseDate(value);
  if (!date?.year || !date.month || !date.day || released) return date;
  const { year, month, day } = date;
  if (day !== new Date(Date.UTC(year, month, 0)).getUTCDate()) return date;
  return { year, month: month === 12 ? null : month, day: null };
}

const DELETED_NAME = /^\W*(?:to be )?(?:delet(?:ed?|ion)\p{L}{0,3}|duplicate|dup|removed)\W*\d*\W*$/iu;
const DELETED_NOTE =
  /\b(?:dup(?:licate)?\b.{0,3}(?:of|entry|page|to be)|deleted (?:duplicate|entry|page)|be deleted|the real (?:one|entry|version|listing))\b/i;

/**
 * Kitsu's moderators don't remove a page that was a mistake. They rename it to
 * "Delete" or "deleted" and say in the description why. A name alone isn't enough:
 * there must also be such a note, or no date, status or other name at all.
 */
export function isDeletedPage(a: AnimeAttributes): boolean {
  const names = [a.canonicalTitle, ...Object.values(a.titles ?? {})].flatMap((name) => text(name) ?? []);
  if (names.length === 0 || !names.every((name) => DELETED_NAME.test(name))) return false;
  return DELETED_NOTE.test(a.synopsis ?? "") || (!a.startDate && (a.status === "tba" || !a.status));
}

const linked = (resource: KitsuAnime, name: string) => {
  const data = resource.relationships?.[name]?.data;
  return Array.isArray(data) ? data : data ? [data] : [];
};

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const image = (images: Record<string, unknown> | null | undefined, size: string) =>
  artwork(text(images?.[size]));

/** The provider ids in `included`, for lists that were asked for with `mappings`. */
function idsOf(anime: KitsuAnime, included: Map<string, Resource<Record<string, unknown>>>) {
  const ids = { kitsu: Number(anime.id) } as AnimeRecord["ids"];
  const sites = { "anilist/anime": "anilist", "myanimelist/anime": "mal", anidb: "anidb" } as const;
  for (const { id } of linked(anime, "mappings")) {
    const mapping = included.get(`mappings:${id}`)?.attributes;
    const site = sites[mapping?.externalSite as keyof typeof sites];
    const external = Number(mapping?.externalId);
    if (site && Number.isInteger(external) && external > 0) ids[site] ??= external;
  }
  return ids;
}

export function mapKitsu(list: KitsuList, at: string): AnimeRecord[] {
  const included = new Map((list.included ?? []).map((item) => [`${item.type}:${item.id}`, item]));
  return list.data.map((anime): AnimeRecord => {
    const a = anime.attributes;
    const titles = a.titles ?? {};
    const minutes = a.episodeLength || null;
    const categories = linked(anime, "categories").map(({ id }) =>
      text(included.get(`categories:${id}`)?.attributes.title),
    );
    const genres = toGenres(categories);
    const streaming = linked(anime, "streamingLinks").flatMap(({ id }): CatalogLink[] => {
      const link = included.get(`streamingLinks:${id}`);
      const streamer = link?.relationships?.streamer?.data;
      const site = streamer && !Array.isArray(streamer)
        ? text(included.get(`streamers:${streamer.id}`)?.attributes.siteName)
        : null;
      const url = text(link?.attributes.url)?.replace(/^http:/, "https:");
      return site && url?.startsWith("https://") && !CLOSED.has(site.toLowerCase())
        ? [{ site, url }]
        : [];
    });
    const status = STATUS[a.status ?? ""] ?? null;
    const start = announcedDate(a.startDate, status !== "upcoming");
    const romaji = text(titles.en_jp) ?? text(titles.en_cn) ?? text(titles.en_kr) ?? text(a.canonicalTitle);
    const score = Number(a.averageRating);

    return {
      provider: "kitsu",
      ids: idsOf(anime, included),
      at,
      deleted: isDeletedPage(a),
      adult: a.nsfw === true || a.ageRating === "R18" || categories.includes("Hentai"),
      fields: {
        romaji,
        english: text(titles.en) ?? text(titles.en_us),
        native: text(titles.ja_jp) ?? text(titles.zh_cn) ?? text(titles.ko_kr),
        synonyms: (a.abbreviatedTitles ?? []).flatMap((title) => text(title) ?? []),
        // Not the largest: on Cloudflare artwork is passed on at its own size.
        // A picture that was just uploaded has no other sizes yet.
        cover: image(a.posterImage, "medium") ?? image(a.posterImage, "original"),
        coverLarge: image(a.posterImage, "large") ?? image(a.posterImage, "original"),
        banner: image(a.coverImage, "small") ?? image(a.coverImage, "original"),
        description: plainText(a.synopsis),
        // One or two categories say too little to replace a fuller list.
        genres: genres.length >= 2 ? genres : null,
        ...(start?.month ? { season: seasonOfMonth(start.month), seasonYear: start.year } : {}),
        format: toFormat(a.subtype, minutes),
        status,
        episodes: episodeNumber(a.episodeCount),
        duration: episodeNumber(minutes),
        startDate: start,
        endDate: parseDate(a.endDate),
        score: score > 0 && score <= 100 ? Math.round(score) : null,
        popularity: a.userCount ?? null,
        favourites: a.favoritesCount ?? null,
        trailer: /^[\w-]{11}$/.test(a.youtubeVideoId ?? "") ? a.youtubeVideoId : null,
        streaming,
        addedAt: a.createdAt ?? null,
      },
    };
  });
}

/** Everything `mapKitsu` can read. `mappings` only where the ids aren't known yet. */
const INCLUDE = "categories,streamingLinks.streamer";
const FIELDS = "fields[categories]=title&fields[streamers]=siteName&fields[mappings]=externalSite,externalId";

/** `query` holds JSON:API filters, such as "filter[status]=current". */
export async function kitsuAnime(
  query: string,
  {
    page = 1,
    offset = (page - 1) * KITSU_PAGE,
    count = KITSU_PAGE,
    mappings = false,
    ...options
  }: GetOptions & { page?: number; offset?: number; count?: number; mappings?: boolean } = {},
): Promise<{ records: AnimeRecord[]; hasNext: boolean }> {
  const at = new Date().toISOString();
  const list = await kitsu.json<KitsuList>(
    `${BASE}/anime?${query}&include=${INCLUDE}${mappings ? ",mappings" : ""}&${FIELDS}` +
      `&page[limit]=${count}&page[offset]=${offset}`,
    options,
  );
  return { records: mapKitsu(list, at), hasNext: Boolean(list.links?.next) };
}

const RELATION: Record<string, string> = {
  prequel: "Prequel",
  sequel: "Sequel",
  parent_story: "Main story",
  full_story: "Main story",
  side_story: "Side story",
  spinoff: "Spin-off",
  alternative_setting: "Alternative version",
  alternative_version: "Alternative version",
  summary: "Recap",
};

/** Related titles of up to 20 anime, as Kitsu ids. */
export async function kitsuRelations(
  kitsuIds: number[],
  options: GetOptions = {},
): Promise<Map<number, Array<{ kitsu: number; relation: string }>>> {
  const list = await kitsu.json<KitsuList>(
    `${BASE}/anime?filter[id]=${kitsuIds.join(",")}&page[limit]=${KITSU_PAGE}` +
      "&include=mediaRelationships.destination&fields[anime]=slug,mediaRelationships" +
      "&fields[mediaRelationships]=role,destination&fields[manga]=slug",
    options,
  );
  const included = new Map((list.included ?? []).map((item) => [`${item.type}:${item.id}`, item]));
  return new Map(
    list.data.map((anime) => [
      Number(anime.id),
      linked(anime, "mediaRelationships").flatMap(({ id }) => {
        const item = included.get(`mediaRelationships:${id}`);
        const relation = RELATION[String(item?.attributes.role)];
        const to = item?.relationships?.destination?.data;
        return relation && to && !Array.isArray(to) && to.type === "anime"
          ? [{ kitsu: Number(to.id), relation }]
          : [];
      }),
    ]),
  );
}

export interface EpisodeRecord {
  number: number;
  title: string | null;
  /** "2026-12-19" */
  aired: string | null;
}

interface EpisodeAttributes {
  number?: number | null;
  relativeNumber?: number | null;
  canonicalTitle?: string | null;
  airdate?: string | null;
}

/** Kitsu writes "Episode 4" when it has no title, which says nothing new. */
const realTitle = (title: string | null | undefined) =>
  title && !/^episode \d+$/i.test(title.trim()) ? title.trim() : null;

export async function kitsuEpisodes(kitsuId: number, maxPages: number): Promise<EpisodeRecord[]> {
  const episodes: EpisodeRecord[] = [];
  for (let page = 0; page < maxPages; page++) {
    const list = await kitsu.json<{ data: Array<Resource<EpisodeAttributes>>; links?: { next?: string } }>(
      `${BASE}/anime/${kitsuId}/episodes?sort=number&fields[episodes]=number,canonicalTitle,airdate` +
        `&page[limit]=${KITSU_PAGE}&page[offset]=${page * KITSU_PAGE}`,
    );
    for (const { attributes } of list.data) {
      const number = episodeNumber(attributes.number);
      if (number === null) continue;
      episodes.push({
        number,
        title: realTitle(attributes.canonicalTitle),
        aired: /^\d{4}-\d{2}-\d{2}$/.test(attributes.airdate ?? "") ? attributes.airdate! : null,
      });
    }
    if (!list.links?.next) break;
  }
  return episodes;
}

/** Kitsu's ids for titles known by another site's id. */
export async function kitsuIdsFor(
  site: "anilist/anime" | "myanimelist/anime",
  ids: number[],
  signal?: AbortSignal,
): Promise<Map<number, number>> {
  const found = new Map<number, number>();
  for (let i = 0; i < ids.length; i += KITSU_PAGE) {
    const batch = ids.slice(i, i + KITSU_PAGE);
    const list = await kitsu.json<{ data: Array<Resource<{ externalId: string }>> }>(
      `${BASE}/mappings?filter[externalSite]=${site}&filter[externalId]=${batch.join(",")}` +
        `&include=item&page[limit]=${KITSU_PAGE}`,
      { signal },
    );
    for (const mapping of list.data) {
      const item = mapping.relationships?.item?.data;
      if (item && !Array.isArray(item) && item.type === "anime") {
        found.set(Number(mapping.attributes.externalId), Number(item.id));
      }
    }
  }
  return found;
}

/** Kitsu's ids for the site's own ids: from Kitsu's links first, then from ARM. */
export async function kitsuIdsOf(ids: number[], signal?: AbortSignal): Promise<Map<number, number>> {
  const found = new Map<number, number>();
  for (const id of ids) {
    const own = idsFrom(id).kitsu;
    if (own) found.set(id, own);
  }
  for (const site of ["anilist", "mal"] as const) {
    // That site's number, and the id it stands for here.
    const wanted = new Map(
      ids.flatMap((id) => {
        const number = idsFrom(id)[site];
        return number ? [[number, id] as const] : [];
      }),
    );
    if (wanted.size === 0) continue;
    const name = site === "mal" ? "myanimelist/anime" : "anilist/anime";
    for (const [number, kitsuId] of await kitsuIdsFor(name, [...wanted.keys()], signal)) {
      found.set(wanted.get(number)!, kitsuId);
    }
    const rest = [...wanted].filter(([, id]) => !found.has(id));
    const answers = await armLookup(site, rest.map(([number]) => number), { signal });
    rest.forEach(([, id], i) => {
      const kitsuId = answers[i]?.kitsu;
      if (kitsuId) found.set(id, kitsuId);
    });
  }
  return found;
}
