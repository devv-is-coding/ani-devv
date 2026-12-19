import Image from "next/image";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

import { SaveButton } from "@/components/library/save-button";
import type { AnimeSummary } from "@/lib/anime/types";
import { displayTitle, metaLine, scoreOutOfTen, toRef } from "@/lib/format";

export const accentStyle = (color: string | null): CSSProperties | undefined =>
  color ? ({ "--accent": color } as CSSProperties) : undefined;

/** The artwork on its own, with the cover's colour as its hover edge. */
export function Poster({
  src,
  sizes,
  preload = false,
  className = "",
}: {
  src: string | null;
  sizes: string;
  /** Set on the first row only — these are LCP candidates. */
  preload?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`relative block aspect-2/3 overflow-hidden rounded-card bg-ink-850 ${className}`}
    >
      {src ? (
        <Image
          src={src}
          alt=""
          fill
          preload={preload}
          fetchPriority={preload ? "high" : undefined}
          sizes={sizes}
          className="object-cover transition-[filter] duration-200 group-hover:brightness-110"
        />
      ) : (
        <span className="grid h-full place-items-center p-3 text-center text-sm text-fg-subtle">
          No artwork
        </span>
      )}
      <span className="absolute inset-0 rounded-card ring-1 ring-inset ring-white/10 transition-shadow duration-200 group-hover:ring-2 group-hover:ring-(--accent,var(--color-sakura-500))" />
    </span>
  );
}

/** Poster card: artwork, title, one line of facts. */
export function AnimeCard({
  anime,
  preload = false,
  sizes = "(max-width: 640px) 45vw, (max-width: 1024px) 30vw, 220px",
  note,
}: {
  anime: AnimeSummary;
  preload?: boolean;
  sizes?: string;
  /** Replaces the facts line, e.g. with a date. */
  note?: ReactNode;
}) {
  const score = scoreOutOfTen(anime.averageScore);

  return (
    <article className="group relative" style={accentStyle(anime.coverImage.color)}>
      <Link href={`/anime/${anime.id}`} className="block">
        <Poster
          src={anime.coverImage.extraLarge ?? anime.coverImage.large}
          sizes={sizes}
          preload={preload}
        />
        <h3 className="mt-2 line-clamp-2 text-sm font-semibold leading-snug group-hover:text-sakura-400">
          {displayTitle(anime.title)}
        </h3>
        <p className="mt-0.5 line-clamp-1 text-xs text-fg-subtle">
          {score && !note ? (
            <span className="font-semibold tabular-nums text-warn">
              {score}
              <span className="sr-only"> out of 10</span>
              <span aria-hidden="true"> · </span>
            </span>
          ) : null}
          {note ?? metaLine(anime)}
        </p>
      </Link>
      <SaveButton anime={toRef(anime)} />
    </article>
  );
}

/** Matches AnimeCard's geometry so streaming in causes no layout shift. */
export function AnimeCardSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="shimmer aspect-2/3 rounded-card" />
      <div className="shimmer mt-2 h-4 w-11/12 rounded-sm" />
      <div className="shimmer mt-1.5 h-3 w-2/3 rounded-sm" />
    </div>
  );
}
