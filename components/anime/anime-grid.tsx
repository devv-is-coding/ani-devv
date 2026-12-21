import Link from "next/link";
import type { ReactNode } from "react";

import { Rail } from "@/components/ui/rail";
import type { AnimeSummary } from "@/lib/anime/types";
import { displayTitle, metaLine, scoreOutOfTen } from "@/lib/format";

import { AnimeCard, AnimeCardSkeleton, Poster, accentStyle } from "./anime-card";

const GRID =
  "grid grid-cols-2 gap-x-3.5 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6";
const RAIL_ITEM = "w-36 sm:w-44";

export function AnimeGrid({
  items,
  preloadCount = 0,
}: {
  items: AnimeSummary[];
  /** Cards above the fold get eager loading. */
  preloadCount?: number;
}) {
  return (
    <ul className={GRID}>
      {items.map((anime, i) => (
        <li key={anime.id}>
          <AnimeCard anime={anime} preload={i < preloadCount} />
        </li>
      ))}
    </ul>
  );
}

export function AnimeGridSkeleton({ count = 12 }: { count?: number }) {
  return (
    <div className={GRID}>
      {Array.from({ length: count }, (_, i) => (
        <AnimeCardSkeleton key={i} />
      ))}
    </div>
  );
}

/** The first title large, the rest around it. Needs nine titles to fill the block. */
export function LeadGrid({ items }: { items: AnimeSummary[] }) {
  return (
    <ul className="grid grid-cols-2 gap-x-3.5 gap-y-7 sm:grid-cols-4 lg:grid-cols-6">
      {items.map((anime, i) => (
        <li key={anime.id} className={i === 0 ? "col-span-2 row-span-2" : ""}>
          <AnimeCard
            anime={anime}
            sizes={
              i === 0
                ? "(max-width: 640px) 92vw, (max-width: 1024px) 50vw, 460px"
                : undefined
            }
          />
        </li>
      ))}
    </ul>
  );
}

/** Horizontally scrolling variant for secondary sections. */
export function AnimeRail({
  label,
  items,
  note,
}: {
  label: string;
  items: AnimeSummary[];
  note?: (anime: AnimeSummary) => ReactNode;
}) {
  return (
    <Rail label={label}>
      {items.map((anime) => (
        <li key={anime.id} className={RAIL_ITEM}>
          <AnimeCard anime={anime} sizes="176px" note={note?.(anime)} />
        </li>
      ))}
    </Rail>
  );
}

/** The same rail with each title's position beside its poster. */
export function RankedRail({ label, items }: { label: string; items: AnimeSummary[] }) {
  return (
    <Rail label={label}>
      {items.map((anime, i) => (
        <li key={anime.id} className="flex w-52 sm:w-60">
          <span
            aria-hidden="true"
            className="w-16 shrink-0 pt-1 text-right font-display text-7xl font-extrabold leading-none tracking-tighter text-ink-600 sm:w-18"
          >
            {i + 1}
          </span>
          <div className="ml-2 min-w-0 grow">
            <AnimeCard anime={anime} sizes="176px" />
          </div>
        </li>
      ))}
    </Rail>
  );
}

export function AnimeRailSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="rail">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={RAIL_ITEM}>
          <AnimeCardSkeleton />
        </div>
      ))}
    </div>
  );
}

/** A dense list, for scanning names instead of artwork. */
export function AnimeIndex({ items }: { items: AnimeSummary[] }) {
  return (
    <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((anime) => {
        const score = scoreOutOfTen(anime.averageScore);
        return (
          <li key={anime.id} className="border-t border-ink-800">
            <Link
              href={`/anime/${anime.id}`}
              className="group flex items-center gap-3 py-2.5"
              style={accentStyle(anime.coverImage.color)}
            >
              <Poster
                src={anime.coverImage.extraLarge ?? anime.coverImage.large}
                fallbackSrc={anime.coverImage.large}
                sizes="48px"
                small
                className="w-12 shrink-0"
              />
              <span className="min-w-0 grow">
                <span className="line-clamp-2 text-sm font-semibold leading-snug group-hover:text-sakura-400">
                  {displayTitle(anime.title)}
                </span>
                <span className="line-clamp-1 text-xs text-fg-subtle">{metaLine(anime)}</span>
              </span>
              {score ? (
                <span className="shrink-0 text-sm font-semibold tabular-nums text-warn">
                  {score}
                  <span className="sr-only"> out of 10</span>
                </span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
