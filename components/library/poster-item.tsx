import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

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
        <span className="relative block aspect-2/3 overflow-hidden rounded-card bg-ink-850">
          {anime.cover ? (
            <Image
              src={anime.cover}
              alt=""
              fill
              sizes="(max-width: 640px) 45vw, 200px"
              className="object-cover transition-[filter] duration-200 group-hover:brightness-110"
            />
          ) : null}
          <span className="absolute inset-0 rounded-card ring-1 ring-inset ring-white/10 transition-shadow duration-200 group-hover:ring-2 group-hover:ring-(--accent,var(--color-sakura-500))" />
        </span>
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
