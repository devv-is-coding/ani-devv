import type { AnimeDetail } from "@/lib/anime/types";
import { reportError } from "@/lib/monitoring/report";

import { airedCount, mergeEpisodes } from "./episodes";
import { isAllowedEmbed } from "./hosts";
import { episodeProviders, streamProviders, subtitleProviders } from "./registry";
import type { PlayableSource, ProviderEpisode, WatchOptions } from "./types";

const PROVIDER_TIMEOUT_MS = 5000;

class ProviderTimeout extends Error {
  override name = "timeout";
}

function inTime<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new ProviderTimeout(`No answer in ${PROVIDER_TIMEOUT_MS}ms`)),
      PROVIDER_TIMEOUT_MS,
    );
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/**
 * Ask every provider at once and keep what worked. One broken or slow provider
 * must never take the page down, so failures are reported and skipped.
 * `failed` says that it happened, so the page doesn't claim there is nothing.
 */
async function collect<P extends { id: string }, T>(
  providers: P[],
  ask: (provider: P) => Promise<T[]>,
): Promise<{ lists: T[][]; failed: boolean }> {
  const results = await Promise.allSettled(providers.map((p) => inTime(ask(p))));
  const lists = results.map((result, i) => {
    if (result.status === "fulfilled") return result.value;
    void reportError(result.reason, {
      event: `streaming.${providers[i].id}`,
      service: "streams",
    });
    return [];
  });
  return { lists, failed: results.some(({ status }) => status === "rejected") };
}

/** `now` is the time of the request, in Unix seconds. */
export async function getEpisodes(anime: AnimeDetail, now: number): Promise<ProviderEpisode[]> {
  const { lists } = await collect(episodeProviders, (p) => p.listEpisodes(anime));
  return mergeEpisodes(airedCount(anime, now), lists);
}

export async function getWatchOptions(
  anime: AnimeDetail,
  episode: number,
): Promise<WatchOptions> {
  const [sources, subtitles] = await Promise.all([
    collect(streamProviders, (p) => p.getSources(anime, episode)),
    collect(subtitleProviders, (p) => p.getSubtitles(anime, episode)),
  ]);
  const extra = subtitles.lists.flat();

  return {
    sources: sources.lists.flat().flatMap((source): PlayableSource[] => {
      if (source.kind !== "embed") {
        return [{ ...source, subtitles: [...source.subtitles, ...extra] }];
      }
      // An embedded player shows its own captions and can't be given ours.
      return isAllowedEmbed(source.url) ? [source] : [];
    }),
    services: anime.streamingLinks,
    failed: sources.failed,
  };
}

export type * from "./types";
