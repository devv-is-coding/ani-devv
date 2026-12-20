import { toGenres } from "../genres";
import type { MediaStatus, Season } from "../types";
import { createProvider, type GetOptions } from "./http";
import { artwork, episodeNumber, parseDate, plainText, toFormat } from "./normalize";
import type { AnimeRecord, CatalogLink } from "./record";

/**
 * Jikan, an open-source reader of MyAnimeList (MIT, https://github.com/jikan-me).
 *
 * Off until `JIKAN_BASE_URL` is set, to a Jikan server of your own or to the
 * public one, https://api.jikan.moe/v4. Nothing else depends on it: it makes
 * English titles, genres and suggestions better where it answers.
 */
const base = () => (process.env.JIKAN_BASE_URL ?? "").replace(/\/$/, "");
export const jikanEnabled = () => base() !== "";

export const jikan = createProvider({
  name: "jikan",
  // The public server allows 60 a minute and 3 a second.
  rule: { limit: 60, burst: 3, windowMs: 60_000 },
});

interface Named {
  mal_id: number;
  name: string;
  type?: string;
}
export interface JikanAnime {
  mal_id: number;
  images?: { jpg?: { image_url?: string | null; large_image_url?: string | null } };
  trailer?: { youtube_id?: string | null } | null;
  title?: string | null;
  title_english?: string | null;
  title_japanese?: string | null;
  title_synonyms?: string[];
  type?: string | null;
  episodes?: number | null;
  status?: string | null;
  aired?: { from?: string | null; to?: string | null } | null;
  duration?: string | null;
  rating?: string | null;
  score?: number | null;
  synopsis?: string | null;
  season?: string | null;
  year?: number | null;
  studios?: Named[];
  producers?: Named[];
  genres?: Named[];
  explicit_genres?: Named[];
  themes?: Named[];
  relations?: Array<{ relation: string; entry: Named[] }>;
  streaming?: Array<{ name: string; url: string }>;
}

const STATUS: Record<string, MediaStatus> = {
  "Finished Airing": "finished",
  "Currently Airing": "airing",
  "Not yet aired": "upcoming",
};
const SEASONS: readonly string[] = ["winter", "spring", "summer", "fall"];

/** "1 hr 55 min" or "24 min per ep", in minutes. */
export function jikanMinutes(duration: string | null | undefined): number | null {
  const hours = /(\d+)\s*hr/.exec(duration ?? "")?.[1];
  const minutes = /(\d+)\s*min/.exec(duration ?? "")?.[1];
  const total = Number(hours ?? 0) * 60 + Number(minutes ?? 0);
  return total > 0 ? total : null;
}

export function mapJikan(anime: JikanAnime, at: string): AnimeRecord {
  const minutes = jikanMinutes(anime.duration);
  const season = anime.season && SEASONS.includes(anime.season) ? (anime.season as Season) : null;
  const genres = [...(anime.genres ?? []), ...(anime.explicit_genres ?? []), ...(anime.themes ?? [])];
  const image = anime.images?.jpg;
  return {
    provider: "jikan",
    ids: { mal: anime.mal_id },
    at,
    adult:
      (anime.rating ?? "").startsWith("Rx") || genres.some(({ name }) => name === "Hentai"),
    fields: {
      romaji: anime.title,
      english: anime.title_english,
      native: anime.title_japanese,
      synonyms: anime.title_synonyms,
      cover: artwork(image?.image_url),
      coverLarge: artwork(image?.large_image_url) ?? artwork(image?.image_url),
      description: plainText(anime.synopsis),
      genres: toGenres(genres.map(({ name }) => name)),
      studios: anime.studios?.map(({ name }) => name),
      producers: anime.producers?.map(({ name }) => name),
      season,
      seasonYear: season ? anime.year : null,
      format: toFormat(anime.type, minutes),
      status: STATUS[anime.status ?? ""] ?? null,
      episodes: episodeNumber(anime.episodes),
      duration: episodeNumber(minutes),
      startDate: parseDate(anime.aired?.from),
      endDate: parseDate(anime.aired?.to),
      score: anime.score ? Math.round(anime.score * 10) : null,
      trailer: /^[\w-]{11}$/.test(anime.trailer?.youtube_id ?? "") ? anime.trailer!.youtube_id : null,
      streaming: anime.streaming?.flatMap(({ name, url }): CatalogLink[] =>
        name && url?.startsWith("https://") ? [{ site: name, url }] : [],
      ),
    },
  };
}

interface Page<T> {
  data: T;
  pagination?: { has_next_page?: boolean };
}

/** `path` is a list address, such as "seasons/now" or "top/anime?filter=airing". */
export async function jikanList(
  path: string,
  page: number,
  options: GetOptions = {},
): Promise<{ records: AnimeRecord[]; hasNext: boolean }> {
  const at = new Date().toISOString();
  const join = path.includes("?") ? "&" : "?";
  const { data, pagination } = await jikan.json<Page<JikanAnime[]>>(
    `${base()}/${path}${join}page=${page}`,
    options,
  );
  return { records: data.map((a) => mapJikan(a, at)), hasNext: pagination?.has_next_page === true };
}

const RELATION: Record<string, string> = {
  Prequel: "Prequel",
  Sequel: "Sequel",
  "Parent Story": "Main story",
  "Full Story": "Main story",
  "Side Story": "Side story",
  "Spin-Off": "Spin-off",
  "Alternative Version": "Alternative version",
  "Alternative Setting": "Alternative version",
  Summary: "Recap",
};

/** One title, with related titles as MyAnimeList ids. */
export async function jikanDetail(malId: number, options: GetOptions = {}) {
  const at = new Date().toISOString();
  const { data } = await jikan.json<Page<JikanAnime>>(`${base()}/anime/${malId}/full`, options);
  return {
    record: mapJikan(data, at),
    relations: (data.relations ?? []).flatMap(({ relation, entry }) =>
      RELATION[relation]
        ? entry
            .filter(({ type }) => type === "anime")
            .map(({ mal_id }) => ({ mal: mal_id, relation: RELATION[relation] }))
        : [],
    ),
  };
}

/** MyAnimeList ids that members suggest for a title, most votes first. */
export async function jikanRecommendations(malId: number, options: GetOptions = {}): Promise<number[]> {
  const { data } = await jikan.json<Page<Array<{ entry: { mal_id: number }; votes: number }>>>(
    `${base()}/anime/${malId}/recommendations`,
    options,
  );
  return [...data].sort((a, b) => b.votes - a.votes).slice(0, 12).map(({ entry }) => entry.mal_id);
}
