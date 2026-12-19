import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";

import { AdSlot } from "@/components/ads/ad-slot";
import { AnimeGrid, AnimeGridSkeleton } from "@/components/anime/anime-grid";
import { FilterBar } from "@/components/browse/filter-bar";
import { button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { EmptyState, PageHeader } from "@/components/ui/section";
import { getCurrentSeason, searchAnime } from "@/lib/anime";
import {
  FIRST_YEAR,
  browseHref,
  parseFilters,
  toSearchQuery,
  type BrowseFilters,
} from "@/lib/search-params";
import { visitorWait } from "@/lib/shared/limits";

export const metadata: Metadata = {
  title: "Browse",
  description: "Search anime by title, genre, season, year, status and format.",
  // Every filter combination is the same page to a search engine.
  alternates: { canonical: "/search" },
};

const PER_PAGE = 30;

export default function SearchPage(props: PageProps<"/search">) {
  return (
    <div className="shell">
      <PageHeader title="Browse" />
      {/*
       * `searchParams` is request-time data, so the results block streams while
       * the page frame above ships in the static shell.
       */}
      <Suspense fallback={<Fallback />}>
        <Results searchParams={props.searchParams} />
      </Suspense>
      <AdSlot placement="search-in-feed" className="mt-14" />
    </div>
  );
}

function Fallback() {
  return (
    <>
      <div className="shimmer mb-8 h-11 rounded-card md:h-33 lg:h-16" />
      <AnimeGridSkeleton count={PER_PAGE} />
    </>
  );
}

async function Results({
  searchParams,
}: {
  searchParams: PageProps<"/search">["searchParams"];
}) {
  const filters = parseFilters(await searchParams);
  const { year } = await getCurrentSeason();
  // Next year's shows are announced well ahead.
  const years = Array.from({ length: year + 2 - FIRST_YEAR }, (_, i) => year + 1 - i);

  return (
    <>
      <FilterBar filters={filters} years={years} />
      {/* The key brings the skeleton back when the search changes. */}
      <Suspense key={browseHref(filters)} fallback={<AnimeGridSkeleton count={PER_PAGE} />}>
        <ResultGrid filters={filters} />
      </Suspense>
    </>
  );
}

async function ResultGrid({ filters }: { filters: BrowseFilters }) {
  // Each new combination can cost one of the 30 AniList requests that every
  // visitor shares each minute, so one visitor can't work through them all.
  if ((await visitorWait("search", await headers())) > 0) {
    return (
      <EmptyState
        title="That was a lot of searches"
        action={
          <a href={browseHref(filters)} className={button("primary")}>
            Try again
          </a>
        }
      >
        Wait a few seconds, then try again.
      </EmptyState>
    );
  }
  const { items, pageInfo } = await searchAnime(toSearchQuery(filters, PER_PAGE));

  if (items.length === 0) {
    return (
      <EmptyState
        title={filters.q ? `Nothing found for “${filters.q}”` : "Nothing matches those filters"}
        action={
          <Link href="/search" className={button("secondary")}>
            Show all anime
          </Link>
        }
      >
        {filters.q
          ? "Check the spelling, or try the Japanese title."
          : "Remove a filter to see more."}
      </EmptyState>
    );
  }

  // No result count: AniList caps `pageInfo.total` at 5000 regardless of the
  // real match count, so it would often be a confident wrong number.
  return (
    <>
      <h2 className="sr-only">Results</h2>
      <AnimeGrid items={items} preloadCount={2} />
      <Pagination filters={filters} hasNext={pageInfo.hasNextPage} />
    </>
  );
}

function Pagination({ filters, hasNext }: { filters: BrowseFilters; hasNext: boolean }) {
  const { page } = filters;
  if (page === 1 && !hasNext) return null;

  return (
    <nav aria-label="Pages" className="mt-12 flex items-center justify-center gap-4">
      {page > 1 ? (
        <Link href={browseHref({ ...filters, page: page - 1 })} className={button("secondary")}>
          <Icon name="left" className="size-4" />
          Previous
        </Link>
      ) : null}
      <span className="text-sm tabular-nums text-fg-muted">Page {page}</span>
      {hasNext ? (
        <Link href={browseHref({ ...filters, page: page + 1 })} className={button("secondary")}>
          Next
          <Icon name="right" className="size-4" />
        </Link>
      ) : null}
    </nav>
  );
}
