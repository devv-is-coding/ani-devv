"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import { button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { EmptyState } from "@/components/ui/section";
import { toast } from "@/components/ui/toast";
import { STATUS_LABELS, STATUS_ORDER } from "@/lib/library/labels";
import {
  COLLECTION_NAME_MAX,
  addCollection,
  cleanCollectionName,
  hasCollectionNamed,
  removeCollection,
  renameCollection,
  toggleInCollection,
} from "@/lib/library/logic";
import { newId, updateLibrary, useLibraryState } from "@/lib/library/store";
import type { AnimeRef, Collection, Library, LibraryEntry, WatchStatus } from "@/lib/library/types";

import { GuestNote, LibraryGate, MemberGate } from "./library-gate";
import { PosterGridItem } from "./poster-item";

const GRID =
  "grid grid-cols-2 gap-x-3.5 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6";

type Tab = "all" | WatchStatus | "favorites" | "collections";

const TABS: Array<[Tab, string]> = [
  ["all", "All"],
  ...STATUS_ORDER.map((status): [Tab, string] => [status, STATUS_LABELS[status]]),
  ["favorites", "Favorites"],
  ["collections", "Collections"],
];

const matches = (entry: LibraryEntry, tab: Tab) =>
  tab === "all" ? entry.status !== null : tab === "favorites" ? entry.favorite : entry.status === tab;

export function LibraryView() {
  return (
    <LibraryGate>
      <MemberGate title="Sign in to open My List">
        <GuestNote />
        <Tabs />
      </MemberGate>
    </LibraryGate>
  );
}

function Tabs() {
  const library = useLibraryState((s) => s.library);
  const [tab, setTab] = useState<Tab>("all");
  const entries = Object.values(library.entries).sort((a, b) => b.updatedAt - a.updatedAt);
  const count = (id: Tab) =>
    id === "collections"
      ? library.collections.length
      : entries.filter((entry) => matches(entry, id)).length;
  const shown = entries.filter((entry) => matches(entry, tab));

  return (
    <>
      <div role="group" aria-label="Show" className="rail -mx-4 mb-8 scroll-px-4 gap-5! border-b border-ink-800 px-4 md:-mx-8 md:scroll-px-8 md:gap-6! md:px-8">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className="min-h-12 min-w-11 whitespace-nowrap border-b-2 text-left border-transparent text-sm font-semibold text-fg-muted transition-colors hover:text-fg aria-pressed:border-sakura-500 aria-pressed:text-fg"
          >
            {label} <span className="tabular-nums text-fg-subtle">{count(id)}</span>
          </button>
        ))}
      </div>

      {tab === "collections" ? (
        <Collections library={library} />
      ) : shown.length > 0 ? (
        <ul className={GRID}>
          {shown.map(({ anime, status }) => (
            <li key={anime.id}>
              <PosterGridItem
                anime={anime}
                showStatus={false}
                note={<EntryNote anime={anime} status={status} library={library} showStatus={tab === "all" || tab === "favorites"} />}
              />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          title={tab === "all" ? "Your list is empty" : tab === "favorites" ? "No favorites yet" : `Nothing under ${STATUS_LABELS[tab]}`}
          action={
            <Link href="/search" className={button("primary")}>
              Browse anime
            </Link>
          }
        >
          {tab === "favorites"
            ? "Press the heart on an anime's page to keep it here."
            : "Set a status on an anime's page, or use the bookmark on any poster."}
        </EmptyState>
      )}
    </>
  );
}

function EntryNote({
  anime,
  status,
  library,
  showStatus,
}: {
  anime: AnimeRef;
  status: WatchStatus | null;
  library: Library;
  showStatus: boolean;
}): ReactNode {
  const watched = Object.values(library.progress).filter(
    (p) => p.anime.id === anime.id && p.completed,
  ).length;
  const parts = [
    showStatus && status ? STATUS_LABELS[status] : "",
    watched > 0 ? `${watched}${anime.episodes ? ` of ${anime.episodes}` : ""} watched` : "",
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

function Collections({ library }: { library: Library }) {
  const [name, setName] = useState("");

  function create(event: React.FormEvent) {
    event.preventDefault();
    const clean = cleanCollectionName(name);
    if (!clean) return;
    if (hasCollectionNamed(library, clean)) {
      toast(`You already have a collection called “${clean}”.`);
      return;
    }
    updateLibrary((l, now) => addCollection(l, newId(), clean, [], now));
    setName("");
  }

  return (
    <div className="space-y-12">
      <form onSubmit={create} className="flex max-w-md gap-2">
        <input
          className="field"
          aria-label="New collection name"
          placeholder="New collection name"
          maxLength={COLLECTION_NAME_MAX}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" disabled={!name.trim()} className={button("primary")}>
          Create
        </button>
      </form>
      {library.collections.length === 0 ? (
        <p className="text-sm text-fg-muted">
          Collections group anime any way you like, such as “Rainy days” or “Watch with friends”.
        </p>
      ) : (
        library.collections.map((collection) => (
          <CollectionBlock key={collection.id} collection={collection} library={library} />
        ))
      )}
    </div>
  );
}

function CollectionBlock({ collection, library }: { collection: Collection; library: Library }) {
  const [editing, setEditing] = useState(false);

  function rename(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = cleanCollectionName(
      String(new FormData(event.currentTarget).get("name") ?? ""),
    );
    if (!clean) return;
    if (hasCollectionNamed(library, clean, collection.id)) {
      toast(`You already have a collection called “${clean}”.`);
      return;
    }
    if (clean !== collection.name) {
      updateLibrary((l, now) => renameCollection(l, collection.id, clean, now));
    }
    setEditing(false);
  }

  return (
    <section aria-label={collection.name}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {editing ? (
          <form onSubmit={rename} className="flex gap-2">
            <input
              name="name"
              aria-label="Collection name"
              className="field"
              defaultValue={collection.name}
              maxLength={COLLECTION_NAME_MAX}
              autoFocus
            />
            <button type="submit" className={button("primary")}>
              Save
            </button>
          </form>
        ) : (
          <h2 className="text-2xl font-bold">{collection.name}</h2>
        )}
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setEditing(!editing)} className={button("secondary", "sm")}>
            {editing ? "Cancel" : "Rename"}
          </button>
          <ConfirmButton
            question="Delete this collection?"
            confirmLabel="Delete"
            onConfirm={() => updateLibrary((l) => removeCollection(l, collection.id))}
          >
            Delete
          </ConfirmButton>
        </div>
      </div>
      {collection.items.length > 0 ? (
        <ul className={GRID}>
          {collection.items.map((anime) => (
            <li key={anime.id}>
              <PosterGridItem anime={anime} showStatus={false} />
              <button
                type="button"
                onClick={() =>
                  updateLibrary((l, now) => toggleInCollection(l, collection.id, anime, now))
                }
                className="min-h-9 pr-3 text-xs font-semibold pointer-coarse:min-h-11 text-fg-subtle hover:text-fg"
              >
                Remove<span className="sr-only"> {anime.title} from {collection.name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-fg-muted">
          Empty so far. Use the Collection button on an anime&apos;s page to add it.
        </p>
      )}
    </section>
  );
}
