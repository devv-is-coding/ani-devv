"use client";

import { relativeTime } from "@/lib/format";
import { useNow, useTimeZone } from "@/lib/hooks/use-now";

/** "Episode 6 airs in 2d 4h" with the exact time, in the visitor's zone. */
export function NextEpisode({
  episode,
  airingAt,
  className = "",
}: {
  episode: number;
  airingAt: number;
  className?: string;
}) {
  // Zero until the browser takes over: this page is cached for days, so the
  // server has no clock worth showing.
  const now = useNow(0);
  const timeZone = useTimeZone();
  if (now === 0 || airingAt <= now) return null;
  const when = new Intl.DateTimeFormat("en", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(airingAt * 1000);
  return (
    <p className={className}>
      Episode {episode} airs {relativeTime(airingAt, now)}{" "}
      <span className="text-fg-subtle">({when})</span>
    </p>
  );
}
