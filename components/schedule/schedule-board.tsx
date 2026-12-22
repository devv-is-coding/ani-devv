"use client";

import Link from "next/link";
import { useState } from "react";
import { Cover } from "@/components/anime/cover";
import { SaveButton } from "@/components/library/save-button";
import { EmptyState } from "@/components/ui/section";
import { refCovers } from "@/lib/anime/artwork";
import { isOnAir, relativeTime, type Release } from "@/lib/format";
import { useHydrated, useNow, useTimeZone } from "@/lib/hooks/use-now";
import { useLibraryState } from "@/lib/library/store";
import { groupByDay } from "@/lib/schedule";

const noonUtc = (key: string) => new Date(`${key}T12:00:00Z`);
const dayName = (key: string, style: "short" | "long") =>
  new Intl.DateTimeFormat("en", { weekday: style, timeZone: "UTC" }).format(noonUtc(key));

interface BoardProps {
  releases: Release[];
  now: number;
  /** False when part of the week is missing from `releases`. */
  complete: boolean;
}

/**
 * A week of broadcasts, by day and airtime, in the visitor's own time zone.
 * Only the browser knows that zone, and drawing the week in UTC first would
 * move every row once it does.
 */
export function ScheduleBoard(props: BoardProps) {
  return useHydrated() ? <Board {...props} /> : <ScheduleSkeleton />;
}

/** Same bars and row heights as the board. The height keeps the footer off screen. */
export function ScheduleSkeleton() {
  return (
    <div aria-hidden="true" className="min-h-svh">
      <div className="h-[4.3125rem] border-b border-ink-800" />
      <div className="h-[4.75rem]" />
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="grid gap-x-8 gap-y-3 border-t border-ink-800 py-4 sm:grid-cols-[7rem_1fr]">
          <div className="shimmer h-9 w-24 rounded-sm" />
          <div className="shimmer h-20 rounded-sm" />
        </div>
      ))}
    </div>
  );
}

function Board({ releases, now: initial, complete }: BoardProps) {
  const now = useNow(initial);
  const timeZone = useTimeZone();
  const entries = useLibraryState((s) => s.library.entries);
  const [picked, setPicked] = useState(0);
  const [mine, setMine] = useState(false);

  const days = groupByDay(
    mine ? releases.filter((r) => entries[r.anime.id]?.status) : releases,
    now,
    timeZone,
  );
  const day = days[picked];

  const clock = new Intl.DateTimeFormat("en", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const moved = new Intl.DateTimeFormat("en", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const slots = new Map<string, Release[]>();
  for (const item of day.items) {
    const time = clock.format(item.airingAt * 1000);
    slots.set(time, [...(slots.get(time) ?? []), item]);
  }

  return (
    <>
      {complete ? null : (
        <p role="status" className="mb-4 rounded-card bg-ink-900 px-4 py-3 text-sm text-warn">
          Some episodes are missing from this week. Try again later to get the rest.
        </p>
      )}
      <div className="sticky top-14 z-20 bg-ink-950 md:top-16 low:static">
        <div
          role="group"
          aria-label="Day"
          className="rail -mx-4 scroll-px-4 gap-0! border-b border-ink-800 px-4 md:-mx-8 md:scroll-px-8 md:px-8"
        >
          {days.map(({ key, items }, i) => (
            <button
              key={key}
              type="button"
              aria-pressed={i === picked}
              onClick={() => setPicked(i)}
              className="relative min-w-20 grow border-b-2 border-transparent px-3 py-3 text-left text-fg-muted transition-colors hover:text-fg aria-pressed:border-sakura-500 aria-pressed:text-fg"
            >
              <span className="block font-display text-lg font-bold leading-tight">
                {i === 0 ? "Today" : dayName(key, "short")}
              </span>
              <span className="text-xs tabular-nums text-fg-subtle">
                {Number(key.slice(8))}
                <span className="sr-only">, {items.length} episodes</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4 text-sm text-fg-muted">
        <p>Times are in your time zone, {timeZone.replaceAll("_", " ")}.</p>
        <label className="flex min-h-11 cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={mine}
            onChange={(event) => setMine(event.target.checked)}
            className="size-4.5 accent-sakura-500"
          />
          Only my list
        </label>
      </div>

      {day.items.length === 0 ? (
        <EmptyState title={mine ? "Nothing from your list this day" : "No episodes listed for this day"}>
          {mine ? "Save airing anime to My List and their episodes show up here." : null}
        </EmptyState>
      ) : (
        <ol>
          {[...slots].map(([time, items]) => {
            const past = items[0].airingAt <= now;
            return (
              <li
                key={time}
                className="grid gap-x-8 border-t border-ink-800 py-4 sm:grid-cols-[7rem_1fr]"
              >
                <div className="flex items-baseline gap-3 pb-3 sm:flex-col sm:gap-0">
                  <span
                    className={`font-display text-3xl font-bold tabular-nums ${past ? "text-fg-subtle" : "text-fg"}`}
                  >
                    {time}
                  </span>
                  <span className={`text-xs ${past ? "text-fg-subtle" : "text-airing"}`}>
                    {relativeTime(items[0].airingAt, now)}
                  </span>
                </div>
                <ul className="grid gap-x-6 gap-y-3 md:grid-cols-2 xl:grid-cols-3">
                  {items.map((release) => {
                    const { anime, episode, airingAt, delayedFrom } = release;
                    return (
                    <li key={`${anime.id}-${episode}`} className="group relative">
                      <Link
                        href={airingAt <= now ? `/watch/${anime.id}/${episode}` : `/anime/${anime.id}`}
                        className="flex items-center gap-3 pr-12"
                      >
                        <span className="relative h-20 w-14 shrink-0 overflow-hidden rounded-sm bg-ink-850">
                          <Cover sources={refCovers(anime)} sizes="56px" small />
                        </span>
                        <span className="min-w-0">
                          <span className="line-clamp-2 text-sm font-semibold leading-snug group-hover:text-sakura-400">
                            {anime.title}
                          </span>
                          <span className="mt-0.5 block text-xs text-fg-muted">
                            Episode {episode}
                            {anime.episodes === episode ? ", the last one" : ""}
                          </span>
                          {isOnAir(release, now) ? (
                            <span className="block text-xs font-semibold text-airing">On air now</span>
                          ) : delayedFrom ? (
                            <span className="block text-xs text-warn">
                              Delayed from {moved.format(delayedFrom * 1000)}
                            </span>
                          ) : null}
                        </span>
                      </Link>
                      <SaveButton anime={anime} />
                    </li>
                    );
                  })}
                </ul>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
