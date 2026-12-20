"use client";

import { useState } from "react";

import { button } from "@/components/ui/button";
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
        allow="autoplay; fullscreen; picture-in-picture"
        allowFullScreen
        referrerPolicy="no-referrer"
        className="aspect-video w-full low:max-h-[calc(100svh-4rem)] bg-black"
      />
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
          {source.label} plays in its own player. Its terms, ads and cookies apply. Your place
          isn&apos;t saved, and the next episode won&apos;t start by itself.
        </span>
      </span>
    </button>
  );
}
