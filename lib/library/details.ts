import type { AnimeRef, Library, LibraryEntry } from "./types";

/**
 * Keeping the titles in a library up to date. Pure functions.
 *
 * A saved record carries the title, cover and episode count from the day it was
 * saved. Newer details are kept in the browser and laid over the records, so
 * refreshing them costs the database nothing.
 */

export interface Detail {
  /** Null when the title is gone from AniList. The saved record then stays as it is. */
  anime: AnimeRef | null;
  /** Milliseconds. */
  checkedAt: number;
}

/** Keyed by anime id. */
export type Details = Record<string, Detail>;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Every title in a library, once. */
export function libraryRefs(library: Library): Map<number, AnimeRef> {
  const refs = new Map<number, AnimeRef>();
  for (const { anime } of Object.values(library.progress)) refs.set(anime.id, anime);
  for (const { items } of library.collections) for (const anime of items) refs.set(anime.id, anime);
  for (const { anime } of Object.values(library.entries)) refs.set(anime.id, anime);
  return refs;
}

function isStale(anime: AnimeRef, detail: Detail | undefined, now: number): boolean {
  if (!detail) return true;
  const age = now - detail.checkedAt;
  // The clock was changed, or the record was.
  if (age < 0) return true;
  const { status, nextAiringEpisode: next } = detail.anime ?? anime;
  if (status === "finished" || status === "cancelled" || !detail.anime) return age > 14 * DAY;
  // Never sooner than an hour, also when AniList is slow to list the next episode.
  if (next && next.airingAt * 1000 < now) return age > HOUR;
  return age > DAY;
}

/** Titles to ask for, the ones being watched first. `now` is in milliseconds. */
export function staleIds(library: Library, details: Details, now: number): number[] {
  const rank = (id: number) => (library.entries[id]?.status === "watching" ? 0 : 1);
  return [...libraryRefs(library).values()]
    .filter((anime) => isStale(anime, details[anime.id], now))
    .map((anime) => anime.id)
    .sort((a, b) => rank(a) - rank(b));
}

const sameRef = (a: AnimeRef, b: AnimeRef) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Lays newer details over several libraries at once. A record the libraries share
 * is still shared afterwards, because a different copy would count as a change.
 */
export function withDetails<T extends Library[]>(libraries: [...T], details: Details): T {
  const copies = new Map<object, unknown>();
  const refs = new Map<AnimeRef, AnimeRef>();

  const fresh = (anime: AnimeRef): AnimeRef => {
    let ref = refs.get(anime);
    if (!ref) {
      const newer = details[anime.id]?.anime;
      ref = newer && !sameRef(newer, anime) ? newer : anime;
      refs.set(anime, ref);
    }
    return ref;
  };
  const copy = <R extends object>(record: R, change: () => R): R => {
    if (!copies.has(record)) copies.set(record, change());
    return copies.get(record) as R;
  };
  const records = <R extends { anime: AnimeRef }>(all: Record<string, R>): Record<string, R> =>
    Object.fromEntries(
      Object.entries(all).map(([key, record]) => [
        key,
        copy(record, () => {
          const anime = fresh(record.anime);
          return anime === record.anime ? record : { ...record, anime };
        }),
      ]),
    );

  return libraries.map((library) => ({
    entries: records(library.entries),
    progress: records(library.progress),
    collections: library.collections.map((collection) =>
      copy(collection, () => {
        const items = collection.items.map(fresh);
        return items.every((anime, i) => anime === collection.items[i])
          ? collection
          : { ...collection, items };
      }),
    ),
  })) as unknown as T;
}

/**
 * Corrects statuses after the episode counts changed. A title finished at its old
 * length goes back to "watching" when more episodes were announced. One whose last
 * episode was already watched becomes "completed" once the length is known.
 */
export function settleStatuses(before: Library, after: Library, now: number): Library {
  let entries: Record<string, LibraryEntry> | null = null;
  for (const [key, entry] of Object.entries(after.entries)) {
    const old = before.entries[key]?.anime.episodes ?? null;
    const { episodes } = entry.anime;
    if (episodes === old || episodes === null) continue;
    const watched = (episode: number) =>
      after.progress[`${entry.anime.id}:${episode}`]?.completed === true;

    const status =
      entry.status === "completed" && old !== null && episodes > old && watched(old) && !watched(episodes)
        ? "watching"
        : entry.status === "watching" && watched(episodes)
          ? "completed"
          : entry.status;
    if (status !== entry.status) {
      entries ??= { ...after.entries };
      entries[key] = { ...entry, status, updatedAt: now };
    }
  }
  return entries ? { ...after, entries } : after;
}

/** Forgets titles that are no longer in the library. */
export function pruneDetails(details: Details, library: Library): Details {
  const refs = libraryRefs(library);
  return Object.fromEntries(Object.entries(details).filter(([id]) => refs.has(Number(id))));
}
