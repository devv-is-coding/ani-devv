"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import {
  FORMAT_FILTERS,
  GENRES,
  NO_FILTERS,
  SEASON_LABELS,
  SORT_LABELS,
  STATUS_FILTERS,
  activeFilterCount,
  browseHref,
  type BrowseFilters,
} from "@/lib/search-params";

type Options = Array<[value: string, label: string]>;

const GENRE_OPTIONS: Options = GENRES.map((genre) => [genre, genre]);

/** Browse filters. Each change goes straight into the URL, so results can be shared. */
export function FilterBar({
  filters,
  years,
}: {
  filters: BrowseFilters;
  years: number[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const count = activeFilterCount(filters);

  const apply = (change: Partial<BrowseFilters>) =>
    startTransition(() =>
      router.push(browseHref({ ...filters, ...change, page: 1 }), { scroll: false }),
    );

  const select = (
    key: "genre" | "season" | "year" | "status" | "format" | "sort",
    label: string,
    any: string,
    options: Options,
  ) => (
    <label className="block min-w-0">
      <span className="mb-1 block text-xs font-medium text-fg-subtle">{label}</span>
      <select
        className="field text-sm!"
        value={String(filters[key] ?? "")}
        disabled={isPending}
        onChange={(event) =>
          apply({
            [key]:
              key === "year" ? Number(event.target.value) || null : event.target.value,
          })
        }
      >
        <option value="">{any}</option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="mb-8" aria-busy={isPending}>
      <div className="flex gap-2 md:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="browse-filters"
          onClick={() => setOpen(!open)}
          className={`${button("secondary")} grow`}
        >
          <Icon name="filter" />
          Filter and sort{count > 0 ? ` (${count} on)` : ""}
        </button>
        {/* Larger screens have it in the header. */}
        <Link href="/genres" className={button("secondary")}>
          Genres
        </Link>
      </div>

      <div
        id="browse-filters"
        className={`mt-3 grid-cols-2 gap-3 md:mt-0 md:grid md:grid-cols-3 lg:grid-cols-6 ${open ? "grid" : "hidden"}`}
      >
        {select("genre", "Genre", "Any genre", GENRE_OPTIONS)}
        {select("year", "Year", "Any year", years.map((y) => [String(y), String(y)]))}
        {select("season", "Season", "Any season", Object.entries(SEASON_LABELS))}
        {select("status", "Status", "Any status", Object.entries(STATUS_FILTERS))}
        {select("format", "Format", "Any format", Object.entries(FORMAT_FILTERS))}
        {select(
          "sort",
          "Sort by",
          filters.q ? "Best match" : "Trending",
          Object.entries(SORT_LABELS).filter(([key]) => filters.q || key !== "trending"),
        )}
      </div>

      {count > 0 || filters.q ? (
        <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-fg-muted">
          {filters.q ? <span>Results for “{filters.q}”</span> : null}
          <Link
            href={browseHref({ ...NO_FILTERS, sort: filters.sort })}
            className="inline-flex min-h-9 items-center font-semibold text-sakura-400 underline-offset-4 pointer-coarse:min-h-11 hover:underline"
          >
            Clear {filters.q ? "search" : "filters"}
            {filters.q && count > 0 ? " and filters" : ""}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
