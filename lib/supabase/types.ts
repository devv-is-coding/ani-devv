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
};

export type CollectionRow = {
  id: string;
  user_id: string;
  name: string;
  items: AnimeRef[];
  updated_at: string;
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
    };
    Views: Record<never, never>;
    Functions: {
      delete_my_account: { Args: Record<never, never>; Returns: undefined };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};
