import { SourceError } from "../../errors";
import type {
  AnimeDetail,
  AnimeSummary,
  MediaFormat,
  MediaStatus,
  PageInfo,
  Season,
  SortOrder,
  StreamingLink,
  Studio,
  Trailer,
} from "../../types";
import type { RawMedia, RawPageInfo } from "./schema";

/**
 * Translation layer: AniList wire format -> domain model.
 *
 * Unknown enum members degrade to a safe default rather than throwing, so a
 * provider adding a new value never takes a page down.
 */

const STATUS: Record<string, MediaStatus> = {
  RELEASING: "airing",
  FINISHED: "finished",
  NOT_YET_RELEASED: "upcoming",
  CANCELLED: "cancelled",
  HIATUS: "hiatus",
};

const FORMAT: Record<string, MediaFormat> = {
  TV: "tv",
  TV_SHORT: "tv_short",
  MOVIE: "movie",
  SPECIAL: "special",
  OVA: "ova",
  ONA: "ona",
  MUSIC: "music",
};

const SEASON: Record<string, Season> = {
  WINTER: "winter",
  SPRING: "spring",
  SUMMER: "summer",
  FALL: "fall",
};

export const toApiSeason = (season: Season): string => season.toUpperCase();

export function toApiFormat(format: MediaFormat): string | undefined {
  const entry = Object.entries(FORMAT).find(([, v]) => v === format);
  return entry?.[0];
}

export function toApiStatus(status: MediaStatus): string | undefined {
  const entry = Object.entries(STATUS).find(([, v]) => v === status);
  return entry?.[0];
}

const SORT: Record<SortOrder, string[]> = {
  trending: ["TRENDING_DESC", "POPULARITY_DESC"],
  popularity: ["POPULARITY_DESC"],
  score: ["SCORE_DESC"],
  newest: ["START_DATE_DESC"],
  title: ["TITLE_ROMAJI"],
};

/**
 * AniList's relevance ranking, used when the user typed a term.
 *
 * Note: `sort` must never be sent as null. AniList treats an explicit null as a
 * filter that matches nothing and returns an empty page, rather than falling
 * back to a default ordering — so every search sends a concrete sort.
 */
export const SEARCH_RELEVANCE = ["SEARCH_MATCH"];

export const toApiSort = (sort: SortOrder = "trending"): string[] =>
  SORT[sort] ?? SORT.trending;

/**
 * AniList descriptions contain a limited subset of HTML (`<br>`, `<i>`, `<b>`)
 * even with `asHtml: false`. We strip tags rather than render them — this text
 * goes into JSX as a plain string, so nothing here is interpreted as markup.
 */
function stripMarkup(input: string | null | undefined): string | null {
  if (!input) return null;
  const text = input
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&mdash;/g, "—")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text.length > 0 ? text : null;
}

function mapStudios(raw: RawMedia): Studio[] {
  return (raw.studios?.nodes ?? [])
    .filter((node): node is { id: number; name: string } =>
      Boolean(node?.id && node?.name),
    )
    .map((node) => ({ id: node.id, name: node.name }));
}

function mapStreamingLinks(raw: RawMedia): StreamingLink[] {
  return (raw.externalLinks ?? [])
    .filter(
      (link): link is { id: number; url: string; site: string } & typeof link =>
        Boolean(link?.url && link?.site && link?.id) &&
        link?.type === "STREAMING",
    )
    .map((link) => ({
      id: link.id as number,
      site: link.site as string,
      url: link.url as string,
      color: link.color ?? null,
      iconUrl: link.icon ?? null,
    }));
}

function mapTrailer(raw: RawMedia): Trailer | null {
  const trailer = raw.trailer;
  if (!trailer?.id || !trailer.site) return null;

  // Only build URLs for hosts we recognise; an unknown site yields no link
  // rather than a guessed one.
  const url =
    trailer.site === "youtube"
      ? `https://www.youtube.com/watch?v=${trailer.id}`
      : trailer.site === "dailymotion"
        ? `https://www.dailymotion.com/video/${trailer.id}`
        : null;
  if (!url) return null;

  return {
    id: trailer.id,
    site: trailer.site,
    thumbnail: trailer.thumbnail ?? null,
    url,
  };
}

export function mapSummary(raw: RawMedia | null | undefined): AnimeSummary | null {
  // `id` and a romaji title are the minimum needed to render and link a card.
  if (!raw?.id || !raw.title?.romaji) return null;

  const next = raw.nextAiringEpisode;

  return {
    id: raw.id,
    title: {
      romaji: raw.title.romaji,
      english: raw.title.english ?? null,
      native: raw.title.native ?? null,
    },
    coverImage: {
      large: raw.coverImage?.large ?? null,
      extraLarge: raw.coverImage?.extraLarge ?? raw.coverImage?.large ?? null,
      color: raw.coverImage?.color ?? null,
    },
    format: FORMAT[raw.format ?? ""] ?? "unknown",
    status: STATUS[raw.status ?? ""] ?? "finished",
    season: SEASON[raw.season ?? ""] ?? null,
    seasonYear: raw.seasonYear ?? null,
    episodes: raw.episodes ?? null,
    averageScore: raw.averageScore ?? null,
    genres: (raw.genres ?? []).filter((g): g is string => Boolean(g)),
    isAdult: raw.isAdult ?? false,
    nextAiringEpisode:
      next?.episode && next.airingAt
        ? { episode: next.episode, airingAt: next.airingAt }
        : null,
  };
}

export function mapDetail(raw: RawMedia | null | undefined): AnimeDetail {
  const summary = mapSummary(raw);
  if (!summary || !raw) {
    throw new SourceError("not_found", "Anime not found");
  }

  return {
    ...summary,
    idMal: raw.idMal ?? null,
    bannerImage: raw.bannerImage ?? null,
    description: stripMarkup(raw.description),
    duration: raw.duration ?? null,
    popularity: raw.popularity ?? null,
    favourites: raw.favourites ?? null,
    startDate: raw.startDate
      ? {
          year: raw.startDate.year ?? null,
          month: raw.startDate.month ?? null,
          day: raw.startDate.day ?? null,
        }
      : null,
    studios: mapStudios(raw),
    streamingLinks: mapStreamingLinks(raw),
    trailer: mapTrailer(raw),
  };
}

/** Drop entries that failed to map rather than surfacing holes in a grid. */
export function mapSummaries(
  raw: Array<RawMedia | null> | null | undefined,
): AnimeSummary[] {
  return (raw ?? [])
    .map(mapSummary)
    .filter((item): item is AnimeSummary => item !== null);
}

export function mapPageInfo(raw: RawPageInfo | null | undefined): PageInfo {
  return {
    currentPage: raw?.currentPage ?? 1,
    lastPage: raw?.lastPage ?? 1,
    hasNextPage: raw?.hasNextPage ?? false,
    total: raw?.total ?? 0,
  };
}
