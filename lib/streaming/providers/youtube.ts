import type { StreamProvider, YouTubeSource } from "../types";

/**
 * Playlists that rights holders publish on YouTube, as listed by AniList.
 *
 * Playback stays in YouTube's own player. Without a YouTube API key the server
 * can't see what is inside a playlist, so the player finds the episode itself
 * and reports back when it isn't there (see `youtube-match.ts`).
 */
export function playlistId(url: string): string | null {
  if (!URL.canParse(url)) return null;
  const { hostname, searchParams } = new URL(url);
  if (!/(^|\.)youtube\.com$/.test(hostname)) return null;
  const id = searchParams.get("list");
  return id && /^[\w-]{10,60}$/.test(id) ? id : null;
}

export const youtubePlaylists: StreamProvider = {
  id: "youtube",
  async getSources(anime) {
    const sources = new Map<string, YouTubeSource>();
    for (const link of anime.streamingLinks) {
      const id = playlistId(link.url);
      if (!id) continue;
      sources.set(id, {
        id: `youtube:${id}`,
        provider: "youtube",
        label: link.note ?? "YouTube",
        kind: "youtube",
        playlistId: id,
      });
    }
    return [...sources.values()];
  },
};
