import { searchable } from "@/lib/anime/sources/normalize";
import type { Broadcast } from "@/lib/anime/sources/tvmaze";

import type { AiringRow, Candidate } from "./store";

/**
 * Finding which title a broadcast belongs to. Pure functions.
 *
 * TVmaze counts episodes per season of a show. The catalog has one title per
 * season or half season, each starting at episode 1. TheTVDB's ids connect the
 * two. A broadcast that doesn't fit a title with certainty is left out: a missing
 * time is better than a wrong one.
 */
const WEEK = 7 * 86_400;
const DAY = 86_400;

const startOf = (title: Candidate) => (title.start ? Date.parse(title.start) / 1000 : null);

/** Whether an episode number is possible for a title that started when it did. */
export function fits(title: Candidate, episode: number, airingAt: number): boolean {
  if (episode < 1 || (title.episodes !== null && episode > title.episodes)) return false;
  const start = startOf(title);
  // Nothing to check the number against, and some shows restart it every season.
  if (start === null) return false;
  // A few days early: streaming services sometimes show the first one in advance.
  if (airingAt < start - 10 * DAY) return false;
  const weeks = Math.floor(Math.max(0, airingAt - start) / WEEK) + 1;
  // Several episodes at once are possible, and so are weeks off. An episode count
  // that restarts every season, on a show that never ends, is neither.
  return episode <= weeks + 4 && (episode >= weeks - 30 || episode >= weeks * 0.35);
}

/** Still running, or it was not long ago. */
const isCurrent = (title: Candidate, airingAt: number) => {
  if (title.status === "airing") return true;
  const start = startOf(title);
  if (title.status === "upcoming") return start === null || Math.abs(airingAt - start) < 30 * DAY;
  return start !== null && airingAt - start < 400 * DAY && airingAt > start;
};

function byShow(broadcast: Broadcast, titles: Candidate[]): { title: Candidate; episode: number } | null {
  const options = titles
    .filter((title) => title.tvdb === broadcast.tvdbId && isCurrent(title, broadcast.airingAt))
    .flatMap((title) => {
      const sameSeason = title.season === broadcast.season;
      const numbers = sameSeason && title.before
        ? [broadcast.episode - title.before, broadcast.episode]
        : [broadcast.episode];
      const episode = numbers.find((number) => fits(title, number, broadcast.airingAt));
      return episode === undefined ? [] : [{ title, episode, sameSeason }];
    });
  const exact = options.filter((option) => option.sameSeason);
  // Two halves of one season: the later one, if the episode can be in it.
  const best = exact.sort((a, b) => (b.title.before ?? 0) - (a.title.before ?? 0))[0];
  if (best) return best;
  // TVmaze sometimes numbers the seasons differently. With one show on air it can
  // only be that one.
  const airing = options.filter(({ title }) => title.status !== "finished");
  return airing.length === 1 ? airing[0] : null;
}

function byName(broadcast: Broadcast, titles: Candidate[]): { title: Candidate; episode: number } | null {
  const name = searchable(broadcast.show);
  if (name.length < 4) return null;
  const same = titles.filter(
    (title) =>
      title.start !== null && title.search.includes(`|${name}|`) && isCurrent(title, broadcast.airingAt),
  );
  // Never by name alone: it must be the only one, and its dates must agree.
  if (same.length !== 1 || !fits(same[0], broadcast.episode, broadcast.airingAt)) return null;
  const weeks = Math.floor((broadcast.airingAt - startOf(same[0])!) / WEEK) + 1;
  return Math.abs(weeks - broadcast.episode) <= 3 ? { title: same[0], episode: broadcast.episode } : null;
}

export interface Matches {
  rows: AiringRow[];
  /** Shows that no title was found for. */
  unmatched: string[];
}

export function matchBroadcasts(broadcasts: Broadcast[], titles: Candidate[]): Matches {
  const rows = new Map<string, AiringRow>();
  const unmatched = new Set<string>();
  for (const broadcast of broadcasts) {
    const found = (broadcast.tvdbId ? byShow(broadcast, titles) : null) ?? byName(broadcast, titles);
    if (!found) {
      unmatched.add(broadcast.show);
      continue;
    }
    const row = {
      anime_id: found.title.id,
      episode: found.episode,
      airing_at: broadcast.airingAt,
      title: broadcast.title,
    };
    // On television and on a service: it is out when the first of them has it.
    const key = `${row.anime_id}:${row.episode}`;
    const other = rows.get(key);
    if (!other) rows.set(key, row);
    else if (row.airing_at < other.airing_at) rows.set(key, { ...row, title: row.title ?? other.title });
    else other.title ??= row.title;
  }
  return { rows: [...rows.values()], unmatched: [...unmatched].sort() };
}
