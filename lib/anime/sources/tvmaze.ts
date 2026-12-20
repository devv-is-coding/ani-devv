import { createProvider } from "./http";
import { artwork, episodeNumber } from "./normalize";

/**
 * TVmaze, https://www.tvmaze.com/api. Free, without a key, under CC BY-SA 4.0,
 * so the site names it where the schedule's source is listed.
 *
 * The only provider here with the exact time *and* number of every episode. Its
 * schedule is cached for an hour on their side, so asking more often than that
 * returns the same answer.
 */
export const TVMAZE_CACHE_MINUTES = 60;

export const tvmaze = createProvider({
  name: "tvmaze",
  // They allow at least 20 requests every 10 seconds.
  rule: { limit: 18, burst: 6, windowMs: 10_000 },
  timeoutMs: 20_000,
});

export interface Broadcast {
  /** TVmaze's id of the show, which groups a show's episodes. */
  showId: number;
  show: string;
  premiered: string | null;
  tvdbId: number | null;
  season: number;
  episode: number;
  title: string | null;
  /** Unix seconds. */
  airingAt: number;
}

interface RawShow {
  id: number;
  name: string;
  type?: string | null;
  language?: string | null;
  premiered?: string | null;
  externals?: { thetvdb?: number | null } | null;
}
export interface RawEpisode {
  name?: string | null;
  season?: number | null;
  number?: number | null;
  type?: string | null;
  airstamp?: string | null;
  /** Whole-day releases have an empty airtime, and their airstamp is only noon. */
  airtime?: string | null;
  show?: RawShow;
  _embedded?: { show?: RawShow };
}

/** Languages the catalog's titles are made in. */
const LANGUAGES = new Set(["Japanese", "Chinese", "Korean"]);

export function mapBroadcasts(raw: RawEpisode[]): Broadcast[] {
  return raw.flatMap((item): Broadcast[] => {
    const show = item.show ?? item._embedded?.show;
    const episode = episodeNumber(item.number);
    const airingAt = Date.parse(item.airstamp ?? "") / 1000;
    if (!show || show.type !== "Animation" || !LANGUAGES.has(show.language ?? "")) return [];
    if (item.type && item.type !== "regular") return [];
    // Without a time of day the moment isn't known, and it must not be made up.
    if (episode === null || !item.season || !Number.isFinite(airingAt) || !item.airtime) return [];
    return [
      {
        showId: show.id,
        show: show.name,
        premiered: show.premiered ?? null,
        tvdbId: show.externals?.thetvdb ?? null,
        season: item.season,
        episode,
        title: item.name && !/^episode \d+$/i.test(item.name) ? item.name : null,
        airingAt,
      },
    ];
  });
}

const BASE = "https://api.tvmaze.com";

/** One day on Japanese television and on streaming services everywhere. */
export async function tvmazeDay(date: string): Promise<Broadcast[]> {
  const [tv, web] = await Promise.all([
    tvmaze.json<RawEpisode[]>(`${BASE}/schedule?country=JP&date=${date}`),
    tvmaze.json<RawEpisode[]>(`${BASE}/schedule/web?date=${date}`),
  ]);
  return mapBroadcasts([...tv, ...web]);
}

interface RawImage {
  medium?: string | null;
  original?: string | null;
}
interface RawSeason {
  number?: number | null;
  image?: RawImage | null;
}

/**
 * The poster of one season of a show. The show's own poster changes with its newest
 * season, so it only counts when there has been no other season.
 */
export async function tvmazePoster(
  tvdbId: number,
  season: number,
): Promise<{ cover: string; coverLarge: string } | null> {
  const show = await tvmaze.json<{ id: number; image?: RawImage | null }>(
    `${BASE}/lookup/shows?thetvdb=${tvdbId}`,
  );
  const seasons = await tvmaze.json<RawSeason[]>(`${BASE}/shows/${show.id}/seasons`);
  const image =
    seasons.find(({ number }) => number === season)?.image ??
    (seasons.length === 1 && seasons[0].number === season ? show.image : null);
  const cover = artwork(image?.medium) ?? artwork(image?.original);
  return cover ? { cover, coverLarge: artwork(image?.original) ?? cover } : null;
}
