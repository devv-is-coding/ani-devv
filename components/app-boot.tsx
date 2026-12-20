"use client";

import { useEffect } from "react";

import { Icon } from "@/components/ui/icon";
import { dismissToast, toast, useToasts } from "@/components/ui/toast";
import { startLibrary } from "@/lib/library/store";

/** Starts the personal library and shows messages. Rendered once, in the layout. */
export function AppBoot() {
  const toasts = useToasts();
  useEffect(() => startLibrary(toast), []);

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-90 flex flex-col items-center gap-2 md:bottom-6"
    >
      {toasts.map(({ id, message }) => (
        <div
          key={id}
          className="pointer-events-auto flex max-w-md items-center gap-2 rounded-card bg-ink-700 py-1 pl-4 pr-1 text-sm shadow-[0_12px_32px_-8px_oklch(0_0_0/0.8)]"
        >
          {message}
          <button
            type="button"
            onClick={() => dismissToast(id)}
            aria-label="Dismiss message"
            className="grid size-11 shrink-0 place-items-center rounded-card text-fg-muted hover:text-fg"
          >
            <Icon name="close" className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
