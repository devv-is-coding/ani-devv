"use client";

import { button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { markWatched, progressKey, removeProgress } from "@/lib/library/logic";
import { updateLibrary, useLibraryState } from "@/lib/library/store";
import type { AnimeRef } from "@/lib/library/types";

/** Tick off one episode, for anything watched on another service. */
export function WatchedButton({ anime, episode }: { anime: AnimeRef; episode: number }) {
  const watched = useLibraryState(
    (s) => s.library.progress[progressKey(anime.id, episode)]?.completed === true,
  );
  const ready = useLibraryState((s) => s.phase === "ready");
  return (
    <button
      type="button"
      disabled={!ready}
      aria-pressed={watched}
      onClick={() =>
        updateLibrary((library, now) =>
          watched
            ? removeProgress(library, anime.id, episode)
            : markWatched(library, anime, [episode], now),
        )
      }
      className={button("secondary")}
    >
      <Icon name="check" className={`size-5 ${watched ? "text-sakura-400" : ""}`} />
      {watched ? "Watched" : "Mark as watched"}
    </button>
  );
}
