import type { AnimeSource } from "../../source";
import type {
  AnimeDetail,
  AnimeSummary,
  Paginated,
  Season,
  SearchQuery,
} from "../../types";
import { anilistQuery } from "./client";
import {
  SEARCH_RELEVANCE,
  mapDetail,
  mapPageInfo,
  mapSummaries,
  toApiFormat,
  toApiSeason,
  toApiSort,
  toApiStatus,
} from "./map";
import {
  AIRING_SOON_QUERY,
  DETAIL_QUERY,
  SEARCH_QUERY,
} from "./queries";
import type {
  AiringSoonResponse,
  DetailResponse,
  SearchResponse,
} from "./schema";

/** AniList caps page size at 50. */
const MAX_PER_PAGE = 50;

const clampPerPage = (n: number) => Math.min(Math.max(n, 1), MAX_PER_PAGE);

export const anilistSource: AnimeSource = {
  name: "anilist",

  async getById(id: number): Promise<AnimeDetail> {
    const data = await anilistQuery<DetailResponse>(DETAIL_QUERY, { id });
    return mapDetail(data.Media);
  },

  async search(query: SearchQuery): Promise<Paginated<AnimeSummary>> {
    /*
     * Absent filters must be *omitted*, never sent as null.
     *
     * AniList treats an explicit null on its enum filters (season, format,
     * status) as a value to match against, so the query returns an empty page
     * instead of ignoring the filter. Verified against the live API: sending
     * `season: null` alone drops a search from 6 results to 0. Only keys with
     * real values go on the wire.
     */
    const term = query.term?.trim();
    const variables: Record<string, unknown> = {
      page: query.page ?? 1,
      perPage: clampPerPage(query.perPage ?? 24),
      // A term with no explicit sort ranks by relevance; browsing with no term
      // defaults to trending. Never null — see SEARCH_RELEVANCE.
      sort: query.sort
        ? toApiSort(query.sort)
        : term
          ? SEARCH_RELEVANCE
          : toApiSort("trending"),
    };

    if (term) variables.search = term;
    if (query.genres?.length) variables.genres = query.genres;
    if (query.season) variables.season = toApiSeason(query.season);
    if (query.seasonYear) variables.seasonYear = query.seasonYear;
    if (query.format) variables.format = toApiFormat(query.format);
    if (query.status) variables.status = toApiStatus(query.status);

    const data = await anilistQuery<SearchResponse>(SEARCH_QUERY, variables);

    return {
      items: mapSummaries(data.Page?.media),
      pageInfo: mapPageInfo(data.Page?.pageInfo),
    };
  },

  async getTrending(limit: number): Promise<AnimeSummary[]> {
    const { items } = await this.search({
      sort: "trending",
      perPage: limit,
    });
    return items;
  },

  async getSeasonal(
    season: Season,
    year: number,
    limit: number,
  ): Promise<AnimeSummary[]> {
    const { items } = await this.search({
      season,
      seasonYear: year,
      sort: "popularity",
      perPage: limit,
    });
    return items;
  },

  async getAiringSoon(
    limit: number,
    withinHours: number,
  ): Promise<AnimeSummary[]> {
    const now = Math.floor(Date.now() / 1000);
    const data = await anilistQuery<AiringSoonResponse>(AIRING_SOON_QUERY, {
      // The schedule lists one row per episode, and a popular title can appear
      // more than once in a window. Over-fetch so dedupe still fills the rail.
      perPage: clampPerPage(limit * 2),
      from: now,
      to: now + withinHours * 3600,
    });

    const schedules = data.Page?.airingSchedules ?? [];
    const seen = new Set<number>();
    const results: AnimeSummary[] = [];

    for (const entry of schedules) {
      const [summary] = mapSummaries(entry?.media ? [entry.media] : []);
      if (!summary || seen.has(summary.id)) continue;
      seen.add(summary.id);

      // Prefer this schedule row over the media's own `nextAiringEpisode`: it
      // is the episode inside the window we actually asked about.
      results.push({
        ...summary,
        nextAiringEpisode:
          entry?.episode && entry.airingAt
            ? { episode: entry.episode, airingAt: entry.airingAt }
            : summary.nextAiringEpisode,
      });

      if (results.length >= limit) break;
    }

    return results;
  },
};
