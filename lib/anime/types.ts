/**
 * Domain model.
 *
 * Deliberately independent of any upstream provider's wire format. Adapters in
 * `lib/anime/sources/*` translate into these types, which means adding or
 * swapping a provider never reaches the UI layer.
 */

export type MediaStatus =
  | "airing"
  | "finished"
  | "upcoming"
  | "cancelled"
  | "hiatus";

export type MediaFormat =
  | "tv"
  | "tv_short"
  | "movie"
  | "special"
  | "ova"
  | "ona"
  | "music"
  | "unknown";

export type Season = "winter" | "spring" | "summer" | "fall";

export interface Title {
  /** Romanised title. Always present — our display fallback of last resort. */
  romaji: string;
  english: string | null;
  native: string | null;
}

export interface CoverImage {
  large: string | null;
  extraLarge: string | null;
  /** Dominant colour extracted by the provider; drives per-card accent theming. */
  color: string | null;
}

export interface AiringEpisode {
  episode: number;
  /** Unix seconds. */
  airingAt: number;
}

export interface Studio {
  id: number;
  name: string;
}

/**
 * A legal place to watch this title. Sourced from provider metadata — we link
 * out to the licensor and never proxy or embed playback.
 */
export interface StreamingLink {
  id: number;
  site: string;
  url: string;
  /** Brand colour, used to tint the outbound chip. */
  color: string | null;
  iconUrl: string | null;
}

export interface FuzzyDate {
  year: number | null;
  month: number | null;
  day: number | null;
}

export interface Trailer {
  id: string;
  site: string;
  thumbnail: string | null;
  url: string;
}

/** Shape used by grids and carousels — cheap to fetch, cheap to render. */
export interface AnimeSummary {
  id: number;
  title: Title;
  coverImage: CoverImage;
  format: MediaFormat;
  status: MediaStatus;
  season: Season | null;
  seasonYear: number | null;
  episodes: number | null;
  /** 0–100. */
  averageScore: number | null;
  genres: string[];
  isAdult: boolean;
  nextAiringEpisode: AiringEpisode | null;
}

/** Everything on a detail page. Extends the summary so grids can reuse cards. */
export interface AnimeDetail extends AnimeSummary {
  idMal: number | null;
  bannerImage: string | null;
  /** Plain text; provider markup already stripped. */
  description: string | null;
  duration: number | null;
  popularity: number | null;
  favourites: number | null;
  startDate: FuzzyDate | null;
  studios: Studio[];
  streamingLinks: StreamingLink[];
  trailer: Trailer | null;
}

export interface PageInfo {
  currentPage: number;
  lastPage: number;
  hasNextPage: boolean;
  total: number;
}

export interface Paginated<T> {
  items: T[];
  pageInfo: PageInfo;
}

export type SortOrder =
  | "trending"
  | "popularity"
  | "score"
  | "newest"
  | "title";

export interface SearchQuery {
  term?: string;
  genres?: string[];
  season?: Season;
  seasonYear?: number;
  format?: MediaFormat;
  status?: MediaStatus;
  sort?: SortOrder;
  page?: number;
  perPage?: number;
}
