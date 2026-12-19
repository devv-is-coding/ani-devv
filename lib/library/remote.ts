import type { SupabaseClient } from "@supabase/supabase-js";

import type {
  CollectionRow,
  Database,
  LibraryEntryRow,
  SaveAnswer,
  WatchProgressRow,
} from "@/lib/supabase/types";

import { parseLibrary, parsePreferences, progressKey } from "./logic";
import { halve, requestSize, splitRequest, type SaveReply, type SaveRequest, type Snapshot } from "./sync";
import type { Preferences } from "./types";

/** Reading and writing a member's library in Supabase. */

type Client = SupabaseClient<Database>;

/** The API returns at most 1000 rows per request. */
const PAGE = 1000;

interface Failure {
  message: string;
  code?: string;
}

/** `refused` means the database will never take it, so trying again is pointless. */
export class RemoteError extends Error {
  readonly refused: boolean;

  constructor({ message, code = "" }: Failure) {
    super(code ? `${code}: ${message}` : message);
    this.name = "RemoteError";
    // Postgres classes for a bad value (22) and a broken constraint (23).
    this.refused = /^2[23]\w{3}$/.test(code);
  }
}

async function readAll<Row>(
  page: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: Failure | null }>,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error) throw new RemoteError(error);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

const toEntry = (row: LibraryEntryRow) => ({
  anime: row.anime,
  status: row.status,
  favorite: row.favorite,
  updatedAt: Date.parse(row.updated_at),
});

const toProgress = (row: WatchProgressRow) => ({
  anime: row.anime,
  episode: row.episode,
  position: row.position_seconds,
  duration: row.duration_seconds,
  completed: row.completed,
  updatedAt: Date.parse(row.updated_at),
});

export interface RemoteAccount {
  displayName: string;
  preferences: Preferences;
  snapshot: Snapshot;
}

export async function loadAccount(client: Client, userId: string): Promise<RemoteAccount> {
  const [profile, entries, progress, collections, items] = await Promise.all([
    client.from("profiles").select("*").eq("id", userId).single(),
    readAll((from, to) =>
      client.from("library_entries").select("*").order("anime_id").range(from, to),
    ),
    readAll((from, to) =>
      client
        .from("watch_progress")
        .select("*")
        .order("anime_id")
        .order("episode")
        .range(from, to),
    ),
    readAll((from, to) => client.from("collections").select("*").order("id").range(from, to)),
    readAll((from, to) =>
      client
        .from("collection_items")
        .select("*")
        .order("collection_id")
        .order("added_at")
        .order("anime_id")
        .range(from, to),
    ),
  ]);
  if (profile.error) throw new RemoteError(profile.error);

  const titles = new Map<string, typeof items>();
  for (const item of items) {
    const list = titles.get(item.collection_id);
    if (list) list.push(item);
    else titles.set(item.collection_id, [item]);
  }
  return {
    displayName: profile.data.display_name,
    preferences: parsePreferences(profile.data.preferences),
    snapshot: {
      library: parseLibrary({
        entries: entries.map(toEntry),
        progress: progress.map(toProgress),
        collections: collections.map((row) => ({
          id: row.id,
          name: row.name,
          items: (titles.get(row.id) ?? []).map((item) => item.anime),
          updatedAt: Date.parse(row.updated_at),
        })),
      }),
      versions: {
        entries: Object.fromEntries(entries.map((row) => [row.anime_id, row.version])),
        progress: Object.fromEntries(
          progress.map((row) => [progressKey(row.anime_id, row.episode), row.version]),
        ),
        collections: Object.fromEntries(collections.map((row) => [row.id, row.version])),
      },
    },
  };
}

function readAnswer(answer: SaveAnswer): SaveReply {
  const entry = (row: LibraryEntryRow) =>
    parseLibrary({ entries: [toEntry(row)] }).entries[row.anime_id] ?? null;
  const progress = (row: WatchProgressRow) =>
    parseLibrary({ progress: [toProgress(row)] }).progress[progressKey(row.anime_id, row.episode)] ??
    null;
  const collection = (row: CollectionRow | null) => ({
    version: row?.version ?? 0,
    name: row?.name ?? null,
  });
  return {
    savedEntries: answer.entries.saved.map((s) => ({ key: String(s.anime_id), version: s.version })),
    savedProgress: answer.progress.saved.map((s) => ({
      key: progressKey(s.anime_id, s.episode),
      version: s.version,
    })),
    savedCollections: answer.collections.saved.map((s) => ({ key: s.id, version: s.version })),
    staleEntries: answer.entries.stale.map(({ anime_id, current }) => ({
      key: String(anime_id),
      version: current?.version ?? 0,
      current: current && entry(current),
    })),
    staleProgress: answer.progress.stale.map(({ anime_id, episode, current }) => ({
      key: progressKey(anime_id, episode),
      version: current?.version ?? 0,
      current: current && progress(current),
    })),
    staleCollections: answer.collections.stale.map(({ id, current }) => ({
      key: id,
      ...collection(current),
    })),
    missingCollections: answer.missing_collections,
  };
}

/**
 * Saves a request. Throws when it may work later, in which case sending all of it
 * again is safe. Changes the database won't ever take come back in `refused`.
 */
export async function saveLibrary(
  client: Client,
  request: SaveRequest,
): Promise<{ reply: SaveReply; refused: SaveRequest[] }> {
  const replies: SaveReply[] = [];
  const refused: SaveRequest[] = [];

  async function send(changes: SaveRequest): Promise<void> {
    const { data, error } = await client.rpc("save_library", { changes });
    if (!error) {
      replies.push(readAnswer(data));
      return;
    }
    const failure = new RemoteError(error);
    if (!failure.refused) throw failure;
    if (requestSize(changes) <= 1) {
      refused.push(changes);
      return;
    }
    // One bad change must not hold back the others.
    for (const half of halve(changes)) if (requestSize(half) > 0) await send(half);
  }
  for (const part of splitRequest(request)) await send(part);

  const all = <K extends keyof SaveReply>(key: K) =>
    replies.flatMap((reply) => reply[key] as unknown[]) as SaveReply[K];
  return {
    refused,
    reply: {
      savedEntries: all("savedEntries"),
      savedProgress: all("savedProgress"),
      savedCollections: all("savedCollections"),
      staleEntries: all("staleEntries"),
      staleProgress: all("staleProgress"),
      staleCollections: all("staleCollections"),
      missingCollections: all("missingCollections"),
    },
  };
}

export async function savePreferences(client: Client, userId: string, preferences: Preferences) {
  const { error } = await client.from("profiles").update({ preferences }).eq("id", userId);
  if (error) throw new RemoteError(error);
}
