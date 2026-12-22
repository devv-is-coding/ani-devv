"use client";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

import { useHydrated } from "@/lib/hooks/use-now";
import { withoutPrivateParts } from "@/lib/monitoring/measure";

/**
 * Counts visits and how fast pages are. The Privacy page describes it. Both read the
 * address with `useSearchParams`, so they wait for the browser: in the static shell
 * they would make every page depend on the request.
 */
export function VisitMeasurements() {
  if (!useHydrated()) return null;
  return (
    <>
      <Analytics beforeSend={withoutPrivateParts} />
      <SpeedInsights beforeSend={withoutPrivateParts} />
    </>
  );
}
