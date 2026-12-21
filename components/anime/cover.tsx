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
  fallbackSrc,
  sizes,
  alt = "",
  preload = false,
  small = false,
  className = "",
}: {
  src: string | null | undefined;
  fallbackSrc?: string | null;
  sizes: string;
  alt?: string;
  /** Only for covers in the first row: they are what the page is judged by. */
  preload?: boolean;
  /** Too small for words. */
  small?: boolean;
  className?: string;
}) {
  const [failure, setFailure] = useState<{
    src: string | null | undefined;
    fallbackSrc: string | null | undefined;
    stage: "fallback" | "done";
  } | null>(null);
  const fallback = fallbackSrc && fallbackSrc !== src ? fallbackSrc : null;
  const stage =
    failure && failure.src === src && failure.fallbackSrc === fallbackSrc
      ? failure.stage
      : null;
  const current = stage === "fallback" ? fallback : src;
  if (!current || stage === "done") {
    return (
      <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-ink-850 text-center text-xs text-fg-subtle">
        <Icon name="image" className={small ? "size-4" : "size-7"} />
        {small ? null : "No artwork"}
      </span>
    );
  }
  return (
    <Image
      src={current}
      alt={alt}
      fill
      preload={preload}
      fetchPriority={preload ? "high" : undefined}
      sizes={sizes}
      onError={() =>
        setFailure({
          src,
          fallbackSrc,
          stage: stage === "fallback" || !fallback ? "done" : "fallback",
        })
      }
      className={`object-cover ${className}`}
    />
  );
}
