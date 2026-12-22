"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import { Cover } from "@/components/anime/cover";
import type { Suggestion } from "@/app/api/suggest/route";
import { Icon } from "@/components/ui/icon";

const DELAY_MS = 250;
const MIN_LENGTH = 2;

/**
 * Header search with suggestions.
 *
 * Deliberately does *not* call `useSearchParams`. This renders inside the root
 * layout, and that hook suspends during prerender — it would pull every page's
 * static shell behind a fallback. The search page owns the query state instead
 * and reads it server-side from `searchParams`.
 */
export function SearchBar() {
  const router = useRouter();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [found, setFound] = useState<{ term: string; items: Suggestion[] }>({
    term: "",
    items: [],
  });
  const [isPending, startTransition] = useTransition();

  const wanted = term.trim().toLowerCase();

  useEffect(() => {
    if (wanted.length < MIN_LENGTH) return;
    // An answer that comes too late is ignored, not cancelled. Cancelling rejects the
    // request everywhere, and browser extensions that wrap `fetch` don't handle that,
    // so it shows up as an error of this page. The server keeps the answer anyway.
    let late = false;
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/suggest?q=${encodeURIComponent(wanted)}`);
        // Suggestions are a shortcut. If they fail, pressing Enter still works.
        const items = response.ok ? ((await response.json()) as Suggestion[]) : [];
        if (late) return;
        setFound({ term: wanted, items });
        setActive(-1);
      } catch {
        // Offline.
      }
    }, DELAY_MS);
    return () => {
      clearTimeout(timer);
      late = true;
    };
  }, [wanted]);

  const items = wanted.length >= MIN_LENGTH ? found.items : [];
  const showList = open && items.length > 0;

  function go(href: string) {
    setOpen(false);
    inputRef.current?.blur();
    startTransition(() => router.push(href));
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") setOpen(false);
    if (!showList) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      // One extra stop, -1, is the text field itself.
      setActive((i) => ((i + 1 + step + items.length + 1) % (items.length + 1)) - 1);
    }
  }

  return (
    <form
      role="search"
      action="/search"
      className="relative w-full"
      onSubmit={(event) => {
        event.preventDefault();
        if (showList && active >= 0) go(`/anime/${items[active].id}`);
        else if (term.trim()) go(`/search?q=${encodeURIComponent(term.trim())}`);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle">
        {isPending ? (
          <span className="block size-5 animate-spin rounded-full border-2 border-ink-600 border-t-sakura-500" />
        ) : (
          <Icon name="search" />
        )}
      </span>
      <input
        ref={inputRef}
        name="q"
        type="search"
        role="combobox"
        aria-label="Search anime"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
        value={term}
        maxLength={100}
        placeholder="Search anime"
        autoComplete="off"
        onChange={(event) => {
          setTerm(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className="field min-h-10! py-1.5! pl-10!"
      />

      <ul
        id={listId}
        role="listbox"
        aria-label="Suggestions"
        hidden={!showList}
        className="absolute inset-x-0 top-full mt-1 max-h-[60svh] overflow-y-auto overscroll-contain rounded-card bg-ink-850 py-1 shadow-[0_24px_48px_-12px_oklch(0_0_0/0.9)] ring-1 ring-ink-700 max-md:fixed max-md:inset-x-2 max-md:top-14"
      >
        {items.map((item, index) => (
          <li
            key={item.id}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === active}
            // Pressing must not move focus, or the list closes before the click.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => go(`/anime/${item.id}`)}
            onPointerMove={() => setActive(index)}
            className="flex cursor-pointer items-center gap-3 px-3 py-2 aria-selected:bg-ink-800"
          >
            <span className="relative h-14 w-10 shrink-0 overflow-hidden rounded-sm bg-ink-800">
              {/* Browsers keep an answer for five minutes, also one from before a deploy. */}
              <Cover sources={item.covers ?? []} sizes="40px" small />
            </span>
            <span className="min-w-0">
              <span className="line-clamp-1 text-sm font-semibold">{item.title}</span>
              <span className="line-clamp-1 text-xs text-fg-subtle">{item.meta}</span>
            </span>
          </li>
        ))}
      </ul>
    </form>
  );
}
