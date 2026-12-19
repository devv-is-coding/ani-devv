import type { EpisodeProvider } from "../types";

/** Episode titles that licensed services publish through AniList. */
export const anilistEpisodes: EpisodeProvider = {
  id: "anilist",
  async listEpisodes(anime) {
    return anime.episodeLinks.map(({ number, title }) => ({ number, title }));
  },
};
