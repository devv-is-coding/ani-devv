import { idsFrom } from "@/lib/anime/ids";

import type { EmbedSource, EpisodeProvider, StreamProvider } from "../types";

/** Names the API uses in its addresses. A language, not a sub or a dub. */
const AUDIO = { english: "English", japanese: "Japanese" };

/**
 * The address needs AniList's number of a title. A title that has none carries one
 * of the site's own numbers, which would open something else or nothing.
 */
function buildEmbedUrl(anilistId: number, episode: number, audio: string): string {
  // The quotes around the language are part of the documented address.
  return `https://api.aniflow.cc/embed/anime/ani/${anilistId}/${episode}/audio="${audio}"`;
}

const isPositive = (value: number) => Number.isInteger(value) && value > 0;

/**
 * AniFlow's own player page, for an iframe. Off unless the registry's setting
 * is on.
 *
 * The API answers 200 with a player page even for an episode it doesn't have,
 * so these addresses are unverified, and the notice says so.
 */
export const aniflow: StreamProvider & EpisodeProvider = {
  id: "aniflow",

  async listEpisodes() {
    return [];
  },

  async getSources(anime, episode) {
    const { anilist } = idsFrom(anime.id);
    if (!anilist || !isPositive(anilist) || !isPositive(episode)) return [];

    return Object.entries(AUDIO).map(
      ([audio, language]): EmbedSource => ({
        id: `aniflow:${anime.id}:${episode}:${audio}`,
        provider: "aniflow",
        label: `AniFlow (${language})`,
        kind: "embed",
        url: buildEmbedUrl(anilist, episode, audio),
        notice: "AniFlow may not have this episode in this language. If it doesn't play, try another source.",
      }),
    );
  },
};
