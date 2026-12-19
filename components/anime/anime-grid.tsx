import type { AnimeSummary } from "@/lib/anime/types";
import { AnimeCard, AnimeCardSkeleton } from "./anime-card";

const GRID =
  "grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6";

export function AnimeGrid({
  items,
  now,
  priorityCount = 6,
}: {
  items: AnimeSummary[];
  now?: number;
  /** Cards above the fold get eager loading. */
  priorityCount?: number;
}) {
  if (items.length === 0) {
    return (
      <p className="rounded-card border border-dashed border-ink-700 px-6 py-12 text-center text-sm text-fg-subtle">
        Nothing here yet.
      </p>
    );
  }

  return (
    <div className={GRID}>
      {items.map((anime, i) => (
        <AnimeCard
          key={anime.id}
          anime={anime}
          now={now}
          priority={i < priorityCount}
        />
      ))}
    </div>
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

/** Horizontally scrolling variant for secondary sections. */
export function AnimeRail({
  items,
  now,
}: {
  items: AnimeSummary[];
  now?: number;
}) {
  return (
    <div className="rail -mx-4 px-4 sm:mx-0 sm:px-0">
      {items.map((anime) => (
        <AnimeCard
          key={anime.id}
          anime={anime}
          now={now}
          className="w-36 sm:w-40"
        />
      ))}
    </div>
  );
}

export function AnimeRailSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="rail -mx-4 px-4 sm:mx-0 sm:px-0">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="w-36 sm:w-40">
          <AnimeCardSkeleton />
        </div>
      ))}
    </div>
  );
}
