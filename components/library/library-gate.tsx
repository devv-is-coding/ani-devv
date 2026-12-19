"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/section";
import { addGuestLibrary, keepGuestLibrary, retryLoad, useLibraryState } from "@/lib/library/store";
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
        Check your connection and try again.
      </EmptyState>
    );
  }
  return children;
}

/**
 * For pages that need an account. A guest's own records stay in this browser
 * meanwhile, and `GuestNote` offers them to the account after signing in.
 */
export function MemberGate({ title, children }: { title: string; children: ReactNode }) {
  const member = useLibraryState((s) => s.member);
  if (member) return children;
  if (!supabaseConfig) {
    return (
      <EmptyState title={title}>
        Accounts aren&apos;t set up on this site yet. What you saved stays in this browser.
      </EmptyState>
    );
  }
  return (
    <EmptyState
      title={title}
      action={
        <>
          <Link href="/login?next=/library" className={button("primary")}>
            Sign in
          </Link>
          <Link href="/register?next=/library" className={button("secondary")}>
            Create account
          </Link>
        </>
      }
    >
      What you already saved in this browser is kept. You can add it to your account once you are
      signed in.
    </EmptyState>
  );
}

/**
 * Asks a member about titles saved in this browser without an account. They may
 * be someone else's, so they are never added without asking.
 */
function GuestOffer() {
  const count = useLibraryState((s) => s.guestTitles);
  if (count === 0) return null;
  return (
    <section
      aria-label="Saved in this browser"
      className="mb-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-card bg-ink-900 px-4 py-3 text-sm"
    >
      <p className="text-fg-muted">
        {count === 1 ? "1 title was" : `${count} titles were`} saved in this browser without an
        account. Add {count === 1 ? "it" : "them"} to yours?
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => void addGuestLibrary()}
          className={button("primary", "sm")}
        >
          Add to my account
        </button>
        <button type="button" onClick={keepGuestLibrary} className={button("secondary", "sm")}>
          Keep separate
        </button>
      </div>
    </section>
  );
}

/** Tells guests where their list lives, and how to keep it. */
export function GuestNote() {
  const member = useLibraryState((s) => s.member);
  const phase = useLibraryState((s) => s.phase);
  if (member) return <GuestOffer />;
  if (phase !== "ready") return null;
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
          to keep it everywhere. You can then add what you saved here.
        </>
      ) : (
        "Clearing this browser's data removes it."
      )}
    </p>
  );
}
