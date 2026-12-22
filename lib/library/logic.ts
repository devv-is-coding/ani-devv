import { FALLBACK_COVERS, artwork, artworkSources } from "@/lib/anime/artwork";
import { MAX_EPISODES, type MediaStatus } from "@/lib/anime/types";
import { airedCount } from "@/lib/streaming/episodes";

import type {
  AnimeRef,
  Collection,
  EpisodeProgress,
  Library,
  LibraryEntry,
  Preferences,
  WatchStatus,
} from "./types";

/**
 * Library rules as pure functions: each takes a library and returns a new one.
 * Records that didn't change keep their identity, which is what lets
 * `diffLibrary` work out what to save.
 */

/** Past this point the credits are rolling, so the episode counts as watched. */
const WATCHED_AT = 0.9;
/** Below this, "resume" would feel the same as starting over. */
const MIN_RESUME_SECONDS = 10;

export const COLLECTION_NAME_MAX = 60;

export const emptyLibrary = (): Library => ({
  entries: {},
  progress: {},
  collections: [],
});

export const DEFAULT_PREFERENCES: Preferences = {
  autoplayNext: true,
  playbackRate: 1,
  audioLanguage: null,
};

export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export const progressKey = (animeId: number, episode: number) =>
  `${animeId}:${episode}`;

function omit<T>(record: Record<string, T>, keys: string[]): Record<string, T> {
  const next = { ...record };
  for (const key of keys) delete next[key];
  return next;
}

// Entries ---------------------------------------------------------------------

function putEntry(
  library: Library,
  anime: AnimeRef,
  change: Partial<Pick<LibraryEntry, "status" | "favorite">>,
  now: number,
): Library {
  const current = library.entries[anime.id];
  const entry: LibraryEntry = {
    anime,
    status: current?.status ?? null,
    favorite: current?.favorite ?? false,
    ...change,
    updatedAt: now,
  };
  const entries =
    entry.status === null && !entry.favorite
      ? omit(library.entries, [String(anime.id)])
      : { ...library.entries, [anime.id]: entry };
  return { ...library, entries };
}

export const setStatus = (
  library: Library,
  anime: AnimeRef,
  status: WatchStatus | null,
  now: number,
) => putEntry(library, anime, { status }, now);

export const toggleFavorite = (library: Library, anime: AnimeRef, now: number) =>
  putEntry(
    library,
    anime,
    { favorite: !library.entries[anime.id]?.favorite },
    now,
  );

/** Watching an episode moves the title along, but never un-completes it. */
function advanceStatus(
  library: Library,
  anime: AnimeRef,
  episode: number,
  completed: boolean,
  now: number,
): Library {
  const status = library.entries[anime.id]?.status ?? null;
  if (status === "completed") return library;
  const next =
    completed && anime.episodes === episode ? "completed" : "watching";
  return next === status ? library : putEntry(library, anime, { status: next }, now);
}

// Progress --------------------------------------------------------------------

export function recordPlayback(
  library: Library,
  input: { anime: AnimeRef; episode: number; position: number; duration: number },
  now: number,
): Library {
  const { anime, episode, position, duration } = input;
  // A live stream has no end, and a broken one reports NaN.
  if (!(duration > 0) || !(position >= 0) || !Number.isFinite(duration)) return library;

  const key = progressKey(anime.id, episode);
  const known = library.progress[key];
  const completed = position / duration >= WATCHED_AT || known?.completed === true;
  // Pausing, hiding the page and leaving it can all report the same moment.
  if (known?.position === position && known.duration === duration && known.completed === completed) {
    return library;
  }
  const progress: EpisodeProgress = {
    anime,
    episode,
    position,
    duration,
    completed,
    updatedAt: now,
  };
  return advanceStatus(
    { ...library, progress: { ...library.progress, [key]: progress } },
    anime,
    episode,
    completed,
    now,
  );
}

/** Tick episodes off by hand, for anything watched somewhere else. */
export function markWatched(
  library: Library,
  anime: AnimeRef,
  episodes: number[],
  now: number,
): Library {
  if (episodes.length === 0) return library;
  const progress = { ...library.progress };
  for (const episode of episodes) {
    const key = progressKey(anime.id, episode);
    if (progress[key]?.completed) continue;
    progress[key] = {
      anime,
      episode,
      position: 0,
      duration: 0,
      completed: true,
      updatedAt: now,
    };
  }
  return advanceStatus(
    { ...library, progress },
    anime,
    Math.max(...episodes),
    true,
    now,
  );
}

export const removeProgress = (
  library: Library,
  animeId: number,
  episode: number,
): Library => ({
  ...library,
  progress: omit(library.progress, [progressKey(animeId, episode)]),
});

export const clearProgress = (library: Library): Library => ({
  ...library,
  progress: {},
});

/** Where playback should start. Zero means from the beginning. */
export function resumePosition(progress: EpisodeProgress | undefined): number {
  if (!progress || progress.duration <= 0) return 0;
  const { position, duration } = progress;
  return position >= MIN_RESUME_SECONDS && position / duration < WATCHED_AT
    ? position
    : 0;
}

export const progressFraction = (p: EpisodeProgress | undefined): number =>
  !p ? 0 : p.completed ? 1 : p.duration > 0 ? Math.min(p.position / p.duration, 1) : 0;

export const history = (library: Library): EpisodeProgress[] =>
  Object.values(library.progress).sort(
    (a, b) => b.updatedAt - a.updatedAt || b.episode - a.episode,
  );

export interface ContinueItem {
  anime: AnimeRef;
  episode: number;
  /** Null when the next step is an episode that hasn't been started. */
  progress: EpisodeProgress | null;
}

/** The episode of one title that was watched last. */
export const lastWatched = (library: Library, animeId: number): EpisodeProgress | null =>
  history(library).find((p) => p.anime.id === animeId) ?? null;

/**
 * The next thing to watch for one title, or null when there is nothing left.
 * `now` is in Unix seconds.
 */
export function nextUp(library: Library, anime: AnimeRef, now: number): ContinueItem | null {
  const latest = lastWatched(library, anime.id);
  // The caller's details are newer than the ones saved with the episode.
  return latest ? stepAfter(library, { ...latest, anime }, now) : null;
}

/** The last episode someone could watch. Without details, the planned length. */
function lastAvailable(anime: AnimeRef, now: number): number {
  const { status, episodes, nextAiringEpisode = null } = anime;
  const aired = status ? airedCount({ status, episodes, nextAiringEpisode }, now) : null;
  return aired ?? episodes ?? Infinity;
}

function stepAfter(library: Library, latest: EpisodeProgress, now: number): ContinueItem | null {
  const { anime } = latest;
  if (!latest.completed) return { anime, episode: latest.episode, progress: latest };

  let episode = latest.episode + 1;
  while (library.progress[progressKey(anime.id, episode)]?.completed) episode++;
  if (episode > lastAvailable(anime, now)) return null;
  return {
    anime,
    episode,
    progress: library.progress[progressKey(anime.id, episode)] ?? null,
  };
}

const PAUSED: ReadonlySet<WatchStatus | null | undefined> = new Set([
  "completed",
  "on_hold",
  "dropped",
]);

/** One item per title, most recently watched first. `now` is in Unix seconds. */
export function continueWatching(library: Library, now: number): ContinueItem[] {
  const seen = new Set<number>();
  return history(library).flatMap((latest) => {
    const { id } = latest.anime;
    if (seen.has(id)) return [];
    seen.add(id);
    if (PAUSED.has(library.entries[id]?.status)) return [];
    return stepAfter(library, latest, now) ?? [];
  });
}

// Collections -----------------------------------------------------------------

export function cleanCollectionName(name: string): string {
  return name.trim().replace(/\s+/g, " ").slice(0, COLLECTION_NAME_MAX);
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export const hasCollectionNamed = (library: Library, name: string, exceptId?: string) =>
  library.collections.some((c) => c.id !== exceptId && sameName(c.name, name));

export const addCollection = (
  library: Library,
  id: string,
  name: string,
  items: AnimeRef[],
  now: number,
): Library => ({
  ...library,
  collections: [...library.collections, { id, name, items, updatedAt: now }],
});

const editCollection = (
  library: Library,
  id: string,
  edit: (collection: Collection) => Partial<Collection>,
  now: number,
): Library => ({
  ...library,
  collections: library.collections.map((c) =>
    c.id === id ? { ...c, ...edit(c), updatedAt: now } : c,
  ),
});

export const renameCollection = (
  library: Library,
  id: string,
  name: string,
  now: number,
) => editCollection(library, id, () => ({ name }), now);

export const toggleInCollection = (
  library: Library,
  id: string,
  anime: AnimeRef,
  now: number,
) =>
  editCollection(
    library,
    id,
    ({ items }) => ({
      items: items.some((item) => item.id === anime.id)
        ? items.filter((item) => item.id !== anime.id)
        : [...items, anime],
    }),
    now,
  );

export const removeCollection = (library: Library, id: string): Library => ({
  ...library,
  collections: library.collections.filter((c) => c.id !== id),
});

// Merging and saving ------------------------------------------------------------

function newest<T extends { updatedAt: number }>(
  a: Record<string, T>,
  b: Record<string, T>,
): Record<string, T> {
  const merged = { ...a };
  for (const [key, value] of Object.entries(b)) {
    if (!merged[key] || value.updatedAt > merged[key].updatedAt) merged[key] = value;
  }
  return merged;
}

/**
 * Fold a browser's library into an account's. The newest version of each record
 * wins. Collections with the same name become one, keeping every title.
 */
export function mergeLibraries(account: Library, browser: Library): Library {
  const collections = [...account.collections];
  for (const incoming of browser.collections) {
    const index = collections.findIndex(
      (c) => c.id === incoming.id || sameName(c.name, incoming.name),
    );
    if (index === -1) {
      collections.push(incoming);
      continue;
    }
    const current = collections[index];
    const known = new Set(current.items.map((item) => item.id));
    const added = incoming.items.filter((item) => !known.has(item.id));
    if (added.length > 0) {
      collections[index] = {
        ...current,
        items: [...current.items, ...added],
        updatedAt: Math.max(current.updatedAt, incoming.updatedAt),
      };
    }
  }
  return {
    entries: newest(account.entries, browser.entries),
    progress: newest(account.progress, browser.progress),
    collections,
  };
}

export interface LibraryChanges {
  entries: LibraryEntry[];
  removedEntries: number[];
  progress: EpisodeProgress[];
  removedProgress: EpisodeProgress[];
  /** The whole history was cleared, which is one request instead of many. */
  progressCleared: boolean;
  collections: Collection[];
  removedCollections: string[];
}

/** What has to be written to turn `before` into `after`. */
export function diffLibrary(before: Library, after: Library): LibraryChanges {
  const changed = <T>(a: Record<string, T>, b: Record<string, T>) =>
    a === b ? [] : Object.keys(b).filter((k) => a[k] !== b[k]).map((k) => b[k]);
  const removed = <T>(a: Record<string, T>, b: Record<string, T>) =>
    a === b ? [] : Object.keys(a).filter((k) => !(k in b)).map((k) => a[k]);

  const removedProgress = removed(before.progress, after.progress);
  const kept = new Set(after.collections.map((c) => c.id));
  return {
    entries: changed(before.entries, after.entries),
    removedEntries: removed(before.entries, after.entries).map((e) => e.anime.id),
    progress: changed(before.progress, after.progress),
    removedProgress,
    progressCleared:
      removedProgress.length > 1 && Object.keys(after.progress).length === 0,
    collections: after.collections.filter((c) => !before.collections.includes(c)),
    removedCollections: before.collections.filter((c) => !kept.has(c.id)).map((c) => c.id),
  };
}

// Reading saved data --------------------------------------------------------------
// Browser storage can be edited or out of date, so nothing in it is trusted.

type Unknown = Record<string, unknown>;
const isObject = (value: unknown): value is Unknown =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const num = (value: unknown, fallback = 0) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : fallback;
const str = (value: unknown) => (typeof value === "string" ? value : null);

const STATUSES: readonly string[] = [
  "watching",
  "completed",
  "planning",
  "on_hold",
  "dropped",
] satisfies WatchStatus[];

const MEDIA_STATUSES: readonly string[] = [
  "airing",
  "finished",
  "upcoming",
  "cancelled",
  "hiatus",
] satisfies MediaStatus[];

const parseEpisodeNumber = (value: unknown) => {
  const episode = num(value);
  return Number.isInteger(episode) && episode >= 1 && episode <= MAX_EPISODES ? episode : null;
};

function parseNext(value: unknown): AnimeRef["nextAiringEpisode"] {
  if (!isObject(value)) return null;
  const episode = parseEpisodeNumber(value.episode);
  const airingAt = num(value.airingAt);
  return episode && airingAt ? { episode, airingAt } : null;
}

/** Only our own artwork host: the address goes to the image optimizer. */
/**
 * Covers saved before December 2026 point at AniList, which this site doesn't use
 * any more. They are left out until the title's details are refreshed.
 */
const parseCover = (value: unknown) => artwork(str(value));

const parseColor = (value: unknown) => {
  const color = str(value);
  return color && /^#[0-9a-f]{3,8}$/i.test(color) ? color : null;
};

export function parseRef(value: unknown): AnimeRef | null {
  if (!isObject(value)) return null;
  const id = num(value.id);
  const title = str(value.title);
  if (!Number.isInteger(id) || id <= 0 || !title) return null;
  // Until 22 December 2026 a record had a single one, under the other name.
  const fallbackCovers = artworkSources(
    (Array.isArray(value.fallbackCovers) ? value.fallbackCovers : [value.fallbackCover]).map(str),
  ).slice(0, FALLBACK_COVERS);
  return {
    id,
    title,
    cover: parseCover(value.cover),
    ...(fallbackCovers.length > 0 ? { fallbackCovers } : {}),
    color: parseColor(value.color),
    episodes: parseEpisodeNumber(value.episodes),
    format: (str(value.format) as AnimeRef["format"] | null) ?? "unknown",
    // Left out when unknown, which is different from "no next episode".
    ...(MEDIA_STATUSES.includes(value.status as string)
      ? {
          status: value.status as MediaStatus,
          nextAiringEpisode: parseNext(value.nextAiringEpisode),
        }
      : {}),
  };
}

const values = (value: unknown): Unknown[] =>
  (Array.isArray(value) ? value : isObject(value) ? Object.values(value) : []).filter(
    isObject,
  );

export function parseLibrary(value: unknown): Library {
  const library = emptyLibrary();
  if (!isObject(value)) return library;

  for (const item of values(value.entries)) {
    const anime = parseRef(item.anime);
    if (!anime) continue;
    library.entries[anime.id] = {
      anime,
      status: STATUSES.includes(item.status as string)
        ? (item.status as WatchStatus)
        : null,
      favorite: item.favorite === true,
      updatedAt: num(item.updatedAt),
    };
  }
  for (const item of values(value.progress)) {
    const anime = parseRef(item.anime);
    const episode = parseEpisodeNumber(item.episode);
    if (!anime || !episode) continue;
    library.progress[progressKey(anime.id, episode)] = {
      anime,
      episode,
      position: num(item.position),
      duration: num(item.duration),
      completed: item.completed === true,
      updatedAt: num(item.updatedAt),
    };
  }
  for (const item of values(value.collections)) {
    const id = str(item.id);
    const name = cleanCollectionName(str(item.name) ?? "");
    if (!id || !name) continue;
    library.collections.push({
      id,
      name,
      items: values(item.items).flatMap((ref) => parseRef(ref) ?? []),
      updatedAt: num(item.updatedAt),
    });
  }
  return library;
}

export function parsePreferences(value: unknown): Preferences {
  if (!isObject(value)) return DEFAULT_PREFERENCES;
  return {
    autoplayNext:
      typeof value.autoplayNext === "boolean"
        ? value.autoplayNext
        : DEFAULT_PREFERENCES.autoplayNext,
    playbackRate: PLAYBACK_RATES.includes(value.playbackRate as number)
      ? (value.playbackRate as number)
      : DEFAULT_PREFERENCES.playbackRate,
    audioLanguage:
      typeof value.audioLanguage === "string" && /^[a-z]{2,3}(-[a-z0-9]{1,8})*$/i.test(value.audioLanguage)
        ? value.audioLanguage
        : null,
  };
}
