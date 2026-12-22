import { SourceError } from "../errors";
import { idsFrom, internalId } from "../ids";
import type { AnimeSource } from "../source";
import type {
  AnimeDetail,
  AnimeSummary,
  FeaturedAnime,
  MediaStatus,
  Paginated,
  SearchQuery,
  SortOrder,
} from "../types";
import { seasonOfMonth } from "./normalize";
import { toLinks, toStudios, youtubeTrailer } from "./catalog";
import { jikanDetail, jikanEnabled, jikanList } from "./jikan";
import { KITSU_PAGE, kitsuAnime, kitsuIdsOf, kitsuRelations } from "./kitsu";
import { applyRecord, isComplete, type AnimeRecord, type CatalogRow } from "./record";

/**
 * What the site shows while its own catalog can't be read, or is still empty:
 * the same pages, straight from Kitsu and, where it is set up, from Jikan.
 *
 * It knows less. No provider here has exact broadcast times by itself, so the
 * schedule says that it is incomplete instead of showing guesses.
 */
const summary = (row: CatalogRow): AnimeSummary => ({
  id: row.id,
  title: { romaji: row.card.romaji, english: row.card.english, native: row.card.native },
  coverImage: {
    large: row.card.cover,
    extraLarge: row.card.coverLarge ?? row.card.cover,
    others: row.card.covers?.map(([, cover]) => cover),
    color: null,
  },
  format: row.format,
  status: row.status,
  season: row.season,
  seasonYear: row.season_year,
  episodes: row.episodes,
  averageScore: row.score,
  genres: row.genres,
  isAdult: false,
  nextAiringEpisode: null,
});

/** The same merging as in the catalog, for one or more answers about one title. */
function toRow(...records: AnimeRecord[]): CatalogRow | null {
  if (records.some((record) => record.adult || record.deleted)) return null;
  const id = internalId(Object.assign({}, ...records.map(({ ids }) => ids).reverse()));
  if (id === null) return null;
  const row = records.reduce<CatalogRow | null>((row, record) => applyRecord(row, id, record), null);
  return row && isComplete(row) ? row : null;
}

const rowsOf = (records: AnimeRecord[]) => records.flatMap((record) => toRow(record) ?? []);

function detail(row: CatalogRow, relations: AnimeDetail["relations"]): AnimeDetail {
  return {
    ...summary(row),
    bannerImage: row.detail.banner,
    description: row.detail.description,
    idMal: row.mal_id,
    synonyms: row.detail.synonyms,
    duration: row.detail.duration,
    popularity: row.popularity,
    favourites: row.detail.favourites,
    startDate: row.detail.startDate,
    endDate: row.detail.endDate,
    studios: toStudios(row.detail.studios),
    streamingLinks: toLinks(row.detail.streaming),
    trailer: youtubeTrailer(row.detail.trailer),
    relations,
    recommendations: [],
    episodeList: [],
  };
}

const SORT: Record<SortOrder, string> = {
  // Nobody lists what is trending. The most followed title on air is close to it.
  trending: "-userCount",
  popularity: "-userCount",
  score: "-averageRating",
  newest: "-startDate",
  recent: "-createdAt",
  title: "slug",
};
const STATUS: Partial<Record<MediaStatus, string>> = {
  airing: "current",
  finished: "finished",
  upcoming: "upcoming,unreleased,tba",
};
const FORMAT: Partial<Record<string, string>> = {
  tv: "TV",
  tv_short: "TV",
  movie: "movie",
  ova: "OVA",
  ona: "ONA",
  special: "special",
  music: "music",
};
/** Kitsu's names for the genres it writes differently. It ignores unknown ones. */
const CATEGORY: Record<string, string> = {
  "Mahou Shoujo": "magical-girl",
  "Sci-Fi": "science-fiction",
};
const category = (genre: string) => CATEGORY[genre] ?? genre.toLowerCase().replaceAll(" ", "-");

/** Null when Kitsu can't answer it at all. */
export function kitsuQuery(query: SearchQuery): string | null {
  const parts: string[] = [];
  const add = (name: string, value: string | number) =>
    parts.push(`filter[${name}]=${encodeURIComponent(value)}`);
  const term = query.term?.trim();
  if (term) add("text", term);
  if (query.genres?.length) add("categories", query.genres.map(category).join(","));
  if (query.season) add("season", query.season);
  if (query.seasonYear) add("seasonYear", query.seasonYear);
  if (query.format) {
    const format = FORMAT[query.format];
    if (!format) return null;
    add("subtype", format);
  }
  // Without this the newest titles would be the ones announced furthest ahead.
  const status = query.status ?? (query.sort === "newest" ? "airing" : undefined);
  if (status) {
    const name = STATUS[status];
    if (!name) return null;
    add("status", name);
  }
  // With words and no chosen order, Kitsu puts the best match first.
  if (query.sort || !term) parts.push(`sort=${SORT[query.sort ?? "trending"]}`);
  return parts.join("&");
}

const nothing = (page: number): Paginated<AnimeSummary> => ({
  items: [],
  pageInfo: { currentPage: page, hasNextPage: false },
});

async function kitsuList(query: string, offset: number, count: number, signal?: AbortSignal) {
  const pages = await Promise.all(
    Array.from({ length: Math.ceil(count / KITSU_PAGE) }, (_, i) =>
      kitsuAnime(query, {
        offset: offset + i * KITSU_PAGE,
        count: Math.min(KITSU_PAGE, count - i * KITSU_PAGE),
        mappings: true,
        signal,
      }),
    ),
  );
  // A title can move to the next page between the two requests.
  const rows = rowsOf(pages.flatMap(({ records }) => records));
  return {
    rows: [...new Map(rows.map((row) => [row.id, row])).values()],
    hasNext: pages.at(-1)?.hasNext ?? false,
  };
}

async function byIds(ids: number[], signal?: AbortSignal): Promise<CatalogRow[]> {
  const kitsuIds = await kitsuIdsOf(ids, signal);
  const wanted = [...new Set(kitsuIds.values())];
  if (wanted.length === 0) return [];
  const { rows } = await kitsuList(`filter[id]=${wanted.join(",")}`, 0, wanted.length, signal);
  // Under the number that was asked for, whatever Kitsu's own links say.
  const own = new Map([...kitsuIds].map(([id, kitsuId]) => [kitsuId, id]));
  return rows.map((row) => ({ ...row, id: own.get(row.kitsu_id!) ?? row.id }));
}

export const kitsuSource: AnimeSource = {
  name: "kitsu",

  async getById(id) {
    const kitsuId = (await kitsuIdsOf([id])).get(id);
    if (!kitsuId) return null;
    const { records } = await kitsuAnime(`filter[id]=${kitsuId}`);
    const record = records[0];
    if (!record) return null;
    const row = toRow({ ...record, ids: { ...idsFrom(id), kitsu: kitsuId } });
    if (!row) return null;

    const related = (await kitsuRelations([kitsuId])).get(kitsuId) ?? [];
    const others =
      related.length > 0
        ? await kitsuList(`filter[id]=${related.map(({ kitsu }) => kitsu).join(",")}`, 0, KITSU_PAGE)
        : { rows: [] };
    return detail(
      { ...row, id },
      related.flatMap(({ kitsu, relation }) => {
        const other = others.rows.find((one) => one.kitsu_id === kitsu);
        return other ? [{ relation, anime: summary(other) }] : [];
      }),
    );
  },

  async search(query, signal) {
    const page = query.page ?? 1;
    const perPage = Math.min(Math.max(query.perPage ?? 24, 1), 50);
    if (query.ids) return { ...nothing(1), items: (await byIds(query.ids, signal)).map(summary) };
    const filters = kitsuQuery(query);
    if (filters === null) return nothing(page);
    const { rows, hasNext } = await kitsuList(filters, (page - 1) * perPage, perPage, signal);
    const items = rows.map(summary);
    return {
      // Kitsu has one name for TV shows of any length.
      items: query.format ? items.filter(({ format }) => format === query.format) : items,
      pageInfo: { currentPage: page, hasNextPage: hasNext },
    };
  },

  async getFeatured(limit) {
    const now = new Date();
    const season = seasonOfMonth(now.getUTCMonth() + 1);
    const { rows } = await kitsuList(
      `filter[season]=${season}&filter[seasonYear]=${now.getUTCFullYear()}&sort=-userCount`,
      0,
      limit,
    );
    return rows.map(
      (row): FeaturedAnime => ({
        ...summary(row),
        bannerImage: row.detail.banner,
        description: row.detail.description,
      }),
    );
  },

  getAiring: async () => ({ entries: [], complete: false }),

  // Covers only decorate the list of genres, and would cost a request for each.
  getGenreArtwork: async () => ({}),

  async getRecommendations(ids, signal) {
    const liked = await byIds(ids, signal);
    const counts = new Map<string, number>();
    for (const genre of liked.flatMap(({ genres }) => genres)) {
      counts.set(genre, (counts.get(genre) ?? 0) + 1);
    }
    const genres = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([genre]) => genre);
    if (genres.length === 0) return [];
    const filters = kitsuQuery({ genres, sort: "popularity" })!;
    const { rows } = await kitsuList(filters, 0, 40, signal);
    return rows.map(summary).filter(({ id }) => !ids.includes(id));
  },
};

/** Jikan knows no AniList numbers, so its titles get the site's own ones. */
const jikanLists: Pick<AnimeSource, "getById" | "search"> = {
  async getById(id) {
    const { mal } = idsFrom(id);
    if (!mal) throw new SourceError("upstream", "Jikan needs a MyAnimeList number");
    const { record } = await jikanDetail(mal);
    const row = toRow(record);
    return row ? detail(row, []) : null;
  },
  async search(query, signal) {
    const page = query.page ?? 1;
    const path = query.term
      ? `anime?sfw=true&q=${encodeURIComponent(query.term)}`
      : query.season && query.seasonYear
        ? `seasons/${query.seasonYear}/${query.season}?sfw=true`
        : query.status === "upcoming"
          ? "seasons/upcoming?sfw=true"
          : query.sort === "popularity" && !query.genres && !query.status && !query.format
            ? "top/anime?filter=bypopularity"
            : null;
    if (!path) throw new SourceError("upstream", "Jikan isn't asked for this list");
    const { records, hasNext } = await jikanList(path, page, { signal });
    const items = rowsOf(records).map(summary);
    return {
      items: items.slice(0, query.perPage ?? 24),
      pageInfo: { currentPage: page, hasNextPage: hasNext },
    };
  },
};

/** Kitsu first. Where Jikan is set up it steps in for what Kitsu fails to answer. */
async function orJikan<T>(
  fromKitsu: () => Promise<T>,
  fromJikan: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  try {
    return await fromKitsu();
  } catch (error) {
    if (!jikanEnabled() || signal?.aborted) throw error;
    try {
      return await fromJikan();
    } catch {
      // The first reason says more than that the replacement didn't work either.
      throw error;
    }
  }
}

export const liveSource: AnimeSource = {
  ...kitsuSource,
  name: "live",
  getById: (id) => orJikan(() => kitsuSource.getById(id), () => jikanLists.getById(id)),
  search: (query, signal) =>
    orJikan(
      () => kitsuSource.search(query, signal),
      () => jikanLists.search(query, signal),
      signal,
    ),
};
