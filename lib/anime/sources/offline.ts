import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { zstdDecompress } from "node:zlib";

import { toGenres } from "../genres";
import type { ProviderIds } from "../ids";
import type { MediaStatus, Season } from "../types";
import { createProvider } from "./http";
import { artwork, episodeNumber, searchable, toFormat } from "./normalize";
import type { AnimeRecord } from "./record";

/**
 * The offline database: one weekly file with about 38,000 anime and their ids on
 * every site. Open Database License 1.0, so the site names it, and a database made
 * from it has to stay under the same licence.
 *
 * The original by manami-project was archived in July 2026. This is the
 * continuation, https://github.com/cedya77/anime-offline-database.
 */
const FILE =
  process.env.OFFLINE_DATABASE_URL ||
  "https://github.com/cedya77/anime-offline-database/releases/latest/download/anime-offline-database.jsonl.zst";
/** Which TheTVDB show and season a title is, which is how TVmaze is matched. */
const SEASONS_FILE =
  process.env.ANIME_LISTS_URL ||
  "https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-full.json";

export const github = createProvider({
  name: "github",
  rule: { limit: 20, burst: 5, windowMs: 60_000 },
  timeoutMs: 120_000,
});

export interface OfflineEntry {
  sources: string[];
  title: string;
  type: string;
  episodes: number;
  status: string;
  animeSeason?: { season?: string; year?: number | null };
  picture?: string;
  duration?: { value: number; unit: string } | null;
  score?: { arithmeticMean?: number } | null;
  synonyms?: string[];
  studios?: string[];
  producers?: string[];
  relatedAnime?: string[];
  tags?: string[];
}

const SITES = {
  "anilist.co": "anilist",
  "myanimelist.net": "mal",
  "kitsu.app": "kitsu",
  "kitsu.io": "kitsu",
  "anidb.net": "anidb",
} as const;

/** The site and number in an address such as "https://anidb.net/anime/69". */
export function readSource(url: string): { site: keyof ProviderIds; id: number } | null {
  const match = /^https:\/\/([^/]+)\/anime\/(\d+)$/.exec(url);
  const site = match ? SITES[match[1] as keyof typeof SITES] : undefined;
  return site ? { site, id: Number(match![2]) } : null;
}

export function offlineIds(entry: OfflineEntry): ProviderIds {
  const ids: ProviderIds = {};
  for (const url of entry.sources) {
    const source = readSource(url);
    if (source) ids[source.site] ??= source.id;
  }
  return ids;
}

const STATUS: Record<string, MediaStatus> = {
  FINISHED: "finished",
  ONGOING: "airing",
  UPCOMING: "upcoming",
};

/**
 * Tags come from several sites, and only some mean "for adults only". "Adult
 * audience only" alone is also on ordinary violent shows, and "nudity" on many.
 */
export function isAdultEntry({ tags = [] }: Pick<OfflineEntry, "tags">): boolean {
  const has = (tag: string) => tags.includes(tag);
  return has("hentai") || has("18 restricted") || (has("erotica") && has("adult audience only"));
}

/** Names that aren't written the usual way. The file has them all in lower case. */
const STUDIOS: Record<string, string> = {
  mappa: "MAPPA", "a-1 pictures": "A-1 Pictures", cloverworks: "CloverWorks", "j.c.staff": "J.C.Staff",
  ufotable: "ufotable", "p.a. works": "P.A. Works", "p.a.works": "P.A. Works", olm: "OLM", gohands: "GoHands",
  "wit studio": "WIT Studio", "tms entertainment": "TMS Entertainment", "lidenfilms": "LIDENFILMS",
  "david production": "David Production", "dle": "DLE", "8bit": "8bit", "c2c": "C2C", "ekachi epilka": "Ekachi Epilka",
  "science saru": "Science SARU", "cygamespictures": "CygamesPictures", "trigger": "Trigger", "gonzo": "GONZO",
};

export function studioName(raw: string): string {
  const name = raw.replace(/,?\s*(co\.?,?\s*ltd\.?|inc\.?|ltd\.?)$/i, "").trim();
  return (
    STUDIOS[name.toLowerCase()] ??
    name.replace(/(^|[\s\-(])(\p{Ll})/gu, (_, before, letter) => before + letter.toUpperCase())
  );
}

/** The same studio under two spellings is one studio. */
const studioNames = (names: string[] = []) => [
  ...new Map(names.map((name) => [searchable(studioName(name)), studioName(name)])).values(),
];

export function mapOffline(entry: OfflineEntry, at: string): AnimeRecord {
  const status = STATUS[entry.status] ?? null;
  const seconds = entry.duration?.unit === "SECONDS" ? entry.duration.value : 0;
  const minutes = seconds >= 30 ? Math.max(1, Math.round(seconds / 60)) : null;
  const year = entry.animeSeason?.year ?? null;
  const season = entry.animeSeason?.season?.toLowerCase();
  const score = entry.score?.arithmeticMean;
  // Names people can type come first, because the list is cut off.
  const synonyms = [...(entry.synonyms ?? [])]
    .filter((name) => name.length <= 120 && name !== entry.title)
    .sort((a, b) => Number(/[^\x20-\x7e]/.test(a)) - Number(/[^\x20-\x7e]/.test(b)))
    .slice(0, 25);
  return {
    provider: "offline",
    ids: offlineIds(entry),
    at,
    adult: isAdultEntry(entry),
    fields: {
      romaji: entry.title,
      synonyms,
      cover: artwork(entry.picture),
      // The same picture in MyAnimeList's larger size.
      coverLarge: artwork(entry.picture)?.replace(/(\/\d+)\.jpg$/, "$1l.jpg"),
      genres: toGenres(entry.tags ?? []),
      studios: studioNames(entry.studios),
      producers: studioNames(entry.producers).slice(0, 12),
      season: season && season !== "undefined" ? (season as Season) : null,
      seasonYear: year,
      format: toFormat(entry.type, minutes),
      status,
      // While a show airs the file counts what is out so far, not its length.
      episodes: status === "finished" ? episodeNumber(entry.episodes) : null,
      duration: episodeNumber(minutes),
      score: score ? Math.round(score * 10) : null,
    },
  };
}

/**
 * Raise it when `mapOffline` or `applyRecord` keeps more of an entry than before. The
 * next sync then reads every entry again, also those that didn't change.
 */
export const OFFLINE_FORMAT = 2;

/** Changes when the entry does. Scores move a little every week, so they're rounded. */
export const offlineHash = (record: AnimeRecord, related: string[] = []): string =>
  createHash("sha1")
    .update(JSON.stringify([OFFLINE_FORMAT, record.ids, record.adult, record.fields, related]))
    .digest("base64url")
    .slice(0, 16);

export interface Download<T> {
  /** Null when nothing changed since `etag`. */
  data: T | null;
  etag: string | null;
}

const unpack = promisify(zstdDecompress);

export async function downloadOffline(
  etag: string | null,
): Promise<Download<{ date: string; entries: OfflineEntry[] }>> {
  const response = await github.send(FILE, { etag, headers: { Accept: "*/*" } });
  const newTag = response.headers.get("etag");
  // GitHub's file host ignores If-None-Match after its redirect, so compare as well.
  if (response.status === 304 || (etag && newTag === etag)) {
    await response.body?.cancel();
    return { data: null, etag };
  }
  const packed = Buffer.from(await response.arrayBuffer());
  const lines = (FILE.endsWith(".zst") ? await unpack(packed) : packed).toString("utf8").split("\n");
  const { lastUpdate } = JSON.parse(lines[0]) as { lastUpdate?: string };
  if (!lastUpdate) throw new Error("The offline database has an unknown format");
  return {
    data: {
      date: new Date(lastUpdate).toISOString(),
      entries: lines.slice(1).flatMap((line) => (line.trim() ? [JSON.parse(line) as OfflineEntry] : [])),
    },
    etag: newTag,
  };
}

export interface SeasonLink extends ProviderIds {
  tvdb: number;
  season: number | null;
  /** Episodes of the TheTVDB season that came before this title's first one. */
  offset: number;
}

interface RawLink {
  anilist_id?: number;
  mal_id?: number;
  kitsu_id?: number;
  anidb_id?: number;
  tvdb_id?: number;
  season?: { tvdb?: number };
  episode_offset?: { tvdb?: number };
}

export function mapSeasonLinks(raw: RawLink[]): SeasonLink[] {
  return raw.flatMap((item) =>
    item.tvdb_id
      ? [{
          anilist: item.anilist_id, mal: item.mal_id, kitsu: item.kitsu_id, anidb: item.anidb_id,
          tvdb: item.tvdb_id, season: item.season?.tvdb ?? null, offset: item.episode_offset?.tvdb ?? 0,
        }]
      : [],
  );
}

export async function downloadSeasonLinks(etag: string | null): Promise<Download<SeasonLink[]>> {
  const response = await github.send(SEASONS_FILE, { etag });
  if (response.status === 304) return { data: null, etag };
  return {
    data: mapSeasonLinks((await response.json()) as RawLink[]),
    etag: response.headers.get("etag"),
  };
}
