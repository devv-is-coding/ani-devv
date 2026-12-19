"use client";

/**
 * Route-level error boundary.
 *
 * The most likely failure here is the upstream metadata API being rate limited
 * or briefly down, which is transient — so the primary action is a retry rather
 * than a dead end.
 */
export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="py-24 text-center">
      <p className="font-jp text-sm tracking-[0.2em] text-sakura-400">
        エラー
      </p>
      <h1 className="mt-3 font-display text-3xl font-bold">
        Something went wrong
      </h1>
      <p className="mx-auto mt-3 max-w-md text-sm text-fg-muted">
        We couldn&apos;t load this right now. The metadata service may be busy —
        trying again usually works.
      </p>

      <button
        type="button"
        onClick={reset}
        className="mt-8 rounded-full bg-gradient-to-r from-sakura-500 to-iris-500 px-6 py-2.5 text-sm font-semibold text-white transition-transform hover:-translate-y-0.5"
      >
        Try again
      </button>

      {error.digest ? (
        <p className="mt-6 text-xs text-fg-subtle">Reference: {error.digest}</p>
      ) : null}
    </div>
  );
}
