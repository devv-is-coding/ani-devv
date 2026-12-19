import Image from "next/image";
import Link from "next/link";

import type { AnimeSummary } from "@/lib/anime/types";
import {
  airingLabel,
  displayTitle,
  metaLine,
  scoreOutOfTen,
  secondaryTitle,
} from "@/lib/format";
import { Badge } from "@/components/ui/badge";

/**
 * Poster card.
 *
 * `now` is injected rather than read here, so the component stays pure. Omit it
 * inside long-lived `use cache` boundaries — the countdown is then hidden
 * rather than frozen at whatever time the entry happened to be built.
 */
export function AnimeCard({
  anime,
  now,
  priority = false,
  className = "",
}: {
  anime: AnimeSummary;
  /** Reference time for the countdown. Omit in long-lived cached sections. */
  now?: number;
  /** Set on the first row only — these are LCP candidates. */
  priority?: boolean;
  className?: string;
}) {
  const cover = anime.coverImage.extraLarge ?? anime.coverImage.large;
  const accent = anime.coverImage.color;
  const score = scoreOutOfTen(anime.averageScore);
  const airing = airingLabel(anime, now);
  const secondary = secondaryTitle(anime.title);

  return (
    <Link
      href={`/anime/${anime.id}`}
      className={`group block focus-visible:outline-none ${className}`}
      style={accent ? ({ "--accent": accent } as React.CSSProperties) : undefined}
    >
      <article>
        <div className="relative aspect-2/3 overflow-hidden rounded-card bg-ink-850 ring-1 ring-white/8 transition-all duration-300 ease-out-quint group-hover:-translate-y-1 group-hover:accent-glow group-focus-visible:-translate-y-1 group-focus-visible:accent-glow">
          {cover ? (
            <Image
              src={cover}
              alt=""
              fill
              priority={priority}
              sizes="(max-width: 640px) 45vw, (max-width: 1024px) 30vw, 200px"
              className="object-cover transition-transform duration-500 ease-out-quint group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-fg-subtle">
              <span className="text-3xl">?</span>
            </div>
          )}

          {/* Scrim so overlaid badges stay legible on bright artwork. */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink-950/85 via-ink-950/5 to-transparent" />

          <div className="pointer-events-none absolute inset-x-2 top-2 flex justify-between gap-1">
            {score ? <Badge tone="score">★ {score}</Badge> : <span />}
            {anime.status === "airing" ? (
              <Badge tone="airing">● Airing</Badge>
            ) : null}
          </div>

          {airing ? (
            <div className="pointer-events-none absolute inset-x-2 bottom-2">
              <Badge tone="accent" className="w-full justify-center">
                {airing}
              </Badge>
            </div>
          ) : null}
        </div>

        <div className="mt-2.5 px-0.5">
          <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-fg transition-colors group-hover:text-cyber-300">
            {displayTitle(anime.title)}
          </h3>
          {secondary ? (
            <p className="mt-0.5 line-clamp-1 font-jp text-xs text-fg-subtle">
              {secondary}
            </p>
          ) : null}
          <p className="mt-1 line-clamp-1 text-[11px] text-fg-subtle">
            {metaLine(anime)}
          </p>
        </div>
      </article>
    </Link>
  );
}

/** Matches AnimeCard's geometry so streaming in causes no layout shift. */
export function AnimeCardSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="shimmer aspect-2/3 rounded-card" />
      <div className="mt-2.5 space-y-1.5">
        <div className="shimmer h-3.5 w-11/12 rounded" />
        <div className="shimmer h-3 w-2/3 rounded" />
      </div>
    </div>
  );
}
