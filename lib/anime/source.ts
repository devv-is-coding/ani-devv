import type {
  AnimeDetail,
  AnimeSummary,
  Paginated,
  Season,
  SearchQuery,
} from "./types";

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

  getById(id: number): Promise<AnimeDetail>;

  search(query: SearchQuery): Promise<Paginated<AnimeSummary>>;

  getTrending(limit: number): Promise<AnimeSummary[]>;

  getSeasonal(
    season: Season,
    year: number,
    limit: number,
  ): Promise<AnimeSummary[]>;

  /** Titles with an episode scheduled in the next `withinHours`. */
  getAiringSoon(limit: number, withinHours: number): Promise<AnimeSummary[]>;
}
