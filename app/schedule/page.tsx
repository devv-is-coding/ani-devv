import type { Metadata } from "next";
import { Suspense } from "react";

import { ScheduleBoard, ScheduleSkeleton } from "@/components/schedule/schedule-board";
import { PageHeader } from "@/components/ui/section";
import { getWeekSchedule } from "@/lib/anime";
import { requestTime } from "@/lib/clock";
import { toRef } from "@/lib/format";

export const metadata: Metadata = {
  title: "Schedule",
  description: "When every airing anime's next episode comes out, in your time zone.",
  alternates: { canonical: "/schedule" },
};
export const instant = true;

export default function SchedulePage() {
  return (
    <div className="shell">
      <PageHeader title="Schedule" />
      <Suspense fallback={<ScheduleSkeleton />}>
        <Week />
      </Suspense>
    </div>
  );
}

async function Week() {
  // A week costs several AniList requests. Fetching it while building would use
  // up most of the rate limit and fail the build, so it waits for a visitor.
  const now = await requestTime();
  const { entries, complete } = await getWeekSchedule(now);
  return (
    <ScheduleBoard
      now={now}
      complete={complete}
      releases={entries.map(({ anime, episode, airingAt }) => ({
        anime: toRef(anime),
        episode,
        airingAt,
      }))}
    />
  );
}
