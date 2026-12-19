"use client";

import Link from "next/link";
import { useEffect } from "react";

import { button } from "@/components/ui/button";

/**
 * Route-level error boundary.
 *
 * The most likely failure here is the upstream metadata API being rate limited
 * or briefly down, which is transient — so the primary action is a retry rather
 * than a dead end.
 */
export default function ErrorBoundary({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => console.error(error), [error]);

  return (
    <div className="shell max-w-2xl! py-24">
      <h1 className="text-4xl font-bold">This page didn&apos;t load</h1>
      <p className="mt-3 max-w-prose text-fg-muted">
        The anime database may be busy. Waiting a minute and trying again usually
        works.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <button type="button" onClick={() => unstable_retry()} className={button("primary")}>
          Try again
        </button>
        <Link href="/" className={button("secondary")}>
          Go to the home page
        </Link>
      </div>
      {error.digest ? (
        <p className="mt-8 text-xs text-fg-subtle">Reference: {error.digest}</p>
      ) : null}
    </div>
  );
}
