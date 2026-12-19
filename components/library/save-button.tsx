"use client";

import { Icon } from "@/components/ui/icon";
import { toast } from "@/components/ui/toast";
import { STATUS_LABELS } from "@/lib/library/labels";
import { setStatus } from "@/lib/library/logic";
import { updateLibrary, useLibraryState } from "@/lib/library/store";
import type { AnimeRef } from "@/lib/library/types";

/**
 * One tap to plan a title, on a poster. Titles that are already further along
 * show their status instead, so a stray tap can't lose it.
 */
export function SaveButton({ anime }: { anime: AnimeRef }) {
  const status = useLibraryState((s) => s.library.entries[anime.id]?.status ?? null);
  const ready = useLibraryState((s) => s.phase === "ready");
  const guest = useLibraryState((s) => s.member === null);

  if (status && status !== "planning") {
    return (
      <span className="pointer-events-none absolute right-1.5 top-1.5 rounded-sm bg-ink-950/90 px-1.5 py-0.5 text-xs font-semibold text-sakura-400">
        {STATUS_LABELS[status]}
      </span>
    );
  }

  const saved = status === "planning";
  return (
    <button
      type="button"
      disabled={!ready}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${anime.title} from My List` : `Save ${anime.title} to My List`}
      onClick={() => {
        updateLibrary((library, now) =>
          setStatus(library, anime, saved ? null : "planning", now),
        );
        toast(
          saved
            ? "Removed from My List."
            : guest
              ? "Saved in this browser. Sign in to open My List."
              : "Saved to My List as Plan to watch.",
        );
      }}
      className={`absolute right-0 top-0 grid size-11 place-items-center transition-opacity ${
        saved
          ? "text-sakura-400"
          : "text-fg pointer-fine:opacity-0 pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:opacity-100"
      }`}
    >
      <span className="grid size-8 place-items-center rounded-card bg-ink-950/90">
        <Icon name="bookmark" className="size-4.5" filled={saved} />
      </span>
    </button>
  );
}
