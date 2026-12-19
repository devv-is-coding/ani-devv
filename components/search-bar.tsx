"use client";

import { useRouter } from "next/navigation";
import { useRef, useTransition } from "react";

/**
 * Header search.
 *
 * Deliberately does *not* call `useSearchParams`. This renders inside the root
 * layout, and that hook suspends during prerender — it would pull every page's
 * static shell behind a fallback. The search page owns the query state instead
 * and reads it server-side from `searchParams`.
 */
export function SearchBar({ defaultValue = "" }: { defaultValue?: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isPending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = inputRef.current?.value.trim();
    if (!term) return;
    startTransition(() => {
      router.push(`/search?q=${encodeURIComponent(term)}`);
    });
  }

  return (
    <form onSubmit={onSubmit} role="search" className="relative">
      <label htmlFor="site-search" className="sr-only">
        Search anime
      </label>
      <input
        id="site-search"
        ref={inputRef}
        name="q"
        type="search"
        defaultValue={defaultValue}
        placeholder="Search anime…"
        autoComplete="off"
        className="w-full rounded-full border border-white/8 bg-ink-900/70 py-2 pl-9 pr-3 text-sm text-fg placeholder:text-fg-subtle transition-colors focus:border-cyber-400/40 focus:bg-ink-900 focus:outline-none"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle"
      >
        {isPending ? (
          <span className="block size-3.5 animate-spin rounded-full border-2 border-cyber-400/30 border-t-cyber-400" />
        ) : (
          "⌕"
        )}
      </span>
    </form>
  );
}
