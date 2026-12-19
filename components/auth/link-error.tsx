"use client";

import { useSearchParams } from "next/navigation";

/** Shown when an emailed link didn't work. */
export function LinkError() {
  return useSearchParams().get("error") === "link" ? (
    <p role="alert" className="mb-6 rounded-card bg-ink-900 px-4 py-3 text-sm">
      That link has expired or was already used. Sign in, or ask for a new one.
    </p>
  ) : null;
}
