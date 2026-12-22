"use client";

import Image, { type ImageProps } from "next/image";
import { useState, type ReactNode } from "react";

import { artworkSources } from "@/lib/anime/artwork";

export type ArtworkSources = ReadonlyArray<string | null | undefined>;

/**
 * Goes through a title's pictures until one loads. This is the only place that
 * decides what comes after a picture that failed: everything that shows artwork
 * passes the whole list and gets the address to show now, or null after the last one.
 */
export function useArtwork(sources: ArtworkSources) {
  const usable = artworkSources(sources);
  const list = usable.join(" ");
  const [failed, setFailed] = useState({ list, count: 0 });
  // Another title, or newer addresses for this one, starts from the first again.
  const count = failed.list === list ? failed.count : 0;
  return {
    src: usable[count] ?? null,
    onError: () => setFailed({ list, count: count + 1 }),
  };
}

/** A picture with every other one of the same title behind it, then `fallback`. */
export function Artwork({
  sources,
  fallback = null,
  alt,
  ...image
}: Omit<ImageProps, "src" | "onError"> & { sources: ArtworkSources; fallback?: ReactNode }) {
  const { src, onError } = useArtwork(sources);
  return src ? <Image {...image} src={src} alt={alt} onError={onError} /> : fallback;
}
