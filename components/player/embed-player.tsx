"use client";

import { useEffect, useState } from "react";

import { button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type { EmbedSource } from "@/lib/streaming";

import { LOAD_TIMEOUT_MS, UNAVAILABLE } from "./types";

/** After this a note under the player says what may be wrong, while it goes on loading. */
const SLOW_AFTER_MS = 15_000;

/**
 * A third party's own player in an iframe. Nothing is requested from it until
 * the viewer presses play. It reports nothing back, so the place isn't saved. All that
 * can be seen from here is whether it answered at all. An error page counts as an answer:
 * AniFlow's server gives up after 100 seconds and leaves the frame black. So the note
 * about a slow start stays once it is shown.
 */
export function EmbedPlayer({
  source,
  title,
  onFail,
}: {
  source: EmbedSource;
  title: string;
  onFail(message: string): void;
}) {
  const [started, setStarted] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [slow, setSlow] = useState(false);
  const loading = started && !loaded;

  useEffect(() => {
    if (!loading) return;
    const note = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    const end = setTimeout(() => onFail(UNAVAILABLE), LOAD_TIMEOUT_MS);
    return () => {
      clearTimeout(note);
      clearTimeout(end);
    };
  }, [loading, onFail]);

  if (started) {
    return (
      <>
        <div className="relative">
          <iframe
            src={source.url}
            title={title}
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            referrerPolicy="no-referrer"
            onLoad={() => setLoaded(true)}
            className="aspect-video w-full low:max-h-[calc(100svh-4rem)] bg-black"
          />
          {loading ? (
            <div role="status" className="pointer-events-none absolute inset-0 grid place-items-center">
              <span className="size-12 animate-spin rounded-full border-4 border-white/25 border-t-white" />
              <span className="sr-only">Loading the player</span>
            </div>
          ) : null}
        </div>
        {slow ? (
          <p role="status" className="mt-3 text-sm text-warn max-lg:px-4 md:max-lg:px-8">
            This is taking longer than usual. On slow internet, give it more time. If the player
            stays black, the provider isn&apos;t available right now. Please try again later.
          </p>
        ) : null}
      </>
    );
  }
  return (
    <button
      type="button"
      onClick={() => setStarted(true)}
      className="group grid aspect-video w-full low:max-h-[calc(100svh-4rem)] place-items-center bg-ink-900 text-center"
    >
      <span className="flex flex-col items-center gap-4 px-6">
        <span className={`${button("primary", "lg")} group-hover:bg-sakura-400`}>
          <Icon name="play" />
          Watch now
          <span className="sr-only">: {title}</span>
        </span>
        <span className="text-sm text-fg-muted">
          An external player&apos;s terms, ads and cookies apply. Your place isn&apos;t saved, and the
          next episode won&apos;t start by itself.
        </span>
      </span>
    </button>
  );
}
