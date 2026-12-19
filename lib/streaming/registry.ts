import { anilistEpisodes } from "./providers/anilist-episodes";
import { ownedStreams } from "./providers/owned";
import { sampleStreams } from "./providers/samples";
import { aniflow } from "./providers/aniflow";
import type { EpisodeProvider, StreamProvider, SubtitleProvider } from "./types";

/**
 * The active providers, in order of preference. This is the only file to touch
 * when connecting a new one.
 */
const on = (value: string | undefined) => value === "on";

export const episodeProviders: EpisodeProvider[] = [anilistEpisodes, ownedStreams];

export const streamProviders: StreamProvider[] = [
  ownedStreams,
  ...(on(process.env.STREAM_SAMPLES) && process.env.NODE_ENV !== "production"
    ? [sampleStreams]
    : []),
  // Development only: nobody has confirmed that it may show what it shows. Its
  // host is also left out of the production policy, see hosts.ts.
  ...(on(process.env.STREAM_ANIFLOW) && process.env.NODE_ENV !== "production"
    ? [aniflow]
    : []),
];

/** None yet. `ownedStreams` carries its subtitles with each stream. */
export const subtitleProviders: SubtitleProvider[] = [];

