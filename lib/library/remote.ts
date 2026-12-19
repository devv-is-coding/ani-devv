import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/supabase/types";

import { parseLibrary, parsePreferences, type LibraryChanges } from "./logic";
import type { Library, Preferences } from "./types";

/** Reading and writing a member's library in Supabase. */

type Client = SupabaseClient<Database>;

/** The API returns at most 1000 rows per request. */
const PAGE = 1000;
const BATCH = 500;

const iso = (ms: number) => new Date(ms).toISOString();

async function readAll<Row>(
  page: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: Row[] | null; error: { message: string } | null }>,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

export interface RemoteAccount {
  displayName: string;
  preferences: Preferences;
  library: Library;
}

export async function loadAccount(
  client: Client,
  userId: string,
): Promise<RemoteAccount> {
  const [profile, entries, progress, collections] = await Promise.all([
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
    readAll((from, to) =>
      client.from("collections").select("*").order("id").range(from, to),
    ),
  ]);
  if (profile.error) throw new Error(profile.error.message);

  return {
    displayName: profile.data.display_name,
    preferences: parsePreferences(profile.data.preferences),
    library: parseLibrary({
      entries: entries.map((row) => ({
        anime: row.anime,
        status: row.status,
        favorite: row.favorite,
        updatedAt: Date.parse(row.updated_at),
      })),
      progress: progress.map((row) => ({
        anime: row.anime,
        episode: row.episode,
        position: row.position_seconds,
        duration: row.duration_seconds,
        completed: row.completed,
        updatedAt: Date.parse(row.updated_at),
      })),
      collections: collections.map((row) => ({
        id: row.id,
        name: row.name,
        items: row.items,
        updatedAt: Date.parse(row.updated_at),
      })),
    }),
  };
}

const batches = <T>(items: T[]): T[][] =>
  Array.from({ length: Math.ceil(items.length / BATCH) }, (_, i) =>
    items.slice(i * BATCH, (i + 1) * BATCH),
  );

export async function saveChanges(
  client: Client,
  userId: string,
  changes: LibraryChanges,
): Promise<void> {
  const check = ({ error }: { error: { message: string } | null }) => {
    if (error) throw new Error(error.message);
  };

  for (const batch of batches(changes.entries)) {
    check(
      await client.from("library_entries").upsert(
        batch.map((e) => ({
          user_id: userId,
          anime_id: e.anime.id,
          status: e.status,
          favorite: e.favorite,
          anime: e.anime,
          updated_at: iso(e.updatedAt),
        })),
      ),
    );
  }
  for (const batch of batches(changes.progress)) {
    check(
      await client.from("watch_progress").upsert(
        batch.map((p) => ({
          user_id: userId,
          anime_id: p.anime.id,
          episode: p.episode,
          position_seconds: p.position,
          duration_seconds: p.duration,
          completed: p.completed,
          anime: p.anime,
          updated_at: iso(p.updatedAt),
        })),
      ),
    );
  }
  for (const batch of batches(changes.collections)) {
    check(
      await client.from("collections").upsert(
        batch.map((c) => ({
          id: c.id,
          user_id: userId,
          name: c.name,
          items: c.items,
          updated_at: iso(c.updatedAt),
        })),
      ),
    );
  }

  // Every delete names the user. Row level security already limits it to their
  // own rows, so this is a second guard.
  if (changes.removedEntries.length > 0) {
    check(
      await client
        .from("library_entries")
        .delete()
        .eq("user_id", userId)
        .in("anime_id", changes.removedEntries),
    );
  }
  if (changes.progressCleared) {
    check(await client.from("watch_progress").delete().eq("user_id", userId));
  } else {
    for (const { anime, episode } of changes.removedProgress) {
      check(
        await client
          .from("watch_progress")
          .delete()
          .eq("user_id", userId)
          .eq("anime_id", anime.id)
          .eq("episode", episode),
      );
    }
  }
  if (changes.removedCollections.length > 0) {
    check(
      await client
        .from("collections")
        .delete()
        .eq("user_id", userId)
        .in("id", changes.removedCollections),
    );
  }
}
