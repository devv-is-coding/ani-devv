import type { AnimeSummary, MediaFormat, MediaStatus, Title } from "./anime/types";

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

/**
 * "Ep 5 · 2d 4h" — the line under an airing card.
 *
 * Returns null when `now` is absent. Callers inside a long-lived cache entry
 * omit it on purpose: a reference time baked into a day-long entry would render
 * a visibly wrong countdown. Only short-lived sections pass a clock.
 */
export function airingLabel(
  anime: AnimeSummary,
  now: number | undefined,
): string | null {
  const next = anime.nextAiringEpisode;
  if (!next || now === undefined) return null;
  return `Ep ${next.episode} · ${countdown(next.airingAt, now)}`;
}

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
