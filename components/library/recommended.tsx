"use client";

import { useEffect, useState } from "react";

import { PosterGridItem } from "@/components/library/poster-item";
import { Rail } from "@/components/ui/rail";
import { Section } from "@/components/ui/section";
import { useLibraryState } from "@/lib/library/store";
import type { AnimeRef, Library } from "@/lib/library/types";

/** Favorites say the most about taste, then what someone is watching or finished. */
function tasteIds(library: Library): number[] {
  return Object.values(library.entries)
    .filter((e) => e.favorite || e.status === "watching" || e.status === "completed")
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.updatedAt - a.updatedAt)
    .slice(0, 5)
    .map((e) => e.anime.id)
    .sort((a, b) => a - b);
}

/** Suggestions from the visitor's own list. Hidden until there is something to go on. */
export function Recommended() {
  const library = useLibraryState((s) => s.library);
  const key = tasteIds(library).join(",");
  const [found, setFound] = useState<{ key: string; items: AnimeRef[] }>({ key: "", items: [] });

  useEffect(() => {
    if (!key) return;
    // Ignored when late instead of cancelled, for the reason given in search-bar.tsx.
    let late = false;
    fetch(`/api/recommendations?ids=${key}`)
      .then((response) => (response.ok ? response.json() : []))
      .then((items: AnimeRef[]) => {
        if (!late) setFound({ key, items });
      })
      // An extra section: when it can't load, it stays out of the way.
      .catch(() => {});
    return () => {
      late = true;
    };
  }, [key]);

  const items = key
    ? found.items.filter((anime) => !library.entries[anime.id]).slice(0, 12)
    : [];
  if (items.length === 0) return null;

  return (
    <Section title="Recommended for you" subtitle="Based on your list">
      <Rail label="Recommended for you">
        {items.map((anime) => (
          <li key={anime.id} className="w-36 sm:w-44">
            <PosterGridItem anime={anime} />
          </li>
        ))}
      </Rail>
    </Section>
  );
}
