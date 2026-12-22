import type { FuzzyDate, MediaFormat, MediaStatus, Season } from "../types";
import type { ProviderIds } from "../ids";
import { searchText, seasonOfMonth } from "./normalize";

/**
 * What one provider knows about one title, in the site's own values, and how
 * several of them become one catalog row.
 *
 * Every field has a fixed order of providers. A field is only replaced by a
 * provider that ranks at least as high as the one it came from, so the result
 * doesn't depend on who answered last. Nothing known is ever erased by a
 * provider that doesn't know it.
 */
export type ProviderName = "offline" | "kitsu" | "jikan" | "anidb" | "tvmaze" | "local";

export interface CatalogLink {
  site: string;
  url: string;
}

export interface CatalogRelation {
  id: number;
  relation: string;
}

/** The fields providers supply. Null or missing means "not known". */
export interface RecordFields {
  romaji: string;
  english: string;
  native: string;
  synonyms: string[];
  cover: string;
  coverLarge: string;
  banner: string;
  color: string;
  description: string;
  genres: string[];
  studios: string[];
  producers: string[];
  season: Season;
  seasonYear: number;
  format: MediaFormat;
  status: MediaStatus;
  episodes: number;
  duration: number;
  startDate: FuzzyDate;
  endDate: FuzzyDate;
  /** 0–100. */
  score: number;
  /** People who follow the title on Kitsu. Only used to put titles in order. */
  popularity: number;
  favourites: number;
  /** YouTube video id. */
  trailer: string;
  streaming: CatalogLink[];
  relations: CatalogRelation[];
  recommendations: number[];
  /** When a catalogue first listed it, as an ISO date. */
  addedAt: string;
}
export type Field = keyof RecordFields;

export interface AnimeRecord {
  provider: ProviderName;
  ids: ProviderIds;
  /** When the provider last changed it, or when it was asked. ISO. */
  at: string;
  adult: boolean;
  /** The provider keeps the page only to say that there is no such anime. */
  deleted?: boolean;
  fields: { [F in Field]?: RecordFields[F] | null };
}

/** Best provider first. One that isn't listed for a field can't set it. */
export const PRIORITY: Record<Field, readonly ProviderName[]> = {
  romaji: ["offline", "kitsu", "jikan", "anidb"],
  english: ["jikan", "kitsu", "anidb"],
  native: ["jikan", "kitsu", "anidb"],
  synonyms: ["offline", "kitsu", "jikan", "anidb"],
  // TVmaze last: its picture is of the show on television, not of the title itself.
  cover: ["kitsu", "jikan", "offline", "anidb", "tvmaze"],
  coverLarge: ["kitsu", "jikan", "offline", "anidb", "tvmaze"],
  banner: ["kitsu"],
  color: ["local"],
  description: ["kitsu", "jikan", "anidb"],
  genres: ["jikan", "kitsu", "offline"],
  studios: ["jikan", "offline"],
  producers: ["jikan", "offline"],
  season: ["jikan", "offline", "kitsu"],
  seasonYear: ["jikan", "offline", "kitsu"],
  format: ["jikan", "offline", "kitsu"],
  status: ["tvmaze", "kitsu", "jikan", "offline"],
  episodes: ["jikan", "kitsu", "offline"],
  duration: ["offline", "jikan", "kitsu"],
  startDate: ["jikan", "kitsu", "anidb"],
  endDate: ["jikan", "kitsu", "anidb"],
  // The offline database's score is an average over several sites.
  score: ["offline", "jikan", "kitsu"],
  // One provider only: follower counts of two sites can't be compared.
  popularity: ["kitsu"],
  favourites: ["kitsu"],
  trailer: ["jikan", "kitsu"],
  streaming: ["jikan", "kitsu"],
  relations: ["jikan", "kitsu", "offline"],
  recommendations: ["jikan", "local"],
  addedAt: ["kitsu"],
};

/** One title in the catalog. Mirrors `catalog_anime` in supabase/migrations/. */
export interface CatalogRow {
  id: number;
  mal_id: number | null;
  kitsu_id: number | null;
  anidb_id: number | null;
  /** What a list shows: titles, cover and color. */
  card: {
    romaji: string;
    english: string | null;
    native: string | null;
    cover: string | null;
    coverLarge: string | null;
    /** The cover of every provider that has one, best first, for when `cover` fails. */
    covers?: Array<[provider: ProviderName, cover: string]>;
    /** Covers that were looked at and can't be shown. Never sent to the site. */
    refused?: string[];
    /** The cover `color` was read from. */
    colorOf?: string | null;
    color: string | null;
  };
  /** What only the title's own page shows. */
  detail: {
    synonyms: string[];
    banner: string | null;
    description: string | null;
    studios: string[];
    producers: string[];
    duration: number | null;
    startDate: FuzzyDate | null;
    endDate: FuzzyDate | null;
    favourites: number | null;
    trailer: string | null;
    streaming: CatalogLink[];
    relations: CatalogRelation[];
  };
  search: string;
  genres: string[];
  season: Season | null;
  season_year: number | null;
  format: MediaFormat;
  status: MediaStatus;
  episodes: number | null;
  score: number | null;
  rank_score: number | null;
  popularity: number | null;
  start_date: string | null;
  recommendations: number[];
  added_at: string | null;
  /** Which provider each field came from. */
  provenance: Partial<Record<Field, ProviderName>>;
  /** How new each provider's answer was, so an older one can't replace it. */
  seen: Partial<
    Record<
      | ProviderName
      /** When Kitsu first had no such title any more. */
      | "gone"
      /** When the other providers were last asked for a cover it lacks. */
      | "artwork",
      string
    >
  >;
  /** Of the offline database's entry, to skip the ones that didn't change. */
  source_hash: string | null;
  /** When something a visitor can see last changed. */
  updated_at: string;
  /** When a provider was last asked about it. */
  checked_at: string | null;
}

const emptyRow = (id: number, at: string): CatalogRow => ({
  id,
  mal_id: null,
  kitsu_id: null,
  anidb_id: null,
  card: { romaji: "", english: null, native: null, cover: null, coverLarge: null, color: null },
  detail: {
    synonyms: [], banner: null, description: null, studios: [], producers: [], duration: null,
    startDate: null, endDate: null, favourites: null, trailer: null, streaming: [], relations: [],
  },
  search: "|",
  genres: [],
  season: null,
  season_year: null,
  format: "unknown",
  status: "finished",
  episodes: null,
  score: null,
  rank_score: null,
  popularity: null,
  start_date: null,
  recommendations: [],
  added_at: null,
  provenance: {},
  seen: {},
  source_hash: null,
  updated_at: at,
  checked_at: null,
});

/** Where a field lives in a row. */
function place(row: CatalogRow, field: Field, value: unknown) {
  const direct: Partial<Record<Field, keyof CatalogRow>> = {
    genres: "genres", season: "season", seasonYear: "season_year", format: "format",
    status: "status", episodes: "episodes", score: "score", popularity: "popularity",
    recommendations: "recommendations", addedAt: "added_at",
  };
  const column = direct[field];
  const target: object = column ? row : field in row.card ? row.card : row.detail;
  (target as Record<string, unknown>)[column ?? field] = value;
}

const isKnown = (value: unknown) =>
  value !== null &&
  value !== undefined &&
  value !== "" &&
  value !== "unknown" &&
  !(Array.isArray(value) && value.length === 0);

const refusedCover = (row: CatalogRow, { fields }: AnimeRecord) =>
  Boolean(fields.cover && row.card.refused?.includes(fields.cover));

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Follower counts are small for obscure titles, where a single 10 would put them
 * at the top. This pulls a score towards the average until enough people follow
 * the title. Only used to sort by "Highest rated"; the score shown is the real one.
 */
const AVERAGE_SCORE = 65;
const ENOUGH_FOLLOWERS = 2000;
const rankScore = (score: number | null, followers: number | null) => {
  if (score === null) return null;
  const weight = (followers ?? 0) / ((followers ?? 0) + ENOUGH_FOLLOWERS);
  return Math.round((score * weight + AVERAGE_SCORE * (1 - weight)) * 1000) / 1000;
};

/** What visitors see. A follower more or less isn't worth refreshing a page for. */
const visible = (row: CatalogRow) =>
  JSON.stringify([
    { ...row.card }, { ...row.detail, favourites: null }, row.genres, row.season, row.season_year,
    row.format, row.status, row.episodes, row.score, row.recommendations,
  ]);

/** Keeps this provider's cover next to the others, also when another one's is shown. */
function rememberCover({ card, provenance }: CatalogRow, { provider, fields }: AnimeRecord) {
  const shown = provenance.cover;
  const covers = new Map(card.covers ?? (card.cover && shown ? [[shown, card.cover]] : []));
  if (fields.cover && PRIORITY.cover.includes(provider) && !card.refused?.includes(fields.cover)) {
    covers.set(provider, fields.cover);
  }
  if (covers.size === 0) return;
  const rank = (name: ProviderName) => PRIORITY.cover.indexOf(name);
  card.covers = [...covers].sort(([a], [b]) => rank(a) - rank(b));
}

/**
 * Lays a provider's answer over a row. Returns the same object when nothing
 * changed, so the caller can skip writing it.
 */
export function applyRecord(current: CatalogRow | null, id: number, record: AnimeRecord): CatalogRow {
  const seen = current?.seen[record.provider];
  // An answer that was overtaken by a newer one from the same provider.
  if (current && seen && seen > record.at) return current;

  const row: CatalogRow = structuredClone(current ?? emptyRow(id, record.at));
  rememberCover(row, record);
  for (const [key, value] of Object.entries(record.fields)) {
    const field = key as Field;
    if (!isKnown(value)) continue;
    // Looked at before: it was gone, or only says that there is no picture.
    if ((field === "cover" || field === "coverLarge") && refusedCover(row, record)) continue;
    const order = PRIORITY[field];
    const rank = order.indexOf(record.provider);
    if (rank < 0) continue;
    const holder = row.provenance[field];
    if (holder && order.indexOf(holder) < rank) continue;
    place(row, field, value);
    row.provenance[field] = record.provider;
  }
  row.mal_id ??= record.ids.mal ?? null;
  row.kitsu_id ??= record.ids.kitsu ?? null;
  row.anidb_id ??= record.ids.anidb ?? null;
  row.seen[record.provider] = record.at;
  if (record.provider === "kitsu") delete row.seen.gone;
  derive(row);

  if (!current) return row;
  if (visible(row) !== visible(current)) return { ...row, updated_at: record.at };
  const same = (a: CatalogRow) => JSON.stringify({ ...a, seen: null });
  return same(row) === same(current) ? current : row;
}

/** Columns worked out from the others. */
function derive(row: CatalogRow) {
  const { card, detail } = row;
  const start = detail.startDate;
  if (start?.year && start.month && row.season === null) {
    row.season = seasonOfMonth(start.month);
    row.season_year = start.year;
  }
  row.season_year ??= start?.year ?? null;
  row.start_date = start?.year
    ? `${start.year}-${pad(start.month ?? 1)}-${pad(start.day ?? 1)}`
    : null;
  row.rank_score = rankScore(row.score, row.popularity);
  row.search = searchText([card.romaji, card.english, card.native, ...detail.synonyms]);
}

/** A row needs a name to be shown at all. */
export const isComplete = (row: CatalogRow) => row.card.romaji !== "";
