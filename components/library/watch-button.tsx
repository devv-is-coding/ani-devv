"use client";

import Link from "next/link";

import { button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useNow } from "@/lib/hooks/use-now";
import { lastWatched, nextUp, resumePosition } from "@/lib/library/logic";
import { useLibraryState } from "@/lib/library/store";
import type { AnimeRef } from "@/lib/library/types";

/** The main action for a title: start it, resume it, or go to the next episode. */
export function WatchButton({
  anime,
  size = "md",
}: {
  anime: AnimeRef;
  size?: "md" | "lg";
}) {
  const library = useLibraryState((s) => s.library);
  const next = nextUp(library, anime, useNow(0));
  const episode = next?.episode ?? 1;
  const resuming = resumePosition(next?.progress ?? undefined) > 0;
  const single = anime.episodes === 1;

  const caughtUp = !next && lastWatched(library, anime.id) !== null;
  const label = resuming ? "Resume" : next ? "Continue" : caughtUp ? "Rewatch" : "Watch";
  return (
    <Link href={`/watch/${anime.id}/${episode}`} className={button("primary", size)}>
      <Icon name="play" />
      {label}
      {single ? "" : ` episode ${episode}`}
    </Link>
  );
}
