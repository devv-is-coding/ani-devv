"use client";

import Image from "next/image";
import Link from "next/link";

import { relativeTime } from "@/lib/format";
import { useNow } from "@/lib/hooks/use-now";
import type { AnimeRef } from "@/lib/library/types";

export interface Release {
  anime: AnimeRef;
  episode: number;
  /** Unix seconds. */
  airingAt: number;
}

/** Programme-guide rows: when, what, which episode. */
export function ReleaseList({
  releases,
  now: initial,
  kind,
}: {
  releases: Release[];
  now: number;
  kind: "released" | "upcoming";
}) {
  const now = useNow(initial);
  return (
    <ol>
      {releases.map(({ anime, episode, airingAt }) => {
        // The list is cached for a few minutes, so one can air while it is shown.
        const out = airingAt <= now;
        return (
          <li key={`${anime.id}-${episode}`} className="border-t border-ink-800">
            <Link
              href={out ? `/watch/${anime.id}/${episode}` : `/anime/${anime.id}`}
              className="group grid grid-cols-[4.75rem_2.5rem_1fr_auto] items-center gap-3 py-2"
            >
              <time
                dateTime={new Date(airingAt * 1000).toISOString()}
                className={`font-display text-sm font-bold tabular-nums ${kind === "upcoming" ? "text-airing" : "text-fg-subtle"}`}
              >
                {relativeTime(airingAt, now)}
              </time>
              <span className="relative h-14 w-10 overflow-hidden rounded-sm bg-ink-850">
                {anime.cover ? (
                  <Image src={anime.cover} alt="" fill sizes="40px" className="object-cover" />
                ) : null}
              </span>
              <span className="line-clamp-2 text-sm font-semibold leading-snug group-hover:text-sakura-400">
                {anime.title}
              </span>
              <span className="text-sm tabular-nums text-fg-muted">Ep {episode}</span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

export function ReleaseListSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="border-t border-ink-800 py-2">
          <div className="shimmer h-14 rounded-sm" />
        </div>
      ))}
    </div>
  );
}
