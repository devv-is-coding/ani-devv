import type { AnimeSource } from "../../source";
import type {
  AiringEntry,
  AnimeDetail,
  AnimeSummary,
  FeaturedAnime,
  Paginated,
  SearchQuery,
} from "../../types";
import { anilistQuery } from "./client";
import {
  SEARCH_RELEVANCE,
  mapAiring,
  mapDetail,
  mapFeatured,
  mapPageInfo,
  mapRecommendations,
  mapSummaries,
  toApiFormat,
  toApiSeason,
  toApiSort,
  toApiStatus,
} from "./map";
import {
  AIRING_QUERY,
  DETAIL_QUERY,
  FEATURED_QUERY,
  RECOMMENDATIONS_QUERY,
  SEARCH_QUERY,
  genreArtworkQuery,
} from "./queries";
import type {
  AiringResponse,
  DetailResponse,
  GenreArtworkResponse,
  SearchResponse,
} from "./schema";

/** AniList caps page size at 50. */
const MAX_PER_PAGE = 50;
const MAX_AIRING_PAGES = 10;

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

  async getFeatured(limit: number): Promise<FeaturedAnime[]> {
    const data = await anilistQuery<SearchResponse>(FEATURED_QUERY, {
      perPage: clampPerPage(limit),
    });
    return (data.Page?.media ?? [])
      .map(mapFeatured)
      .filter((item): item is FeaturedAnime => item !== null);
  },

  async getAiring({ from, to, order, limit }): Promise<AiringEntry[]> {
    const entries: AiringEntry[] = [];
    // A full week is a few hundred rows at 50 a page. The cap keeps one call
    // from spending the whole request budget.
    for (let page = 1; page <= MAX_AIRING_PAGES; page++) {
      const data = await anilistQuery<AiringResponse>(AIRING_QUERY, {
        page,
        perPage: MAX_PER_PAGE,
        from,
        to,
        sort: [order === "latest" ? "TIME_DESC" : "TIME"],
      });
      entries.push(...mapAiring(data.Page?.airingSchedules));
      if (entries.length >= limit || !data.Page?.pageInfo?.hasNextPage) break;
    }
    return entries.slice(0, limit);
  },

  async getGenreArtwork(genres: string[]): Promise<Record<string, string[]>> {
    const data = await anilistQuery<GenreArtworkResponse>(
      genreArtworkQuery(genres.length),
      Object.fromEntries(genres.map((genre, i) => [`g${i}`, [genre]])),
    );
    // The biggest shows top several genres, so each cover is used only once.
    const used = new Set<number>();
    return Object.fromEntries(
      genres.map((genre, i) => {
        const covers: string[] = [];
        for (const media of data[`g${i}`]?.media ?? []) {
          const cover = media?.coverImage?.large;
          if (!media?.id || !cover || used.has(media.id) || covers.length === 3) continue;
          used.add(media.id);
          covers.push(cover);
        }
        return [genre, covers];
      }),
    );
  },

  async getRecommendations(ids: number[]): Promise<AnimeSummary[]> {
    const data = await anilistQuery<SearchResponse>(RECOMMENDATIONS_QUERY, {
      ids,
    });

    // A title suggested by several of the inputs is the stronger match.
    const ranked = new Map<number, { anime: AnimeSummary; votes: number }>();
    for (const media of data.Page?.media ?? []) {
      mapRecommendations(media).forEach((anime, index) => {
        const entry = ranked.get(anime.id) ?? { anime, votes: 0 };
        entry.votes += 10 - index;
        ranked.set(anime.id, entry);
      });
    }
    return [...ranked.values()]
      .filter(({ anime }) => !ids.includes(anime.id))
      .sort((a, b) => b.votes - a.votes)
      .map(({ anime }) => anime);
  },
};
