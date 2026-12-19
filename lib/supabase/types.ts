import type { SaveRequest } from "@/lib/library/sync";
import type { AnimeRef, WatchStatus } from "@/lib/library/types";

/** Mirrors supabase/migrations. Change them together. */

export type ProfileRow = {
  id: string;
  display_name: string;
  preferences: unknown;
  created_at: string;
};

export type StreamSourceRow = {
  id: string;
  anime_id: number;
  anime_title: string;
  episode: number;
  label: string;
  kind: "hls" | "mp4";
  audio: "sub" | "dub" | null;
  url: string;
  subtitles: unknown;
  intro_start: number | null;
  intro_end: number | null;
  outro_start: number | null;
  outro_end: number | null;
  enabled: boolean;
  created_at: string;
};

export type LibraryEntryRow = {
  user_id: string;
  anime_id: number;
  status: WatchStatus | null;
  favorite: boolean;
  anime: AnimeRef;
  updated_at: string;
  version: number;
};

export type WatchProgressRow = {
  user_id: string;
  anime_id: number;
  episode: number;
  position_seconds: number;
  duration_seconds: number;
  completed: boolean;
  anime: AnimeRef;
  updated_at: string;
  version: number;
};

export type CollectionRow = {
  id: string;
  user_id: string;
  name: string;
  updated_at: string;
  version: number;
};

export type CollectionItemRow = {
  collection_id: string;
  user_id: string;
  anime_id: number;
  anime: AnimeRef;
  added_at: string;
};

interface Outcome<Key, Row> {
  saved: Array<Key & { version: number }>;
  /** Based on an older version. `current` is null when the record is gone. */
  stale: Array<Key & { current: Row | null }>;
}

/** What `save_library` returns. */
export type SaveAnswer = {
  entries: Outcome<{ anime_id: number }, LibraryEntryRow>;
  progress: Outcome<{ anime_id: number; episode: number }, WatchProgressRow>;
  collections: Outcome<{ id: string }, CollectionRow>;
  missing_collections: string[];
};

type Table<Row, Insert = Partial<Row>> = {
  Row: Row;
  Insert: Insert;
  Update: Partial<Row>;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      profiles: Table<ProfileRow>;
      stream_sources: Table<StreamSourceRow>;
      library_entries: Table<LibraryEntryRow>;
      watch_progress: Table<WatchProgressRow>;
      collections: Table<CollectionRow>;
      collection_items: Table<CollectionItemRow>;
    };
    Views: Record<never, never>;
    Functions: {
      delete_my_account: { Args: Record<never, never>; Returns: undefined };
      save_library: { Args: { changes: SaveRequest }; Returns: SaveAnswer };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};
