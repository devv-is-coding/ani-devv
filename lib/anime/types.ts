/**
 * Domain model.
 *
 * Deliberately independent of any upstream provider's wire format. Adapters in
 * `lib/anime/sources/*` translate into these types, which means adding or
 * swapping a provider never reaches the UI layer.
 */

/** Higher than the longest anime there is. Anything past it is a mistake. */
export const MAX_EPISODES = 5000;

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
  /** The same title's covers from other providers, best first. For when these two fail. */
  others?: string[] | null;
  /** Read from the cover by the sync job; drives per-card accent theming. */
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
 * A legal place to watch this title, as the catalog's providers list it.
 * Shown as a link. Nothing here is embedded.
 */
export interface StreamingLink {
  id: number;
  site: string;
  url: string;
  /** Provider note, e.g. the channel or region ("Muse Asia"). */
  note: string | null;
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
  /**
   * The last episode that was really broadcast, when that was within the last
   * week or so. Missing when nobody knows.
   */
  airedEpisodes?: number | null;
}

export interface EpisodeName {
  number: number;
  title: string;
}

export interface RelatedAnime {
  relation: string;
  anime: AnimeSummary;
}

/** A summary with the extra artwork and text the home page hero needs. */
export interface FeaturedAnime extends AnimeSummary {
  bannerImage: string | null;
  description: string | null;
}

/** One scheduled broadcast. */
export interface AiringEntry {
  anime: AnimeSummary;
  episode: number;
  /** Unix seconds. */
  airingAt: number;
  /** The earlier time it was announced for, when it was moved. Unix seconds. */
  delayedFrom?: number | null;
  /** How long it lasts. */
  minutes?: number | null;
}

/** Everything on a detail page. Extends the summary so grids can reuse cards. */
export interface AnimeDetail extends FeaturedAnime {
  idMal: number | null;
  synonyms: string[];
  duration: number | null;
  popularity: number | null;
  favourites: number | null;
  startDate: FuzzyDate | null;
  endDate: FuzzyDate | null;
  studios: Studio[];
  streamingLinks: StreamingLink[];
  trailer: Trailer | null;
  relations: RelatedAnime[];
  recommendations: AnimeSummary[];
  /** The episodes whose names are known. */
  episodeList: EpisodeName[];
}

export interface PageInfo {
  currentPage: number;
  hasNextPage: boolean;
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
  /** Most recently added to the catalogue. */
  | "recent"
  | "title";

/** Titles by id, for refreshing saved records. */
export const MAX_IDS_PER_REQUEST = 50;

export interface SearchQuery {
  ids?: number[];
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
