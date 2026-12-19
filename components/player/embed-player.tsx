"use client";

import { useState } from "react";

import { Icon } from "@/components/ui/icon";
import type { EmbedSource } from "@/lib/streaming";

/**
 * A third party's own player in an iframe. Nothing is requested from it until
 * the viewer presses play. It reports nothing back, so the place isn't saved.
 */
export function EmbedPlayer({ source, title }: { source: EmbedSource; title: string }) {
  const [started, setStarted] = useState(false);

  if (started) {
    return (
      <iframe
        src={source.url}
        title={title}
        allow="autoplay; fullscreen"
        allowFullScreen
        referrerPolicy="no-referrer"
        className="aspect-video w-full bg-black"
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => setStarted(true)}
      className="group grid aspect-video w-full place-items-center bg-ink-900 text-center"
    >
      <span className="flex flex-col items-center gap-4 px-6">
        <span className="grid size-18 place-items-center rounded-full bg-sakura-500 text-ink-950 transition-colors group-hover:bg-sakura-400">
          <Icon name="play" className="size-9" />
        </span>
        <span className="text-sm text-fg-muted">
          <span className="sr-only">Play {title}. </span>
          Plays in {source.label}&apos;s own player. Its terms, ads and cookies apply, and your
          place isn&apos;t saved.
        </span>
      </span>
    </button>
  );
}
