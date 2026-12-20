"use client";

import { useRouter } from "next/navigation";
import { startTransition, useEffect, useRef } from "react";

import { SECTIONS, versionOf, type Section, type Versions } from "@/lib/anime/versions";

/** Seconds between two looks. 0 turns it off. */
const EVERY_S = Number(process.env.NEXT_PUBLIC_LIVE_SECONDS || 120);
/** A page can be a little behind the versions, so it may take more than one try. */
const MAX_TRIES = 4;

/**
 * Keeps an open page up to date. It asks whether the parts shown on the page have
 * changed, and only then loads them again. React changes what is different and
 * leaves the rest, such as what someone typed or where they scrolled, alone.
 *
 * It waits while the tab is hidden, and looks right away when it is shown again.
 */
export function LiveUpdates({
  sections,
  version,
  anime,
}: {
  sections: Section[];
  /** What the page was made from. */
  version: string;
  anime?: number;
}) {
  const router = useRouter();
  const parts = sections.flatMap((section) => [...SECTIONS[section]]).join(",");
  const tries = useRef({ version: "", count: 0 });

  useEffect(() => {
    if (!(EVERY_S > 0)) return;
    // Not cancelled when the page is left, for the reason given in search-bar.tsx.
    let left = false;
    let lookedAt = Date.now();

    async function look() {
      if (document.hidden) return;
      lookedAt = Date.now();
      try {
        const response = await fetch(anime ? `/api/live?anime=${anime}` : "/api/live");
        if (!response.ok || left) return;
        const versions = (await response.json()) as Versions;
        if (left) return;
        // No answer from the catalog is not a change.
        if (Object.keys(versions).length === 0) return;
        const newest = versionOf(versions, parts.split(","));
        if (newest === version) return;
        if (tries.current.version !== newest) tries.current = { version: newest, count: 0 };
        if (tries.current.count++ < MAX_TRIES) startTransition(() => router.refresh());
      } catch {
        // Offline. The next look tries again.
      }
    }
    const timer = setInterval(look, EVERY_S * 1000);
    const onShow = () => {
      if (!document.hidden && Date.now() - lookedAt > EVERY_S * 1000) void look();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      left = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [anime, parts, router, version]);

  return null;
}
