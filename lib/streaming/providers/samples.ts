import type { StreamProvider } from "../types";

/**
 * Open-licensed films for testing the player. Development only: the registry
 * never loads this in production, so a sample can't pass for a real episode.
 *
 * Elephants Dream (CC BY 2.5) has several audio and subtitle tracks, and Big Buck
 * Bunny (CC BY 3.0) several qualities. Both are © Blender Foundation.
 */
const NOTICE = "Sample film for testing the player. This is not the anime.";

export const sampleStreams: StreamProvider = {
  id: "samples",
  async getSources() {
    return [
      {
        id: "samples:elephants",
        provider: "samples",
        label: "Sample: Elephants Dream (HLS)",
        kind: "hls",
        url: "https://playertest.longtailvideo.com/adaptive/elephants_dream_v4/index.m3u8",
        subtitles: [],
        notice: NOTICE,
      },
      {
        id: "samples:bunny",
        provider: "samples",
        label: "Sample: Big Buck Bunny (HLS)",
        kind: "hls",
        url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
        subtitles: [],
        notice: NOTICE,
      },
      {
        id: "samples:flower",
        provider: "samples",
        label: "Sample: Flower (MP4)",
        kind: "mp4",
        url: "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
        subtitles: [],
        notice: NOTICE,
      },
    ];
  },
};
