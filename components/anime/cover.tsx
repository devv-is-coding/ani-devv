import { Icon } from "@/components/ui/icon";

import { Artwork, type ArtworkSources } from "./artwork";

/**
 * A cover that fills its frame, which needs `relative`. A title without one, or none
 * of whose pictures load, gets a plain panel instead of an empty or broken frame.
 */
export function Cover({
  sources,
  sizes,
  alt = "",
  preload = false,
  small = false,
  className = "",
}: {
  /** All of the title's covers, best first: `coversOf` or `refCovers`. */
  sources: ArtworkSources;
  sizes: string;
  alt?: string;
  /** Only for covers in the first row: they are what the page is judged by. */
  preload?: boolean;
  /** Too small for words. */
  small?: boolean;
  className?: string;
}) {
  return (
    <Artwork
      sources={sources}
      alt={alt}
      fill
      preload={preload}
      fetchPriority={preload ? "high" : undefined}
      sizes={sizes}
      className={`object-cover ${className}`}
      fallback={
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-ink-850 text-center text-xs text-fg-subtle">
          <Icon name="image" className={small ? "size-4" : "size-7"} />
          {small ? null : "No artwork"}
        </span>
      }
    />
  );
}
