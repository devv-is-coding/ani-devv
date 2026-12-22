import type { AnimeDetail, StreamingLink } from "@/lib/anime/types";

/**
 * The streaming contracts.
 *
 * Watching an episode is four separate steps, each behind its own interface so
 * they can be replaced independently:
 *
 *   1. Metadata   `AnimeSource`       which title is this?       (lib/anime)
 *   2. Episodes   `EpisodeProvider`   which episodes exist?
 *   3. Sources    `StreamProvider`    where does episode N play?
 *   4. Subtitles  `SubtitleProvider`  extra captions for episode N
 *
 * The player only sees `PlayableSource`, never a provider.
 * To add one, implement its interface and list it in `registry.ts`.
 */

export interface SubtitleTrack {
  /** BCP 47 code, e.g. "en". */
  language: string;
  label: string;
  /** WebVTT file. Its host must allow cross-origin requests. */
  url: string;
}

export interface SkipRange {
  kind: "intro" | "outro";
  /** Seconds from the start. */
  from: number;
  to: number;
}

export type AudioKind = "sub" | "dub";

interface SourceBase {
  /** Unique within an episode. */
  id: string;
  /** A name for the source, e.g. "Muse Asia". Visitors see a number: `forPlayer`. */
  label: string;
  /** Who supplies the stream. */
  provider: string;
  /** Shown under the player when the viewer should know something. Never names the provider. */
  notice?: string;
  /** Original audio with subtitles, or translated audio. Unset when unknown. */
  audio?: AudioKind;
}

/** A direct stream, played by our own player. */
export interface FileSource extends SourceBase {
  /** HLS playlist or MP4 video URL. */
  kind: "hls" | "mp4";
  url: string;
  subtitles: SubtitleTrack[];
  /** Parts the viewer can jump over. */
  skips?: SkipRange[];
}

/** Another site's player page, shown in an iframe. Not a stream: `VideoPlayer` can't play it. */
export interface EmbedSource extends SourceBase {
  kind: "embed";
  url: string;
}

export type PlayableSource = FileSource | EmbedSource;

export interface ProviderEpisode {
  number: number;
  title: string | null;
  /** Audio versions that can be played here. */
  audio?: AudioKind[];
}

export interface EpisodeProvider {
  readonly id: string;
  listEpisodes(anime: AnimeDetail): Promise<ProviderEpisode[]>;
}

export interface StreamProvider {
  readonly id: string;
  /** Empty when this provider doesn't have the episode. */
  getSources(
    anime: AnimeDetail,
    episode: number,
  ): Promise<PlayableSource[]>;
}

export interface SubtitleProvider {
  readonly id: string;
  getSubtitles(
    anime: AnimeDetail,
    episode: number,
  ): Promise<SubtitleTrack[]>;
}

/** Everything the watch page needs for one episode. */
export interface WatchOptions {
  sources: PlayableSource[];
  /** The title's page on licensed services. */
  services: StreamingLink[];
  /** A provider failed, so no sources doesn't mean that there are none. */
  failed: boolean;
}