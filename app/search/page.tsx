import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AdSlot } from "@/components/ads/ad-slot";
import { AnimeGrid, AnimeGridSkeleton } from "@/components/anime/anime-grid";
import { searchAnime } from "@/lib/anime";
import type { Season, SearchQuery, SortOrder } from "@/lib/anime/types";

export const metadata: Metadata = { title: "Search" };

const SORTS: SortOrder[] = ["trending", "popularity", "score", "newest"];
const SEASONS: Season[] = ["winter", "spring", "summer", "fall"];

const PER_PAGE = 24;

/** Narrow untrusted query-string values onto the domain unions. */
function parseQuery(params: Record<string, string | string[] | undefined>) {
  const one = (key: string): string | undefined => {
    const value = params[key];
    return Array.isArray(value) ? value[0] : value;
  };

  const sort = one("sort");
  const season = one("season");
  const year = Number(one("year"));
  const page = Number(one("page"));

  const query: SearchQuery = {
    term: one("q")?.slice(0, 100),
    sort: SORTS.includes(sort as SortOrder) ? (sort as SortOrder) : undefined,
    season: SEASONS.includes(season as Season) ? (season as Season) : undefined,
    seasonYear: Number.isInteger(year) && year > 1900 ? year : undefined,
    page: Number.isInteger(page) && page > 0 ? page : 1,
    perPage: PER_PAGE,
  };
  return query;
}

export default async function SearchPage(props: PageProps<"/search">) {
  return (
    <>
      <div className="mb-8">
        <h1 className="rule-accent font-display text-2xl font-bold tracking-tight sm:text-3xl">
          Browse
        </h1>
      </div>

      {/*
       * `searchParams` is request-time data, so the results block streams while
       * the page frame above ships in the static shell.
       */}
      <Suspense fallback={<AnimeGridSkeleton count={PER_PAGE} />}>
        <Results searchParams={props.searchParams} />
      </Suspense>

      <AdSlot placement="search-in-feed" className="mt-14" />
    </>
  );
}

async function Results({
  searchParams,
}: {
  searchParams: PageProps<"/search">["searchParams"];
}) {
  const params = await searchParams;
  const query = parseQuery(params);
  const { items, pageInfo } = await searchAnime(query);

  if (items.length === 0) {
    return (
      <p className="rounded-card border border-dashed border-ink-700 px-6 py-16 text-center text-sm text-fg-subtle">
        {query.term
          ? `No results for “${query.term}”.`
          : "No results for those filters."}
      </p>
    );
  }

  return (
    <>
      {/*
       * No result count: AniList caps `pageInfo.total` at 5000 regardless of
       * the real match count, so rendering it would state a confident number
       * that happens to be wrong for most queries.
       */}
      <p className="mb-5 text-sm text-fg-subtle">
        {query.term ? (
          <>
            Results for{" "}
            <span className="text-fg-muted">&ldquo;{query.term}&rdquo;</span>
          </>
        ) : (
          "Browsing all anime"
        )}
      </p>

      <AnimeGrid items={items} priorityCount={6} />

      <Pagination
        page={pageInfo.currentPage}
        hasNext={pageInfo.hasNextPage}
        params={params}
      />
    </>
  );
}

function Pagination({
  page,
  hasNext,
  params,
}: {
  page: number;
  hasNext: boolean;
  params: Record<string, string | string[] | undefined>;
}) {
  if (page === 1 && !hasNext) return null;

  // Preserve every existing filter and change only the page.
  const linkTo = (target: number) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (key === "page" || value === undefined) continue;
      next.set(key, Array.isArray(value) ? value[0] : value);
    }
    next.set("page", String(target));
    return `/search?${next.toString()}`;
  };

  return (
    <nav
      aria-label="Pagination"
      className="mt-12 flex items-center justify-center gap-3"
    >
      {page > 1 ? (
        <PageLink href={linkTo(page - 1)}>← Previous</PageLink>
      ) : null}
      <span className="text-sm text-fg-subtle">Page {page}</span>
      {hasNext ? <PageLink href={linkTo(page + 1)}>Next →</PageLink> : null}
    </nav>
  );
}

function PageLink({ href, children }: { href: string; children: string }) {
  return (
    <Link
      href={href}
      className="glass rounded-full px-4 py-2 text-sm font-medium transition-colors hover:text-cyber-300"
    >
      {children}
    </Link>
  );
}
