"use client";

import { useEffect, useRef, useState } from "react";

import { button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { toast } from "@/components/ui/toast";
import { STATUS_LABELS, STATUS_ORDER } from "@/lib/library/labels";
import {
  COLLECTION_NAME_MAX,
  addCollection,
  cleanCollectionName,
  hasCollectionNamed,
  setStatus,
  toggleFavorite,
  toggleInCollection,
} from "@/lib/library/logic";
import { newId, updateLibrary, useLibraryState } from "@/lib/library/store";
import type { AnimeRef, WatchStatus } from "@/lib/library/types";

/** Status, favorite and collections for one title. */
export function LibraryActions({ anime }: { anime: AnimeRef }) {
  const entry = useLibraryState((s) => s.library.entries[anime.id]);
  const ready = useLibraryState((s) => s.phase === "ready");
  const guest = useLibraryState((s) => s.member === null);
  const favorite = entry?.favorite ?? false;

  return (
    <div className="relative flex flex-wrap items-center gap-2">
      <label>
        <span className="sr-only">My List status</span>
        <select
          className="field w-auto! text-sm! font-semibold"
          value={entry?.status ?? ""}
          disabled={!ready}
          onChange={(event) => {
            const status = (event.target.value || null) as WatchStatus | null;
            updateLibrary((library, now) => setStatus(library, anime, status, now));
            if (guest && status) toast("Saved in this browser. Sign in to open My List.");
          }}
        >
          <option value="">{entry?.status ? "Remove from My List" : "Add to My List"}</option>
          {STATUS_ORDER.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </label>

      <button
        type="button"
        disabled={!ready}
        aria-pressed={favorite}
        aria-label={favorite ? "Remove from favorites" : "Add to favorites"}
        title={favorite ? "Remove from favorites" : "Add to favorites"}
        onClick={() =>
          updateLibrary((library, now) => toggleFavorite(library, anime, now))
        }
        className={`${button("secondary", "icon")} ${favorite ? "text-sakura-400!" : ""}`}
      >
        <Icon name="heart" filled={favorite} />
      </button>

      <CollectionPicker anime={anime} ready={ready} />
    </div>
  );
}

function CollectionPicker({ anime, ready }: { anime: AnimeRef; ready: boolean }) {
  const library = useLibraryState((s) => s.library);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  function create(event: React.FormEvent) {
    event.preventDefault();
    const clean = cleanCollectionName(name);
    if (!clean) return;
    if (hasCollectionNamed(library, clean)) {
      toast(`You already have a collection called “${clean}”.`);
      return;
    }
    updateLibrary((l, now) => addCollection(l, newId(), clean, [anime], now));
    setName("");
  }

  return (
    <div
      ref={rootRef}
      // Up to tablets the menu belongs to the whole row, so it can't open past the edge.
      className="lg:relative"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          buttonRef.current?.focus();
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        disabled={!ready}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={button("secondary")}
      >
        <Icon name="plus" />
        Collection
      </button>
      {open ? (
        <div className="absolute inset-x-0 top-full z-30 mt-1 max-w-sm rounded-card bg-ink-850 p-3 shadow-[0_24px_48px_-12px_oklch(0_0_0/0.9)] ring-1 ring-ink-700 lg:right-auto lg:w-72">
          {library.collections.length > 0 ? (
            <ul className="mb-3 max-h-60 overflow-y-auto">
              {library.collections.map((collection) => (
                <li key={collection.id}>
                  <label className="flex min-h-10 cursor-pointer items-center gap-3 rounded-sm pointer-coarse:min-h-11 px-2 text-sm hover:bg-ink-800">
                    <input
                      type="checkbox"
                      className="size-4.5 accent-sakura-500"
                      checked={collection.items.some((item) => item.id === anime.id)}
                      onChange={() =>
                        updateLibrary((l, now) =>
                          toggleInCollection(l, collection.id, anime, now),
                        )
                      }
                    />
                    <span className="truncate">{collection.name}</span>
                  </label>
                </li>
              ))}
            </ul>
          ) : null}
          <form onSubmit={create} className="flex gap-2">
            <input
              className="field min-h-10! text-sm!"
              aria-label="New collection name"
              placeholder="New collection"
              maxLength={COLLECTION_NAME_MAX}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <button type="submit" disabled={!name.trim()} className={button("primary", "sm")}>
              Create
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
