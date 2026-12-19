
import type {
  EpisodeProvider,
  FileSource,
  StreamProvider,
} from "../types";

type AniFlowAudio = "en" | "jp";
type AniFlowProvider = "ani" | "mal";

type AniFlowAnime = {
  id: number;
  anilistId?: number;
  malId?: number;
};

function getAnimeId(anime: AniFlowAnime): {
  provider: AniFlowProvider;
  id: number;
} {
  if (anime.anilistId) {
    return { provider: "ani", id: anime.anilistId };
  }

  if (anime.malId) {
    return { provider: "mal", id: anime.malId };
  }

  return { provider: "ani", id: anime.id };
}

function buildEmbedUrl(
  id: number,
  episode: number,
  audio: AniFlowAudio,
  provider: AniFlowProvider,
): string {
  const audioName = audio === "en" ? "english" : "japanese";

  return `https://api.aniflow.cc/embed/anime/${provider}/${id}/${episode}/audio="${audioName}"`;
}

export const aniflow: StreamProvider & EpisodeProvider = {
  id: "aniflow",

  async listEpisodes() {
    return [];
  },

  async getSources(anime, episode) {
    const animeId = getAnimeId(anime as AniFlowAnime);

    const audios: AniFlowAudio[] = ["en", "jp"];

    return audios.map(
      (audio): FileSource => ({
        id: `aniflow:${animeId.id}:${episode}:${audio}`,
        provider: "aniflow",
        label: `AniFlow - ${audio === "en" ? "English Dub" : "Japanese"}`,
        kind: "hls",
        url: buildEmbedUrl(
          animeId.id,
          episode,
          audio,
          animeId.provider,
        ),
        subtitles: [],
        audio: audio === "en" ? "dub" : "sub",
      }),
    );
  },
};
