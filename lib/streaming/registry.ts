import { anilistEpisodes } from "./providers/anilist-episodes";
import { ownedStreams } from "./providers/owned";
import { sampleStreams } from "./providers/samples";
import { youtubePlaylists } from "./providers/youtube";
import { aniflow } from "./providers/aniflow";
import type { EpisodeProvider, StreamProvider, SubtitleProvider } from "./types";

/**
 * The active providers, in order of preference. This is the only file to touch
 * when connecting a new one. Connect only sources this site may stream.
 */
const on = (value: string | undefined) => value === "on";

export const episodeProviders: EpisodeProvider[] = [anilistEpisodes, ownedStreams];

export const streamProviders: StreamProvider[] = [
  ownedStreams,
  ...(on(process.env.STREAM_YOUTUBE) ? [youtubePlaylists] : []),
  ...(on(process.env.STREAM_SAMPLES) && process.env.NODE_ENV !== "production"
    ? [sampleStreams]
    : []), aniflow
];

/** None yet. `ownedStreams` carries its subtitles with each stream. */
export const subtitleProviders: SubtitleProvider[] = [];


