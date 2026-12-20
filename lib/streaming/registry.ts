import { catalogEpisodes } from "./providers/catalog-episodes";
import { ownedStreams } from "./providers/owned";
import { sampleStreams } from "./providers/samples";
import { aniflow } from "./providers/aniflow";
import type { EpisodeProvider, StreamProvider, SubtitleProvider } from "./types";

/**
 * The active providers, in order of preference. This is the only file to touch
 * when connecting a new one.
 */
const on = (value: string | undefined) => value === "on";

export const episodeProviders: EpisodeProvider[] = [catalogEpisodes, ownedStreams];

export const streamProviders: StreamProvider[] = [
  ownedStreams,
  aniflow,
  ...(on(process.env.STREAM_SAMPLES) && process.env.NODE_ENV !== "production"
    ? [sampleStreams]
    : []),
];

/** None yet. `ownedStreams` carries its subtitles with each stream. */
export const subtitleProviders: SubtitleProvider[] = [];

