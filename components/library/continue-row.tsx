"use client";

import Image from "next/image";
import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { Rail } from "@/components/ui/rail";
import { Section } from "@/components/ui/section";
import { clockTime } from "@/lib/format";
import { useNow } from "@/lib/hooks/use-now";
import {
  continueWatching,
  progressFraction,
  removeProgress,
  type ContinueItem,
} from "@/lib/library/logic";
import { updateLibrary, useLibraryState } from "@/lib/library/store";

/** Home page section. Renders nothing for someone who hasn't watched anything. */
export function ContinueWatching() {
  const library = useLibraryState((s) => s.library);
  // The library is empty until the browser takes over, so the server needs no time.
  const items = continueWatching(library, useNow(0)).slice(0, 12);
  if (items.length === 0) return null;
  return (
    <Section title="Continue watching" href="/history" hrefLabel="History">
      <Rail label="Continue watching">
        {items.map((item) => (
          <li key={item.anime.id} className="w-72">
            <ContinueCard item={item} />
          </li>
        ))}
      </Rail>
    </Section>
  );
}

function ContinueCard({ item: { anime, episode, progress } }: { item: ContinueItem }) {
  const left = progress && progress.duration > 0 ? progress.duration - progress.position : 0;
  return (
    <div className="group relative flex rounded-card bg-ink-900 transition-colors hover:bg-ink-850">
      <Link href={`/watch/${anime.id}/${episode}`} className="flex min-w-0 grow gap-3">
        <span className="relative h-28 w-19 shrink-0 overflow-hidden rounded-l-card bg-ink-800">
          {anime.cover ? (
            <Image src={anime.cover} alt="" fill sizes="76px" className="object-cover" />
          ) : null}
          <span className="absolute inset-0 grid place-items-center bg-ink-950/40 text-fg">
            <Icon name="play" className="size-7" />
          </span>
        </span>
        <span className="flex min-w-0 grow flex-col justify-center py-2 pr-11">
          <span className="line-clamp-2 text-sm font-semibold leading-snug">{anime.title}</span>
          <span className="mt-1 text-xs text-fg-muted">
            Episode {episode}
            {left > 0 ? ` · ${clockTime(left)} left` : progress ? "" : " · Up next"}
          </span>
          {left > 0 ? (
            <span className="mt-2.5 h-1 overflow-hidden rounded-full bg-ink-700">
              <span
                className="block h-full bg-sakura-500"
                style={{ width: `${progressFraction(progress ?? undefined) * 100}%` }}
              />
            </span>
          ) : null}
        </span>
      </Link>
      {progress ? (
        <button
          type="button"
          aria-label={`Remove episode ${episode} of ${anime.title} from continue watching`}
          onClick={() =>
            updateLibrary((library) => removeProgress(library, anime.id, episode))
          }
          className="absolute right-0 top-0 grid size-11 place-items-center text-fg-subtle hover:text-fg"
        >
          <Icon name="close" className="size-4" />
        </button>
      ) : null}
    </div>
  );
}
