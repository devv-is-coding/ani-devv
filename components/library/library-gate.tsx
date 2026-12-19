"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/section";
import { retryLoad, useLibraryState } from "@/lib/library/store";
import { supabaseConfig } from "@/lib/supabase/config";

/** Loading and error states shared by every page about the visitor's own data. */
export function LibraryGate({ children }: { children: ReactNode }) {
  const phase = useLibraryState((s) => s.phase);
  if (phase === "loading") {
    return <div role="status" aria-label="Loading" className="shimmer h-96 rounded-card" />;
  }
  if (phase === "error") {
    return (
      <EmptyState
        title="Your library didn't load"
        action={
          <button type="button" onClick={retryLoad} className={button("primary")}>
            Try again
          </button>
        }
      >
        Check your connection. Nothing was lost.
      </EmptyState>
    );
  }
  return children;
}

/** Tells guests where their list lives, and how to keep it. */
export function GuestNote() {
  const member = useLibraryState((s) => s.member);
  const phase = useLibraryState((s) => s.phase);
  if (member || phase !== "ready") return null;
  return (
    <p className="mb-8 rounded-card bg-ink-900 px-4 py-3 text-sm text-fg-muted">
      Saved in this browser only.{" "}
      {supabaseConfig ? (
        <>
          <Link
            href="/register"
            className="font-semibold text-sakura-400 underline underline-offset-4"
          >
            Create an account
          </Link>{" "}
          to keep it everywhere. What you saved here moves with you.
        </>
      ) : (
        "Clearing this browser's data removes it."
      )}
    </p>
  );
}
