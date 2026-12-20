"use client";

import Image from "next/image";
import { useState } from "react";

import { Icon } from "@/components/ui/icon";

/**
 * A cover that fills its frame, which needs `relative`. A title without one, or whose
 * picture doesn't load, gets a plain panel instead of an empty or broken frame.
 */
export function Cover({
  src,
  sizes,
  alt = "",
  preload = false,
  small = false,
  className = "",
}: {
  src: string | null | undefined;
  sizes: string;
  alt?: string;
  /** Only for covers in the first row: they are what the page is judged by. */
  preload?: boolean;
  /** Too small for words. */
  small?: boolean;
  className?: string;
}) {
  // Keyed by address, so a better one that arrives later gets its own chance.
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) {
    return (
      <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-ink-850 text-center text-xs text-fg-subtle">
        <Icon name="image" className={small ? "size-4" : "size-7"} />
        {small ? null : "No artwork"}
      </span>
    );
  }
  return (
    <Image
      src={src}
      alt={alt}
      fill
      preload={preload}
      fetchPriority={preload ? "high" : undefined}
      sizes={sizes}
      onError={() => setFailed(src)}
      className={`object-cover ${className}`}
    />
  );
}
