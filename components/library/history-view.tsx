"use client";

import Image from "next/image";
import Link from "next/link";

import { button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Icon } from "@/components/ui/icon";
import { EmptyState } from "@/components/ui/section";
import { clockTime } from "@/lib/format";
import { useTimeZone } from "@/lib/hooks/use-now";
import { clearProgress, history, removeProgress } from "@/lib/library/logic";
import { updateLibrary, useLibraryState } from "@/lib/library/store";
import type { EpisodeProgress } from "@/lib/library/types";

import { GuestNote, LibraryGate } from "./library-gate";

const LIMIT = 300;

export function HistoryView() {
  return (
    <LibraryGate>
      <GuestNote />
      <HistoryList />
    </LibraryGate>
  );
}

function HistoryList() {
  const library = useLibraryState((s) => s.library);
  const timeZone = useTimeZone();
  const all = history(library);

  if (all.length === 0) {
    return (
      <EmptyState
        title="Nothing watched yet"
        action={
          <Link href="/search" className={button("primary")}>
            Browse anime
          </Link>
        }
      >
        Episodes you play or tick off show up here.
      </EmptyState>
    );
  }

  const format = new Intl.DateTimeFormat("en", { timeZone, dateStyle: "full" });
  const days = new Map<string, EpisodeProgress[]>();
  for (const item of all.slice(0, LIMIT)) {
    const day = format.format(item.updatedAt);
    days.set(day, [...(days.get(day) ?? []), item]);
  }

  return (
    <>
      <div className="mb-6 flex justify-end">
        <ConfirmButton
          question="Remove every episode from your history?"
          confirmLabel="Clear history"
          onConfirm={() => updateLibrary(clearProgress)}
        >
          Clear history
        </ConfirmButton>
      </div>
      <div className="space-y-10">
        {[...days].map(([day, items]) => (
          <section key={day}>
            <h2 className="mb-2 text-xl font-bold">{day}</h2>
            <ul>
              {items.map(({ anime, episode, position, duration, completed }) => (
                <li
                  key={`${anime.id}-${episode}`}
                  className="flex items-center border-t border-ink-800"
                >
                  <Link
                    href={`/watch/${anime.id}/${episode}`}
                    className="group flex min-w-0 grow items-center gap-3 py-2"
                  >
                    <span className="relative h-14 w-10 shrink-0 overflow-hidden rounded-sm bg-ink-850">
                      {anime.cover ? (
                        <Image src={anime.cover} alt="" fill sizes="40px" className="object-cover" />
                      ) : null}
                    </span>
                    <span className="min-w-0">
                      <span className="line-clamp-1 text-sm font-semibold group-hover:text-sakura-400">
                        {anime.title}
                      </span>
                      <span className="text-xs text-fg-muted">
                        Episode {episode} ·{" "}
                        {completed ? "Watched" : `Stopped at ${clockTime(position)} of ${clockTime(duration)}`}
                      </span>
                    </span>
                  </Link>
                  <button
                    type="button"
                    aria-label={`Remove episode ${episode} of ${anime.title} from history`}
                    onClick={() =>
                      updateLibrary((l) => removeProgress(l, anime.id, episode))
                    }
                    className="grid size-11 shrink-0 place-items-center text-fg-subtle hover:text-fg"
                  >
                    <Icon name="close" className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {all.length > LIMIT ? (
        <p className="mt-6 text-sm text-fg-subtle">Showing your latest {LIMIT} episodes.</p>
      ) : null}
    </>
  );
}
