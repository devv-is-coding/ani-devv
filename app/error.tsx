"use client";

import Link from "next/link";
import { useEffect } from "react";

import { button } from "@/components/ui/button";
import { Contact } from "@/components/ui/contact";
import { reportFromBrowser } from "@/lib/monitoring/browser";

/**
 * Route-level error boundary.
 *
 * The most likely failure here is the upstream metadata API being rate limited
 * or briefly down, which is transient — so the primary action is a retry rather
 * than a dead end.
 */
export default function ErrorBoundary({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
    // A digest means it failed on the server, which has reported it already.
    if (!error.digest) reportFromBrowser("page", error);
  }, [error]);

  return (
    <div className="shell max-w-2xl! py-24">
      <h1 className="text-4xl font-bold">This page didn&apos;t load</h1>
      <p className="mt-3 max-w-prose text-fg-muted">
        The anime database may be busy. Waiting a minute and trying again usually
        works.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <button type="button" onClick={() => retry()} className={button("primary")}>
          Try again
        </button>
        <Link href="/" className={button("secondary")}>
          Go to the home page
        </Link>
      </div>
      <Contact className="mt-8 text-sm text-fg-muted">Does it keep happening? Write to</Contact>
      {error.digest ? (
        <p className="mt-8 text-xs text-fg-subtle">Reference: {error.digest}</p>
      ) : null}
    </div>
  );
}
