import Link from "next/link";
import type { ReactNode } from "react";

import { Poster } from "@/components/anime/anime-card";
import { refCovers } from "@/lib/anime/artwork";
import { formatLabel } from "@/lib/format";
import type { AnimeRef } from "@/lib/library/types";

import { SaveButton } from "./save-button";

/** A poster card drawn from a saved record, which holds less than a catalogue one. */
export function PosterGridItem({
  anime,
  note,
  showStatus = true,
}: {
  anime: AnimeRef;
  note?: ReactNode;
  /** Off on My List, where the page already groups titles by status. */
  showStatus?: boolean;
}) {
  return (
    <article
      className="group relative"
      style={anime.color ? ({ "--accent": anime.color } as React.CSSProperties) : undefined}
    >
      <Link href={`/anime/${anime.id}`} className="block">
        <Poster
          sources={refCovers(anime)}
          sizes="(max-width: 640px) 45vw, 200px"
        />
        <h3 className="mt-2 line-clamp-2 text-sm font-semibold leading-snug group-hover:text-sakura-400">
          {anime.title}
        </h3>
        <p className="mt-0.5 text-xs text-fg-subtle">
          {note ??
            [formatLabel(anime.format), anime.episodes ? `${anime.episodes} ep${anime.episodes === 1 ? "" : "s"}` : ""]
              .filter((part) => part && part !== "—")
              .join(" · ")}
        </p>
      </Link>
      {showStatus ? <SaveButton anime={anime} /> : null}
    </article>
  );
}
