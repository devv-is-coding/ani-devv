import { MAX_EPISODES, type AnimeSummary } from "@/lib/anime/types";

import type { ProviderEpisode } from "./types";

/** What it takes to tell which episodes are out. A saved record has this too. */
export type AiringInfo = Pick<
  AnimeSummary,
  "status" | "episodes" | "nextAiringEpisode" | "airedEpisodes"
>;

/**
 * How many episodes are out at `now`, in Unix seconds. Null when nobody knows:
 * a show that is airing, paused or cancelled without a next date has a planned
 * length, which says nothing about how far it got. Then only the last broadcast
 * that is on record does.
 */
export function airedCount(anime: AiringInfo, now: number): number | null {
  const next = anime.nextAiringEpisode;
  const total = anime.episodes === null ? MAX_EPISODES : Math.min(anime.episodes, MAX_EPISODES);
  if (next) {
    // The record can be older than the broadcast it announces.
    const out = next.airingAt <= now ? next.episode : next.episode - 1;
    return Math.min(Math.max(out, 0), total);
  }
  if (anime.status === "upcoming") return 0;
  if (anime.status === "finished" && anime.episodes !== null) return total;
  return anime.airedEpisodes ? Math.min(anime.airedEpisodes, total) : null;
}

/** Whether one episode can be watched. "unknown" must not be shown as "not out yet". */
export function episodeState(
  anime: AiringInfo,
  number: number,
  now: number,
): "out" | "upcoming" | "unknown" {
  const aired = airedCount(anime, now);
  if (aired === null) return "unknown";
  return number <= aired ? "out" : "upcoming";
}

/**
 * One list from several providers. The first provider with a title for an
 * episode wins. When the aired count is known it decides the length, so a
 * provider's stray entry can't add an episode that doesn't exist. Numbers past
 * `MAX_EPISODES` are dropped: one typo would otherwise make a list of millions.
 */
export function mergeEpisodes(
  aired: number | null,
  lists: ProviderEpisode[][],
): ProviderEpisode[] {
  const known = new Map<number, ProviderEpisode>();
  for (const { number, title, audio } of lists.flat()) {
    if (!Number.isInteger(number) || number < 1 || number > MAX_EPISODES) continue;
    const current = known.get(number);
    known.set(number, {
      number,
      title: current?.title ?? title,
      audio: [...new Set([...(current?.audio ?? []), ...(audio ?? [])])],
    });
  }
  const count = Math.min(aired ?? Math.max(0, ...known.keys()), MAX_EPISODES);
  return Array.from(
    { length: count },
    (_, i) => known.get(i + 1) ?? { number: i + 1, title: null, audio: [] },
  );
}
