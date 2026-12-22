import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Cover } from "@/components/anime/cover";
import { PageHeader } from "@/components/ui/section";
import { getGenreArtwork } from "@/lib/anime";
import { orWhenVisited } from "@/lib/anime/build";
import { GENRES, browseHref } from "@/lib/search-params";

export const metadata: Metadata = {
  title: "Genres",
  description: "Browse anime by genre.",
  alternates: { canonical: "/genres" },
};
export const instant = true;

export default function GenresPage() {
  return (
    <div className="shell">
      <PageHeader title="Genres" />
      <Suspense fallback={<GenreList covers={{}} />}>
        <GenresWithArtwork />
      </Suspense>
    </div>
  );
}

async function GenresWithArtwork() {
  return <GenreList loaded covers={await orWhenVisited(() => getGenreArtwork([...GENRES]))} />;
}

/** Each genre shows three of its best-known covers. */
function GenreList({ covers, loaded = false }: { covers: Record<string, string[][]>; loaded?: boolean }) {
  return (
    <ul className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
      {GENRES.map((genre) => (
        <li key={genre} className="border-t border-ink-800">
          <Link
            href={browseHref({ genre })}
            className="group flex h-28 items-center justify-between gap-4"
          >
            <span className="font-display text-2xl font-bold group-hover:text-sakura-400">
              {genre}
            </span>
            <span className="flex">
              {/* None at all, rather than empty frames, when there are no covers to show. */}
              {[0, 1, 2].filter((i) => !loaded || covers[genre]?.[i]).map((i) => (
                <span
                  key={i}
                  className="relative -ml-5 h-22 w-15 overflow-hidden rounded-sm bg-ink-850 ring-2 ring-ink-950 transition-transform duration-200 ease-out-quint first:ml-0 group-hover:nth-2:translate-x-1 group-hover:nth-3:translate-x-2"
                >
                  {covers[genre]?.[i] ? (
                    <Cover sources={covers[genre][i]} sizes="60px" small />
                  ) : null}
                </span>
              ))}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
