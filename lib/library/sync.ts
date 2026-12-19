import { diffLibrary, parseLibrary } from "./logic";
import type { AnimeRef, Collection, EpisodeProgress, Library, LibraryEntry } from "./types";

/**
 * Combining one member's changes from several devices. Pure functions.
 *
 * Three libraries are involved: `base`, what the account held when this device
 * last looked; `mine`, what this device shows now; and `theirs`, what the account
 * holds now. A record that differs between `base` and `mine` was changed here. One
 * that differs between `base` and `theirs` was changed somewhere else.
 */

/** The version the account gave each record. A record without one is new. */
export interface Versions {
  entries: Record<string, number>;
  progress: Record<string, number>;
  collections: Record<string, number>;
}

/** A library as the account holds it. */
export interface Snapshot {
  library: Library;
  versions: Versions;
}

export const noVersions = (): Versions => ({ entries: {}, progress: {}, collections: {} });

// Changes to send ------------------------------------------------------------------

interface Change {
  version: number;
  removed?: true;
}

/** The argument of the `save_library` function in the database. */
export interface SaveRequest {
  entries: Array<
    Change & {
      anime_id: number;
      status?: string | null;
      favorite?: boolean;
      anime?: AnimeRef;
      updated_at?: string;
    }
  >;
  progress: Array<
    Change & {
      anime_id: number;
      episode: number;
      position_seconds?: number;
      duration_seconds?: number;
      completed?: boolean;
      anime?: AnimeRef;
      updated_at?: string;
    }
  >;
  collections: Array<Change & { id: string; name?: string; updated_at?: string }>;
  items_added: Array<{ collection_id: string; anime_id: number; anime: AnimeRef; added_at: string }>;
  items_removed: Array<{ collection_id: string; anime_id: number }>;
  clear_progress: boolean;
}

const iso = (ms: number) => new Date(ms).toISOString();
const keyOf = (p: { anime: AnimeRef; episode: number }) => `${p.anime.id}:${p.episode}`;

/** What turns `base` into `mine`. Null when they are the same. */
export function buildRequest(base: Snapshot, mine: Library): SaveRequest | null {
  const changes = diffLibrary(base.library, mine);
  const { versions } = base;
  const before = new Map(base.library.collections.map((c) => [c.id, c]));
  const request: SaveRequest = {
    entries: [
      ...changes.entries.map((e) => ({
        anime_id: e.anime.id,
        version: versions.entries[e.anime.id] ?? 0,
        status: e.status,
        favorite: e.favorite,
        anime: e.anime,
        updated_at: iso(e.updatedAt),
      })),
      ...changes.removedEntries.map((id) => ({
        anime_id: id,
        version: versions.entries[id] ?? 0,
        removed: true as const,
      })),
    ],
    progress: [
      ...changes.progress.map((p) => ({
        anime_id: p.anime.id,
        episode: p.episode,
        version: versions.progress[keyOf(p)] ?? 0,
        position_seconds: p.position,
        duration_seconds: p.duration,
        completed: p.completed,
        anime: p.anime,
        updated_at: iso(p.updatedAt),
      })),
      ...(changes.progressCleared ? [] : changes.removedProgress).map((p) => ({
        anime_id: p.anime.id,
        episode: p.episode,
        version: versions.progress[keyOf(p)] ?? 0,
        removed: true as const,
      })),
    ],
    collections: [
      ...changes.collections
        .filter((c) => before.get(c.id)?.name !== c.name)
        .map((c) => ({
          id: c.id,
          version: versions.collections[c.id] ?? 0,
          name: c.name,
          updated_at: iso(c.updatedAt),
        })),
      ...changes.removedCollections.map((id) => ({
        id,
        version: versions.collections[id] ?? 0,
        removed: true as const,
      })),
    ],
    items_added: changes.collections.flatMap((c) => {
      const known = ids(before.get(c.id));
      return c.items
        .filter((anime) => !known.has(anime.id))
        .map((anime, i) => ({
          collection_id: c.id,
          anime_id: anime.id,
          anime,
          // A millisecond apart, so they come back in the same order.
          added_at: iso(c.updatedAt + i),
        }));
    }),
    items_removed: changes.collections.flatMap((c) => {
      const kept = ids(c);
      return (before.get(c.id)?.items ?? [])
        .filter((anime) => !kept.has(anime.id))
        .map((anime) => ({ collection_id: c.id, anime_id: anime.id }));
    }),
    clear_progress: changes.progressCleared,
  };
  return requestSize(request) > 0 ? request : null;
}

const ids = (collection: Collection | undefined) =>
  new Set((collection?.items ?? []).map((anime) => anime.id));

/** The database takes this many changes of one kind at a time. */
export const MAX_CHANGES = 500;

/** Splits a large request. Collections come first, before the titles in them. */
export function splitRequest(request: SaveRequest): SaveRequest[] {
  const longest = Math.max(
    1,
    request.entries.length,
    request.progress.length,
    request.collections.length,
    request.items_added.length,
    request.items_removed.length,
  );
  return Array.from({ length: Math.ceil(longest / MAX_CHANGES) }, (_, i) => {
    const part = <T>(list: T[]) => list.slice(i * MAX_CHANGES, (i + 1) * MAX_CHANGES);
    return {
      entries: part(request.entries),
      progress: part(request.progress),
      collections: part(request.collections),
      items_added: part(request.items_added),
      items_removed: part(request.items_removed),
      clear_progress: i === 0 && request.clear_progress,
    };
  });
}

// Combining ------------------------------------------------------------------------

/** A value both sides may have changed. When both did, the account's one stays. */
function pick<T>(base: T, mine: T, theirs: T): { value: T; clash: boolean } {
  if (mine === base || mine === theirs) return { value: theirs, clash: false };
  if (theirs === base) return { value: mine, clash: false };
  return { value: theirs, clash: true };
}

interface Merged<T> {
  record: T | undefined;
  /** Something changed here was dropped for what another device saved. */
  clash: boolean;
}

/** A missing entry counts as one with no status that isn't a favorite. */
export function mergeEntry(
  base: LibraryEntry | undefined,
  mine: LibraryEntry | undefined,
  theirs: LibraryEntry | undefined,
): Merged<LibraryEntry> {
  const status = pick(base?.status ?? null, mine?.status ?? null, theirs?.status ?? null);
  const favorite = pick(
    base?.favorite ?? false,
    mine?.favorite ?? false,
    theirs?.favorite ?? false,
  );
  const clash = status.clash || favorite.clash;
  const source = theirs ?? mine;
  if (!source || (status.value === null && !favorite.value)) return { record: undefined, clash };
  if (theirs && theirs.status === status.value && theirs.favorite === favorite.value) {
    return { record: theirs, clash };
  }
  return {
    record: {
      anime: source.anime,
      status: status.value,
      favorite: favorite.value,
      updatedAt: Math.max(mine?.updatedAt ?? 0, theirs?.updatedAt ?? 0),
    },
    clash,
  };
}

/**
 * An episode watched on any device stays watched, and the latest position wins.
 * Playing beats removing: someone is watching it.
 */
export function mergeProgress(
  _base: EpisodeProgress | undefined,
  mine: EpisodeProgress | undefined,
  theirs: EpisodeProgress | undefined,
): Merged<EpisodeProgress> {
  if (!mine || !theirs) return { record: mine ?? theirs, clash: false };
  const latest = mine.updatedAt > theirs.updatedAt ? mine : theirs;
  const completed = mine.completed || theirs.completed;
  return {
    record: latest.completed === completed ? latest : { ...latest, completed },
    clash: false,
  };
}

/** Titles added or removed on either device stay added or removed. */
export function mergeCollection(
  base: Collection | undefined,
  mine: Collection | undefined,
  theirs: Collection | undefined,
): Merged<Collection> {
  // Deleting a collection was confirmed, on whichever device it happened.
  if (!mine || !theirs) return { record: base ? undefined : (mine ?? theirs), clash: !!mine && !!base };
  const name = pick(base?.name ?? "", mine.name, theirs.name);
  const before = ids(base);
  const here = ids(mine);
  const there = ids(theirs);
  const items = [
    ...theirs.items.filter((anime) => here.has(anime.id) || !before.has(anime.id)),
    ...mine.items.filter((anime) => !there.has(anime.id) && !before.has(anime.id)),
  ];
  const same = name.value === theirs.name && items.length === theirs.items.length;
  return {
    record: same && items.every((anime, i) => anime === theirs.items[i])
      ? theirs
      : { ...theirs, name: name.value, items, updatedAt: Math.max(mine.updatedAt, theirs.updatedAt) },
    clash: name.clash,
  };
}

type Merge<T> = (base: T | undefined, mine: T | undefined, theirs: T | undefined) => Merged<T>;

function rebaseRecords<T>(
  base: Record<string, T>,
  mine: Record<string, T>,
  theirs: Record<string, T>,
  merge: Merge<T>,
): { records: Record<string, T>; clash: boolean } {
  const records: Record<string, T> = {};
  let clash = false;
  for (const key of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    let record: T | undefined;
    if (mine[key] === base[key]) record = theirs[key];
    else if (theirs[key] === base[key]) record = mine[key];
    else {
      const merged = merge(base[key], mine[key], theirs[key]);
      record = merged.record;
      clash ||= merged.clash;
    }
    if (record !== undefined) records[key] = record;
  }
  return { records, clash };
}

const byId = (collections: Collection[]) => Object.fromEntries(collections.map((c) => [c.id, c]));

/**
 * Puts the changes made here on top of what the account holds now. `clash` is
 * true when one of them lost to a change from another device.
 */
export function rebase(
  base: Library,
  mine: Library,
  theirs: Library,
): { library: Library; clash: boolean } {
  const entries = rebaseRecords(base.entries, mine.entries, theirs.entries, mergeEntry);
  const progress = rebaseRecords(base.progress, mine.progress, theirs.progress, mergeProgress);
  const collections = rebaseRecords(
    byId(base.collections),
    byId(mine.collections),
    byId(theirs.collections),
    mergeCollection,
  );
  return {
    library: {
      entries: entries.records,
      progress: progress.records,
      collections: Object.values(collections.records),
    },
    clash: entries.clash || progress.clash || collections.clash,
  };
}

const sameCollection = (a: Collection, b: Collection) =>
  a.name === b.name &&
  a.items.length === b.items.length &&
  a.items.every((anime, i) => anime.id === b.items[i].id);

/**
 * Gives records that didn't change in the account their old identity back, since
 * a fresh copy of the same record would look like a change.
 */
export function keepIdentity(known: Snapshot, fresh: Snapshot): Snapshot {
  const keep = <T>(
    old: Record<string, T>,
    next: Record<string, T>,
    oldVersions: Record<string, number>,
    nextVersions: Record<string, number>,
  ) =>
    Object.fromEntries(
      Object.entries(next).map(([key, record]) => [
        key,
        old[key] !== undefined && oldVersions[key] === nextVersions[key] ? old[key] : record,
      ]),
    );
  const collections = byId(known.library.collections);
  return {
    versions: fresh.versions,
    library: {
      entries: keep(
        known.library.entries,
        fresh.library.entries,
        known.versions.entries,
        fresh.versions.entries,
      ),
      progress: keep(
        known.library.progress,
        fresh.library.progress,
        known.versions.progress,
        fresh.versions.progress,
      ),
      // Their versions only cover the name, so the titles are compared as well.
      collections: fresh.library.collections.map((c) =>
        collections[c.id] && sameCollection(collections[c.id], c) ? collections[c.id] : c,
      ),
    },
  };
}

// After saving ---------------------------------------------------------------------

/** The answer of `save_library`, with records already turned into our own types. */
export interface SaveReply {
  savedEntries: Array<{ key: string; version: number }>;
  savedProgress: Array<{ key: string; version: number }>;
  savedCollections: Array<{ key: string; version: number }>;
  /** Refused, with what the account holds instead. Null when it was deleted. */
  staleEntries: Array<{ key: string; version: number; current: LibraryEntry | null }>;
  staleProgress: Array<{ key: string; version: number; current: EpisodeProgress | null }>;
  staleCollections: Array<{ key: string; version: number; name: string | null }>;
  missingCollections: string[];
}

/**
 * What the account holds after `sent` was saved, and what this device should show.
 * `mine` can already be ahead of `sent`.
 */
export function applyReply(
  base: Snapshot,
  sent: Library,
  mine: Library,
  reply: SaveReply,
): { base: Snapshot; library: Library; clash: boolean } {
  const versions: Versions = {
    entries: { ...base.versions.entries },
    progress: { ...base.versions.progress },
    collections: { ...base.versions.collections },
  };
  const account: Library = {
    entries: { ...sent.entries },
    progress: { ...sent.progress },
    collections: [...sent.collections],
  };
  // What each record looked like before the change that has to be combined again.
  const before: Library = { ...sent, entries: { ...sent.entries }, progress: { ...sent.progress } };

  for (const { key, version } of reply.savedEntries) versions.entries[key] = version;
  for (const { key, version } of reply.savedProgress) versions.progress[key] = version;
  for (const { key, version } of reply.savedCollections) versions.collections[key] = version;

  const revert = <T>(
    field: "entries" | "progress",
    key: string,
    version: number,
    current: T | null,
    old: T | undefined,
  ) => {
    const target = account[field] as Record<string, unknown>;
    const start = before[field] as Record<string, unknown>;
    if (current) {
      target[key] = current;
      versions[field][key] = version;
    } else {
      delete target[key];
      delete versions[field][key];
    }
    if (old === undefined) delete start[key];
    else start[key] = old;
  };
  for (const { key, version, current } of reply.staleEntries) {
    revert("entries", key, version, current, base.library.entries[key]);
  }
  for (const { key, version, current } of reply.staleProgress) {
    revert("progress", key, version, current, base.library.progress[key]);
  }

  const old = byId(base.library.collections);
  const gone = new Set(reply.missingCollections);
  for (const { key, version, name } of reply.staleCollections) {
    if (name === null) gone.add(key);
    else {
      versions.collections[key] = version;
      account.collections = account.collections.map((c) => (c.id === key ? { ...c, name } : c));
      before.collections = before.collections.map((c) =>
        c.id === key && old[key] ? { ...c, name: old[key].name } : c,
      );
    }
  }
  account.collections = account.collections.filter((c) => !gone.has(c.id));
  // A record that is added again starts without a version.
  const keep = (all: Record<string, number>, records: Record<string, unknown>) => {
    for (const key of Object.keys(all)) if (!(key in records)) delete all[key];
  };
  keep(versions.entries, account.entries);
  keep(versions.progress, account.progress);
  keep(versions.collections, byId(account.collections));

  const { library, clash } = rebase(before, mine, account);
  return { base: { library: account, versions }, library, clash: clash || gone.size > 0 };
}

/** How many changes a request holds. */
export const requestSize = (request: SaveRequest): number =>
  request.entries.length +
  request.progress.length +
  request.collections.length +
  request.items_added.length +
  request.items_removed.length +
  Number(request.clear_progress);

/** Cuts a request in two, to find the one change the database won't take. */
export function halve(request: SaveRequest): [SaveRequest, SaveRequest] {
  let left = Math.ceil(requestSize(request) / 2);
  const cut = <T>(list: T[]): [T[], T[]] => {
    const count = Math.min(left, list.length);
    left -= count;
    return [list.slice(0, count), list.slice(count)];
  };
  const clear = request.clear_progress && left > 0;
  if (clear) left--;
  const collections = cut(request.collections);
  const entries = cut(request.entries);
  const progress = cut(request.progress);
  const added = cut(request.items_added);
  const removed = cut(request.items_removed);
  const half = (i: 0 | 1): SaveRequest => ({
    entries: entries[i],
    progress: progress[i],
    collections: collections[i],
    items_added: added[i],
    items_removed: removed[i],
    clear_progress: request.clear_progress && clear === (i === 0),
  });
  return [half(0), half(1)];
}

/** Puts the records of `refused` changes back to what the account holds. */
export function revertRefused(base: Library, mine: Library, refused: SaveRequest[]): Library {
  if (refused.length === 0) return mine;
  const entries = { ...mine.entries };
  const progress = { ...mine.progress };
  const back = <T>(now: Record<string, T>, saved: Record<string, T>, key: string | number) => {
    if (saved[key] === undefined) delete now[key];
    else now[key] = saved[key];
  };
  const touched = new Set<string>();
  for (const request of refused) {
    for (const change of request.entries) back(entries, base.entries, change.anime_id);
    for (const { anime_id, episode } of request.progress) {
      back(progress, base.progress, `${anime_id}:${episode}`);
    }
    for (const { id } of request.collections) touched.add(id);
    for (const item of [...request.items_added, ...request.items_removed]) {
      touched.add(item.collection_id);
    }
  }
  const collections = byId(mine.collections);
  for (const id of touched) back(collections, byId(base.collections), id);
  return { entries, progress, collections: Object.values(collections) };
}

// Changes that couldn't be saved yet ----------------------------------------------------

/** Only the records that differ, small enough to keep in the browser. */
export interface Unsaved {
  base: Snapshot;
  mine: Library;
}

/** Reads `Unsaved` from browser storage. Null when there is nothing usable in it. */
export function parseUnsaved(value: unknown): Unsaved | null {
  const stored = value as { base?: { library?: unknown; versions?: unknown }; mine?: unknown } | null;
  const versions = stored?.base?.versions as Partial<Record<keyof Versions, unknown>> | undefined;
  if (!stored?.mine || !versions) return null;
  const read = (part: unknown): Record<string, number> =>
    Object.fromEntries(
      Object.entries((part ?? {}) as Record<string, unknown>).filter(
        (pair): pair is [string, number] => Number.isSafeInteger(pair[1]),
      ),
    );
  return {
    base: {
      library: parseLibrary(stored.base?.library),
      versions: {
        entries: read(versions.entries),
        progress: read(versions.progress),
        collections: read(versions.collections),
      },
    },
    mine: parseLibrary(stored.mine),
  };
}

/** Puts changes kept in the browser back on top of a library that was just loaded. */
export function replay(
  base: Snapshot,
  library: Library,
  unsaved: Unsaved,
): { library: Library; clash: boolean } {
  // Records that are still the same version must also be the same object, or
  // `rebase` would take them for a change made on another device.
  const before = keepIdentity(base, unsaved.base).library;
  return rebase(before, unsaved.mine, library);
}

export function unsavedChanges(base: Snapshot, mine: Library): Unsaved | null {
  const differing = <T>(a: Record<string, T>, b: Record<string, T>) =>
    [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((key) => a[key] !== b[key]);
  const only = <T>(records: Record<string, T>, keys: string[]) =>
    Object.fromEntries(keys.filter((key) => key in records).map((key) => [key, records[key]]));

  const entries = differing(base.library.entries, mine.entries);
  const progress = differing(base.library.progress, mine.progress);
  const before = byId(base.library.collections);
  const after = byId(mine.collections);
  const collections = differing(before, after);
  if (entries.length + progress.length + collections.length === 0) return null;
  return {
    base: {
      library: {
        entries: only(base.library.entries, entries),
        progress: only(base.library.progress, progress),
        collections: Object.values(only(before, collections)),
      },
      versions: {
        entries: only(base.versions.entries, entries),
        progress: only(base.versions.progress, progress),
        collections: only(base.versions.collections, collections),
      },
    },
    mine: {
      entries: only(mine.entries, entries),
      progress: only(mine.progress, progress),
      collections: Object.values(only(after, collections)),
    },
  };
}
