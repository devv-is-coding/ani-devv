import type { EpisodeProvider } from "../types";

/** Episode names from the catalog. */
export const catalogEpisodes: EpisodeProvider = {
  id: "catalog",
  listEpisodes: async (anime) => anime.episodeList,
};
