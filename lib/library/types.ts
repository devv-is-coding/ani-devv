import type { MediaFormat } from "@/lib/anime/types";

export type WatchStatus =
  | "watching"
  | "completed"
  | "planning"
  | "on_hold"
  | "dropped";

/**
 * The few fields a personal list needs. Stored with each record, so showing a
 * library costs no metadata requests.
 */
export interface AnimeRef {
  id: number;
  title: string;
  cover: string | null;
  color: string | null;
  episodes: number | null;
  format: MediaFormat;
}

export interface LibraryEntry {
  anime: AnimeRef;
  /** Null when the title is only a favorite. */
  status: WatchStatus | null;
  favorite: boolean;
  /** Milliseconds. The newest version wins when two libraries merge. */
  updatedAt: number;
}

export interface EpisodeProgress {
  anime: AnimeRef;
  episode: number;
  /** Seconds. Zero for episodes ticked off by hand. */
  position: number;
  duration: number;
  completed: boolean;
  updatedAt: number;
}

export interface Collection {
  id: string;
  name: string;
  items: AnimeRef[];
  updatedAt: number;
}

export interface Library {
  /** Keyed by anime id. */
  entries: Record<string, LibraryEntry>;
  /** Keyed by `progressKey`. */
  progress: Record<string, EpisodeProgress>;
  collections: Collection[];
}

export interface Preferences {
  autoplayNext: boolean;
  playbackRate: number;
}
