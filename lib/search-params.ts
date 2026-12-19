import type {
  MediaFormat,
  MediaStatus,
  SearchQuery,
  Season,
  SortOrder,
} from "@/lib/anime/types";

/** The Browse page's filters live in the URL. This reads and writes them. */

export const GENRES = [
  "Action",
  "Adventure",
  "Comedy",
  "Drama",
  "Ecchi",
  "Fantasy",
  "Horror",
  "Mahou Shoujo",
  "Mecha",
  "Music",
  "Mystery",
  "Psychological",
  "Romance",
  "Sci-Fi",
  "Slice of Life",
  "Sports",
  "Supernatural",
  "Thriller",
] as const;

export const SORT_LABELS: Record<SortOrder, string> = {
  trending: "Trending",
  popularity: "Most popular",
  score: "Highest rated",
  newest: "Newest release",
  recent: "Recently added",
  title: "Title A to Z",
};

export const SEASON_LABELS: Record<Season, string> = {
  winter: "Winter",
  spring: "Spring",
  summer: "Summer",
  fall: "Fall",
};

export const STATUS_FILTERS: Partial<Record<MediaStatus, string>> = {
  airing: "Airing",
  finished: "Finished",
  upcoming: "Upcoming",
  hiatus: "On hiatus",
  cancelled: "Cancelled",
};

export const FORMAT_FILTERS: Partial<Record<MediaFormat, string>> = {
  tv: "TV",
  movie: "Movie",
  ona: "ONA",
  ova: "OVA",
  special: "Special",
  tv_short: "TV short",
};

export const FIRST_YEAR = 1940;
const MAX_TERM = 100;
/** AniList stops at 5000 results, and a page shows 30. */
const MAX_PAGE = 166;

export interface BrowseFilters {
  q: string;
  genre: string;
  season: Season | "";
  year: number | null;
  status: MediaStatus | "";
  format: MediaFormat | "";
  sort: SortOrder | "";
  page: number;
}

export const NO_FILTERS: BrowseFilters = {
  q: "",
  genre: "",
  season: "",
  year: null,
  status: "",
  format: "",
  sort: "",
  page: 1,
};

type Params = Record<string, string | string[] | undefined>;

const oneOf = <K extends string>(value: string, options: Partial<Record<K, string>>) =>
  Object.hasOwn(options, value) ? (value as K) : "";

/** Narrow untrusted query values. Anything invalid is ignored. */
export function parseFilters(params: Params): BrowseFilters {
  const one = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
  };
  const year = Number(one("year"));
  const page = Number(one("page"));
  const genre = one("genre").toLowerCase();

  return {
    q: one("q").slice(0, MAX_TERM),
    genre: GENRES.find((g) => g.toLowerCase() === genre) ?? "",
    season: oneOf(one("season"), SEASON_LABELS),
    year: Number.isInteger(year) && year >= FIRST_YEAR && year <= 2100 ? year : null,
    status: oneOf(one("status"), STATUS_FILTERS),
    format: oneOf(one("format"), FORMAT_FILTERS),
    sort: oneOf(one("sort"), SORT_LABELS),
    page: Number.isInteger(page) && page > 0 && page <= MAX_PAGE ? page : 1,
  };
}

/** The Browse URL for some filters. Defaults are left out to keep it short. */
export function browseHref(filters: Partial<BrowseFilters>): string {
  const params = new URLSearchParams();
  for (const key of Object.keys(NO_FILTERS) as Array<keyof BrowseFilters>) {
    const value = filters[key];
    if (value && value !== NO_FILTERS[key]) params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `/search?${query}` : "/search";
}

export function toSearchQuery(filters: BrowseFilters, perPage: number): SearchQuery {
  return {
    term: filters.q || undefined,
    genres: filters.genre ? [filters.genre] : undefined,
    season: filters.season || undefined,
    seasonYear: filters.year ?? undefined,
    status: filters.status || undefined,
    format: filters.format || undefined,
    sort: filters.sort || undefined,
    page: filters.page,
    perPage,
  };
}

/** Filters other than the search words, sorting and page. */
export const activeFilterCount = (f: BrowseFilters) =>
  [f.genre, f.season, f.year, f.status, f.format].filter(Boolean).length;
