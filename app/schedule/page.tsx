import type { Metadata } from "next";
import { Suspense } from "react";

import { LiveUpdates } from "@/components/live-updates";
import { ScheduleBoard, ScheduleSkeleton } from "@/components/schedule/schedule-board";
import { PageHeader } from "@/components/ui/section";
import { SECTIONS, getVersions, getWeekSchedule, versionOf } from "@/lib/anime";
import { requestTime } from "@/lib/clock";
import { toRelease } from "@/lib/format";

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
  // Which week it is depends on when someone looks, not on when this was built.
  const now = await requestTime();
  const { entries, complete } = await getWeekSchedule(now);
  const version = versionOf(await getVersions(), SECTIONS.airing);
  return (
    <>
      <LiveUpdates sections={["airing"]} version={version} />
      <ScheduleBoard now={now} complete={complete} releases={entries.map(toRelease)} />
    </>
  );
}
