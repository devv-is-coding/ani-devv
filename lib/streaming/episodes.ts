import type { AnimeDetail } from "@/lib/anime/types";

import type { ProviderEpisode } from "./types";

/**
 * How many episodes have aired. Null when nobody knows, which is common for
 * long-running shows with no announced length.
 */
export function airedCount(
  anime: Pick<AnimeDetail, "status" | "episodes" | "nextAiringEpisode">,
): number | null {
  if (anime.status === "upcoming") return 0;
  if (anime.nextAiringEpisode) return anime.nextAiringEpisode.episode - 1;
  return anime.episodes;
}

/**
 * One list from several providers. The first provider with a title for an
 * episode wins. When the aired count is known it decides the length, so a
 * provider's stray entry can't add an episode that doesn't exist.
 */
export function mergeEpisodes(
  aired: number | null,
  lists: ProviderEpisode[][],
): ProviderEpisode[] {
  const known = new Map<number, ProviderEpisode>();
  for (const { number, title, audio } of lists.flat()) {
    const current = known.get(number);
    known.set(number, {
      number,
      title: current?.title ?? title,
      audio: [...new Set([...(current?.audio ?? []), ...(audio ?? [])])],
    });
  }
  const count = aired ?? Math.max(0, ...known.keys());
  return Array.from(
    { length: count },
    (_, i) => known.get(i + 1) ?? { number: i + 1, title: null, audio: [] },
  );
}
