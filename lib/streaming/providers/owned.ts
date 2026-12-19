import { cacheLife, cacheTag } from "next/cache";

import { recordOk } from "@/lib/monitoring/metrics";
import { publicClient } from "@/lib/supabase/public";
import type { StreamSourceRow } from "@/lib/supabase/types";

import type {
  EpisodeProvider,
  FileSource,
  SkipRange,
  StreamProvider,
  SubtitleTrack,
} from "../types";

/**
 * Streams the site owner holds the rights to, from the `stream_sources` table.
 * Without Supabase this provider simply has nothing.
 */
type Row = Pick<
  StreamSourceRow,
  | "id" | "episode" | "label" | "kind" | "audio" | "url" | "subtitles"
  | "intro_start" | "intro_end" | "outro_start" | "outro_end"
>;

async function rowsFor(animeId: number): Promise<Row[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(`streams:${animeId}`);

  const supabase = publicClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("stream_sources")
    .select(
      "id, episode, label, kind, audio, url, subtitles, intro_start, intro_end, outro_start, outro_end",
    )
    .eq("anime_id", animeId)
    .order("episode")
    .order("created_at")
    .order("label");
  if (error) throw new Error(`stream_sources: ${error.message}`);
  recordOk("database");
  return data;
}

/** The column is free-form JSON, so keep only well-formed tracks. */
export function parseSubtitles(value: unknown): SubtitleTrack[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    const track = item as Partial<SubtitleTrack> | null;
    return typeof track?.url === "string" &&
      track.url.startsWith("https://") &&
      typeof track.language === "string" &&
      typeof track.label === "string"
      ? [{ url: track.url, language: track.language, label: track.label }]
      : [];
  });
}

/** Both ends are needed, in the right order. Half a range could skip the episode. */
export function parseSkips(
  row: Pick<Row, "intro_start" | "intro_end" | "outro_start" | "outro_end">,
): SkipRange[] {
  const range = (kind: SkipRange["kind"], from: number | null, to: number | null) =>
    from !== null && to !== null && from >= 0 && to > from ? [{ kind, from, to }] : [];
  return [
    ...range("intro", row.intro_start, row.intro_end),
    ...range("outro", row.outro_start, row.outro_end),
  ];
}

export const ownedStreams: StreamProvider & EpisodeProvider = {
  id: "owned",

  async listEpisodes(anime) {
    const rows = await rowsFor(anime.id);
    return [...new Set(rows.map((row) => row.episode))].map((number) => ({
      number,
      title: null,
      audio: [
        ...new Set(
          rows.flatMap((row) =>
            row.episode === number && row.audio ? [row.audio] : [],
          ),
        ),
      ],
    }));
  },

  async getSources(anime, episode) {
    const rows = await rowsFor(anime.id);
    return rows
      .filter((row) => row.episode === episode)
      .map(
        (row): FileSource => ({
          id: `owned:${row.id}`,
          provider: "owned",
          label: row.label,
          kind: row.kind,
          url: row.url,
          subtitles: parseSubtitles(row.subtitles),
          audio: row.audio ?? undefined,
          skips: parseSkips(row),
        }),
      );
  },
};
