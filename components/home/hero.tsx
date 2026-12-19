"use client";

import Image, { getImageProps } from "next/image";
import Link from "next/link";
import { useState } from "react";

import { button } from "@/components/ui/button";
import { WatchButton } from "@/components/library/watch-button";
import type { AnimeRef } from "@/lib/library/types";

export interface HeroItem {
  ref: AnimeRef;
  banner: string;
  cover: string | null;
  meta: string;
  synopsis: string;
  /** Episodes out so far. Zero before the premiere, null when unknown. */
  aired: number | null;
}

/**
 * The lead story. Visitors switch titles themselves: a slide that moves on its
 * own takes the page away from someone still reading it.
 */
export function Hero({ items }: { items: HeroItem[] }) {
  const [index, setIndex] = useState(0);
  // The first picture appears at once. Only a choice fades in.
  const [switched, setSwitched] = useState(false);
  const item = items[index];

  return (
    <section aria-label="Featured" className="relative isolate overflow-hidden">
      <Artwork key={item.ref.id} item={item} fade={switched} />

      <div className="shell flex min-h-[34rem] flex-col justify-end gap-8 pb-8 pt-40 lg:min-h-[38rem] lg:flex-row lg:items-end lg:justify-between lg:pb-12">
        <div className="max-w-2xl" aria-live="polite">
          <h1 className="line-clamp-3 text-5xl font-extrabold leading-[0.98] tracking-tight sm:text-6xl lg:text-7xl">
            {item.ref.title}
          </h1>
          <p className="mt-4 text-sm font-medium text-fg-muted">{item.meta}</p>
          <p className="mt-3 line-clamp-3 max-w-prose text-fg-muted">{item.synopsis}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            {item.aired === 0 ? null : <WatchButton anime={item.ref} size="lg" />}
            <Link href={`/anime/${item.ref.id}`} className={button("secondary", "lg")}>
              Details
            </Link>
          </div>
        </div>

        <ul aria-label="Choose a featured title" className="grid grid-cols-5 gap-2 lg:w-72 lg:shrink-0 lg:grid-cols-1 lg:gap-0.5">
          {items.map((other, i) => (
            <li key={other.ref.id}>
              <button
                type="button"
                onClick={() => {
                  setIndex(i);
                  setSwitched(true);
                }}
                aria-current={i === index ? "true" : undefined}
                aria-label={other.ref.title}
                className="group flex w-full items-center gap-3 rounded-card text-left text-fg-muted transition-colors hover:text-fg aria-[current]:text-fg lg:p-1.5 lg:hover:bg-ink-800/80 lg:aria-[current]:bg-ink-800"
              >
                <span className="relative aspect-2/3 w-full shrink-0 overflow-hidden rounded-card opacity-60 ring-sakura-500 group-hover:opacity-100 group-aria-[current]:opacity-100 group-aria-[current]:ring-2 lg:w-9 lg:rounded-sm lg:group-aria-[current]:ring-0">
                  {other.ref.cover ? (
                    <Image src={other.ref.cover} alt="" fill sizes="72px" className="object-cover" />
                  ) : null}
                </span>
                <span className="line-clamp-2 text-sm font-semibold max-lg:hidden">
                  {other.ref.title}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Wide banner on large screens, the portrait cover on phones. */
function Artwork({ item, fade }: { item: HeroItem; fade: boolean }) {
  // The largest thing on the page, so it must not wait its turn.
  const common = {
    alt: "",
    sizes: "100vw",
    loading: "eager",
    fetchPriority: "high",
  } as const;
  const wide = getImageProps({ ...common, src: item.banner, width: 1920, height: 800 }).props;
  const tall = getImageProps({
    ...common,
    src: item.cover ?? item.banner,
    width: 828,
    height: 1242,
  }).props;

  return (
    <div className={`absolute inset-0 -z-10 ${fade ? "swap-in" : ""}`}>
      <picture>
        <source media="(min-width: 64rem)" srcSet={wide.srcSet} sizes="100vw" />
        <img {...tall} alt="" className="size-full object-cover object-[50%_20%] lg:object-center" />
      </picture>
      {/* Fades that keep the words readable on any artwork. */}
      <div className="absolute inset-0 bg-linear-to-t from-ink-950 via-ink-950/75 via-40% to-ink-950/10" />
      <div className="absolute inset-0 bg-linear-to-r from-ink-950/80 to-transparent to-60% max-lg:hidden" />
    </div>
  );
}
