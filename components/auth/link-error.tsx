"use client";

import { useSearchParams } from "next/navigation";

/** Shown when an emailed link didn't work. */
export function LinkError({ children }: { children: string }) {
  const error = useSearchParams().get("error");
  if (error !== "link" && error !== "busy") return null;
  return (
    <p role="alert" className="mb-6 rounded-card bg-ink-900 px-4 py-3 text-sm">
      {error === "link"
        ? `That link has expired or was already used. ${children}`
        : "We couldn't check that link just now. Open it from the email again in a few minutes."}
    </p>
  );
}
