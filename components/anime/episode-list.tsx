"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Icon } from "@/components/ui/icon";
import { markWatched, progressFraction, progressKey, removeProgress } from "@/lib/library/logic";
import { updateLibrary, useLibraryState } from "@/lib/library/store";
import type { AnimeRef } from "@/lib/library/types";
import type { ProviderEpisode } from "@/lib/streaming";

const PER_RANGE = 50;
const AUDIO_LABELS = { sub: "Sub", dub: "Dub" };

/** Every released episode, with what has been watched. */
export function EpisodeList({
  anime,
  episodes,
  current,
  className = "",
}: {
  anime: AnimeRef;
  episodes: ProviderEpisode[];
  /** The episode being watched, on the watch page. */
  current?: number;
  className?: string;
}) {
  const progress = useLibraryState((s) => s.library.progress);
  const ready = useLibraryState((s) => s.phase === "ready");
  const [picked, setPicked] = useState<number | null>(null);

  const ranges = Math.ceil(episodes.length / PER_RANGE);
  const range = picked ?? (current ? Math.floor((current - 1) / PER_RANGE) : 0);
  const shown = episodes.slice(range * PER_RANGE, (range + 1) * PER_RANGE);

  // Where the list scrolls by itself, start at the episode being watched. Only the list
  // moves: scrolling to the element would move the page as well.
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>('[aria-current="true"]')?.parentElement;
    if (!list || !row || list.scrollHeight <= list.clientHeight) return;
    const offset = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
    list.scrollTop += offset - (list.clientHeight - row.clientHeight) / 2;
  }, [current, range]);
  const isWatched = (n: number) => progress[progressKey(anime.id, n)]?.completed === true;
  const allWatched = shown.every((e) => isWatched(e.number));

  return (
    <div ref={listRef} className={className}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        {ranges > 1 ? (
          <label>
            <span className="sr-only">Episodes shown</span>
            <select
              className="field w-auto! min-h-10! text-sm!"
              value={range}
              onChange={(event) => setPicked(Number(event.target.value))}
            >
              {Array.from({ length: ranges }, (_, i) => (
                <option key={i} value={i}>
                  Episodes {i * PER_RANGE + 1} to {Math.min((i + 1) * PER_RANGE, episodes.length)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span className="text-sm text-fg-subtle">
            {episodes.length} episode{episodes.length === 1 ? "" : "s"} out
          </span>
        )}
        <button
          type="button"
          disabled={!ready}
          onClick={() =>
            updateLibrary((library, now) =>
              allWatched
                ? shown.reduce((l, e) => removeProgress(l, anime.id, e.number), library)
                : markWatched(library, anime, shown.map((e) => e.number), now),
            )
          }
          className="min-h-10 px-1 text-sm pointer-coarse:min-h-11 font-semibold text-fg-muted hover:text-fg"
        >
          {allWatched ? "Unmark all" : "Mark all watched"}
        </button>
      </div>

      <ol>
        {shown.map(({ number, title, audio }) => {
          const watched = isWatched(number);
          const fraction = progressFraction(progress[progressKey(anime.id, number)]);
          const isCurrent = number === current;
          return (
            <li
              key={number}
              className={`relative flex items-stretch border-t border-ink-800 ${isCurrent ? "bg-ink-800" : "hover:bg-ink-900"}`}
            >
              <Link
                href={`/watch/${anime.id}/${number}`}
                aria-current={isCurrent ? "true" : undefined}
                className="group flex min-h-13 min-w-0 grow items-center gap-3 px-2 py-2"
              >
                <span
                  className={`w-9 shrink-0 text-right font-display text-lg font-bold tabular-nums ${isCurrent ? "text-sakura-400" : "text-fg-subtle group-hover:text-fg"}`}
                >
                  {number}
                </span>
                <span
                  className={`line-clamp-2 min-w-0 grow text-sm font-medium ${watched && !isCurrent ? "text-fg-subtle" : "text-fg"}`}
                >
                  {title ?? `Episode ${number}`}
                </span>
                {audio?.map((kind) => (
                  <span key={kind} className="text-xs font-semibold text-fg-muted">
                    {AUDIO_LABELS[kind]}
                  </span>
                ))}
              </Link>
              <button
                type="button"
                disabled={!ready}
                aria-pressed={watched}
                aria-label={`Episode ${number} watched`}
                title={watched ? "Mark as not watched" : "Mark as watched"}
                onClick={() =>
                  updateLibrary((library, now) =>
                    watched
                      ? removeProgress(library, anime.id, number)
                      : markWatched(library, anime, [number], now),
                  )
                }
                className="grid w-11 shrink-0 place-items-center"
              >
                <span
                  className={`grid size-5.5 place-items-center rounded-full border ${watched ? "border-sakura-500 bg-sakura-500 text-ink-950" : "border-ink-600 text-transparent hover:border-fg-muted"}`}
                >
                  <Icon name="check" className="size-3.5" />
                </span>
              </button>
              {fraction > 0 && !watched ? (
                <span
                  className="absolute bottom-0 left-0 h-0.5 bg-sakura-500"
                  style={{ width: `${fraction * 100}%` }}
                />
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
