import type { AnimeDetail } from "@/lib/anime/types";

import { airedCount, mergeEpisodes } from "./episodes";
import { episodeProviders, streamProviders, subtitleProviders } from "./registry";
import type { PlayableSource, ProviderEpisode, WatchOptions } from "./types";

/**
 * Ask every provider at once and keep what worked. One broken provider must
 * never take the page down, so failures are logged and skipped.
 */
async function collect<P extends { id: string }, T>(
  providers: P[],
  ask: (provider: P) => Promise<T[]>,
): Promise<T[][]> {
  const results = await Promise.allSettled(providers.map(ask));
  return results.map((result, i) => {
    if (result.status === "fulfilled") return result.value;
    console.error(`[streaming:${providers[i].id}]`, result.reason);
    return [];
  });
}

export async function getEpisodes(anime: AnimeDetail): Promise<ProviderEpisode[]> {
  const lists = await collect(episodeProviders, (p) => p.listEpisodes(anime));
  return mergeEpisodes(airedCount(anime), lists);
}

export async function getWatchOptions(
  anime: AnimeDetail,
  episode: number,
): Promise<WatchOptions> {
  const [sources, subtitles] = await Promise.all([
    collect(streamProviders, (p) => p.getSources(anime, episode)),
    collect(subtitleProviders, (p) => p.getSubtitles(anime, episode)),
  ]);
  const extra = subtitles.flat();

  return {
    sources: sources.flat().map(
      (source): PlayableSource =>
        // An embedded player shows its own captions and can't be given ours.
        source.kind === "embed"
          ? source
          : { ...source, subtitles: [...source.subtitles, ...extra] },
    ),
    episodeLinks: anime.episodeLinks.filter((link) => link.number === episode),
    services: anime.streamingLinks,
  };
}

export type * from "./types";
