/**
 * Wire types for the AniList responses we request.
 *
 * These mirror the API, not our domain. Everything is optional/nullable because
 * a third-party response is untrusted input — the mappers are responsible for
 * narrowing it into the domain model.
 */

export interface RawTitle {
  romaji?: string | null;
  english?: string | null;
  native?: string | null;
}

export interface RawCoverImage {
  extraLarge?: string | null;
  large?: string | null;
  color?: string | null;
}

export interface RawAiringEpisode {
  episode?: number | null;
  airingAt?: number | null;
}

export interface RawFuzzyDate {
  year?: number | null;
  month?: number | null;
  day?: number | null;
}

export interface RawStudio {
  id?: number | null;
  name?: string | null;
}

export interface RawExternalLink {
  id?: number | null;
  url?: string | null;
  site?: string | null;
  type?: string | null;
  notes?: string | null;
  isDisabled?: boolean | null;
  color?: string | null;
  icon?: string | null;
}

export interface RawTrailer {
  id?: string | null;
  site?: string | null;
  thumbnail?: string | null;
}

export interface RawStreamingEpisode {
  title?: string | null;
  url?: string | null;
  site?: string | null;
}

export interface RawMedia {
  id?: number | null;
  idMal?: number | null;
  title?: RawTitle | null;
  coverImage?: RawCoverImage | null;
  bannerImage?: string | null;
  description?: string | null;
  format?: string | null;
  status?: string | null;
  season?: string | null;
  seasonYear?: number | null;
  episodes?: number | null;
  duration?: number | null;
  averageScore?: number | null;
  popularity?: number | null;
  favourites?: number | null;
  genres?: Array<string | null> | null;
  isAdult?: boolean | null;
  nextAiringEpisode?: RawAiringEpisode | null;
  synonyms?: Array<string | null> | null;
  startDate?: RawFuzzyDate | null;
  endDate?: RawFuzzyDate | null;
  studios?: { nodes?: Array<RawStudio | null> | null } | null;
  externalLinks?: Array<RawExternalLink | null> | null;
  trailer?: RawTrailer | null;
  streamingEpisodes?: Array<RawStreamingEpisode | null> | null;
  relations?: {
    edges?: Array<{
      relationType?: string | null;
      node?: (RawMedia & { type?: string | null }) | null;
    } | null> | null;
  } | null;
  recommendations?: {
    nodes?: Array<{ mediaRecommendation?: RawMedia | null } | null> | null;
  } | null;
}

export interface RawPageInfo {
  currentPage?: number | null;
  lastPage?: number | null;
  hasNextPage?: boolean | null;
  total?: number | null;
}

export interface SearchResponse {
  Page?: {
    pageInfo?: RawPageInfo | null;
    media?: Array<RawMedia | null> | null;
  } | null;
}

/** Keyed by alias: `g0`, `g1`, … */
export type GenreArtworkResponse = Record<
  string,
  { media?: Array<RawMedia | null> | null } | null
>;

export interface RawAiringSchedule {
  episode?: number | null;
  airingAt?: number | null;
  media?: RawMedia | null;
}

export interface AiringResponse {
  Page?: {
    pageInfo?: RawPageInfo | null;
    airingSchedules?: Array<RawAiringSchedule | null> | null;
  } | null;
}

export interface DetailResponse {
  Media?: RawMedia | null;
}
