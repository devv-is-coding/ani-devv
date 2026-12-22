import { FALLBACK_COVERS, coversOf } from "./anime/artwork";
import type {
  AiringEntry,
  AnimeSummary,
  FuzzyDate,
  MediaFormat,
  MediaStatus,
  Title,
} from "./anime/types";
import type { AnimeRef } from "./library/types";

/** Presentation helpers. Pure and side-effect free so they run on either side. */

const FORMAT_LABEL: Record<MediaFormat, string> = {
  tv: "TV",
  tv_short: "TV Short",
  movie: "Movie",
  special: "Special",
  ova: "OVA",
  ona: "ONA",
  music: "Music",
  unknown: "—",
};

const STATUS_LABEL: Record<MediaStatus, string> = {
  airing: "Airing",
  finished: "Finished",
  upcoming: "Upcoming",
  cancelled: "Cancelled",
  hiatus: "On hiatus",
};

export const formatLabel = (f: MediaFormat) => FORMAT_LABEL[f];
export const statusLabel = (s: MediaStatus) => STATUS_LABEL[s];

/** English where available, romaji otherwise. */
export const displayTitle = (title: Title): string => title.english ?? title.romaji;

/** The other title, shown as a secondary line — omitted when it would repeat. */
export function secondaryTitle(title: Title): string | null {
  const primary = displayTitle(title);
  if (title.romaji && title.romaji !== primary) return title.romaji;
  if (title.native && title.native !== primary) return title.native;
  return null;
}

/** 0–100 score to one decimal out of 10. Null when unrated. */
export const scoreOutOfTen = (score: number | null): string | null =>
  score === null ? null : (score / 10).toFixed(1);

const UNITS: Array<[label: string, seconds: number]> = [
  ["d", 86400],
  ["h", 3600],
  ["m", 60],
];

/**
 * Compact countdown, e.g. "2d 4h" or "18m".
 *
 * `now` is injected rather than read from the clock so callers control the
 * reference point — cached renders pass their own, and it keeps this testable.
 */
export function countdown(airingAt: number, now: number): string {
  let remaining = airingAt - now;
  if (remaining <= 0) return "Airing now";

  const parts: string[] = [];
  for (const [label, seconds] of UNITS) {
    const value = Math.floor(remaining / seconds);
    if (value > 0) {
      parts.push(`${value}${label}`);
      remaining -= value * seconds;
    }
    if (parts.length === 2) break;
  }
  return parts.length > 0 ? parts.join(" ") : "<1m";
}

/** "in 2h 5m" or "3h ago", from the same kind of clock as `countdown`. */
export function relativeTime(at: number, now: number): string {
  const distance = Math.abs(at - now);
  if (distance < 60) return "now";
  // One unit is enough for the past: nobody needs "1d 4h ago".
  return at > now ? `in ${countdown(at, now)}` : `${countdown(distance, 0).split(" ")[0]} ago`;
}

/** Player time, e.g. "4:07" or "1:02:09". */
export function clockTime(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const pad = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(total / 3600);
  const m = Math.floor(total / 60) % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(total % 60)}` : `${m}:${pad(total % 60)}`;
}

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

/** "12 Jan 2026", "Jan 2026" or "2026", depending on what is known. */
export function fuzzyDate(date: FuzzyDate | null): string | null {
  if (!date?.year) return null;
  const { year, month, day } = date;
  if (!month) return String(year);
  return [day, MONTHS[month - 1], year].filter(Boolean).join(" ");
}

/** The small record a personal list keeps about a title. */
export const toRef = (anime: AnimeSummary): AnimeRef => {
  const [cover = null, ...others] = coversOf(anime.coverImage);
  const fallbackCovers = others.slice(0, FALLBACK_COVERS);
  return {
    id: anime.id,
    title: displayTitle(anime.title).slice(0, 300),
    cover,
    ...(fallbackCovers.length > 0 ? { fallbackCovers } : {}),
    color: anime.coverImage.color,
    episodes: anime.episodes,
    format: anime.format,
    status: anime.status,
    nextAiringEpisode: anime.nextAiringEpisode,
  };
};

/** One broadcast, as the schedule and the home page show it. */
export interface Release {
  anime: AnimeRef;
  episode: number;
  /** Unix seconds. */
  airingAt: number;
  /** The earlier time it was announced for, when it was moved. */
  delayedFrom: number | null;
  /** When it ends, when its length is known. */
  endsAt: number | null;
}

export const toRelease = (entry: AiringEntry): Release => ({
  anime: toRef(entry.anime),
  episode: entry.episode,
  airingAt: entry.airingAt,
  delayedFrom: entry.delayedFrom ?? null,
  endsAt: entry.minutes ? entry.airingAt + entry.minutes * 60 : null,
});

/** On air at this moment. Only said when its length is known. */
export const isOnAir = ({ airingAt, endsAt }: Release, now: number): boolean =>
  endsAt !== null && airingAt <= now && now < endsAt;

/** "TV · 24 eps · Summer 2026", skipping anything unknown. */
export function metaLine(anime: AnimeSummary): string {
  const parts = [formatLabel(anime.format)];
  if (anime.episodes) {
    parts.push(`${anime.episodes} ep${anime.episodes === 1 ? "" : "s"}`);
  }
  if (anime.season && anime.seasonYear) {
    parts.push(
      `${anime.season[0].toUpperCase()}${anime.season.slice(1)} ${anime.seasonYear}`,
    );
  }
  return parts.filter((p) => p !== "—").join(" · ");
}

export const seasonLabel = (season: string, year: number): string =>
  `${season[0].toUpperCase()}${season.slice(1)} ${year}`;
