import type {
  AiringEntry,
  AnimeDetail,
  AnimeSummary,
  FeaturedAnime,
  Paginated,
  SearchQuery,
} from "./types";

export interface AiringResult {
  entries: AiringEntry[];
  /** False when some are missing: more than were asked for, or times nobody knows. */
  complete: boolean;
}

export interface AiringWindow {
  /** Unix seconds. Both ends are left out. */
  from: number;
  to: number;
  order: "soonest" | "latest";
  limit: number;
}

/**
 * The port every metadata provider implements.
 *
 * Keep this surface small. Every method added here has to be implemented by
 * every future adapter, so prefer expressing new needs through `search` before
 * introducing a new method.
 */
export interface AnimeSource {
  /** Stable identifier, used in cache tags and logs. */
  readonly name: string;

  /** Null when there is no such title, or it is for adults only. */
  getById(id: number): Promise<AnimeDetail | null>;

  /** `signal` drops the request if it hasn't been sent yet. */
  search(query: SearchQuery, signal?: AbortSignal): Promise<Paginated<AnimeSummary>>;

  /** Trending titles in order, with the wide artwork and synopsis where they have one. */
  getFeatured(limit: number): Promise<FeaturedAnime[]>;

  /** Broadcasts inside a time window, one entry per episode. */
  getAiring(window: AiringWindow): Promise<AiringResult>;

  /** Up to three titles' covers per genre, each with its alternatives, without a title twice. */
  getGenreArtwork(genres: string[]): Promise<Record<string, string[][]>>;

  /** Titles suggested for someone who liked the given ones. */
  getRecommendations(ids: number[], signal?: AbortSignal): Promise<AnimeSummary[]>;
}
