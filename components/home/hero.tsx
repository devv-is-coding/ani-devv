"use client";

import { getImageProps } from "next/image";
import Link from "next/link";
import { useState, type CSSProperties } from "react";

import { useArtwork, type ArtworkSources } from "@/components/anime/artwork";
import { Cover } from "@/components/anime/cover";
import { button } from "@/components/ui/button";
import { WatchButton } from "@/components/library/watch-button";
import { refCovers } from "@/lib/anime/artwork";
import { useHydrated } from "@/lib/hooks/use-now";
import type { AnimeRef } from "@/lib/library/types";

export interface HeroItem {
  ref: AnimeRef;
  /** Wide artwork. New titles often have only a cover. */
  banner: string | null;
  cover: string | null;
  meta: string;
  synopsis: string;
  /** Episodes out so far. Zero before the premiere, null when unknown. */
  aired: number | null;
}

/** Where a slide is. `null` is one that isn't drawn at all. */
type Place = "current" | "leaving" | "waiting" | null;

/**
 * The lead story, moving on to the next title by itself.
 *
 * It waits while someone points at or tabs to the words or the list, and never
 * moves by itself for people who ask their device for less motion. There is no
 * stop button, so those two are what keeps it readable: don't remove them. The
 * bar under the chosen title is the clock: the next slide comes when its
 * animation ends, so waiting and the bar can't disagree.
 */
export function Hero({ items }: { items: HeroItem[] }) {
  const [index, setIndex] = useState(0);
  /** The slide that was shown before. Null until the first change. */
  const [previous, setPrevious] = useState<number | null>(null);
  const [backwards, setBackwards] = useState(false);
  const hydrated = useHydrated();

  const moving = items.length > 1;
  const item = items[index];
  const next = (index + 1) % items.length;

  function show(target: number, back: boolean) {
    if (target === index) return;
    setPrevious(index);
    setBackwards(back);
    setIndex(target);
  }
  const placeOf = (i: number): Place => {
    if (i === index) return "current";
    if (i === previous) return "leaving";
    // Loaded ahead, so it never slides in empty. Not before the page itself is ready.
    return i === next && moving && hydrated ? "waiting" : null;
  };

  return (
    <section
      aria-label="Featured"
      aria-roledescription="carousel"
      className="hero relative isolate overflow-hidden"
    >
      <div
        className="absolute inset-0 -z-10"
        style={{ "--from": backwards ? "-100%" : "100%", "--to": backwards ? "100%" : "-100%" } as CSSProperties}
      >
        {items.map((slide, i) => {
          const place = placeOf(i);
          return place ? (
            <Artwork key={slide.ref.id} item={slide} place={place} moved={previous !== null} />
          ) : null;
        })}
        {/* Fades that keep the words readable on any artwork. They stay put. */}
        <div className="absolute inset-0 bg-linear-to-t from-ink-950 via-ink-950/75 via-40% to-ink-950/10" />
        <div className="absolute inset-0 bg-linear-to-r from-ink-950/80 to-transparent to-60% max-lg:hidden" />
        {items.map((slide, i) => {
          const place = placeOf(i);
          return place && !slide.banner && slide.cover ? (
            <FrontCover
              key={slide.ref.id}
              sources={[slide.cover, ...refCovers(slide.ref)]}
              motion={motion(place, previous !== null)}
            />
          ) : null;
        })}
      </div>

      <div className="shell flex min-h-[34rem] flex-col justify-end gap-8 pb-8 pt-40 short:min-h-0! short:pt-20! lg:min-h-[38rem] lg:flex-row lg:items-end lg:justify-between lg:pb-12">
        <div data-hold className="min-w-0 max-w-2xl grow">
          {/* Every title takes up its space here, so a longer one never moves the page. */}
          <div className="grid items-end">
            {items.map((slide, i) =>
              i === index ? (
                <div
                  key={slide.ref.id}
                  className={`col-start-1 row-start-1 min-w-0 ${previous === null ? "" : "hero-words"}`}
                >
                  <h1 className={TITLE}>{slide.ref.title}</h1>
                  <Summary item={slide} />
                </div>
              ) : (
                <div
                  key={slide.ref.id}
                  aria-hidden="true"
                  className="invisible col-start-1 row-start-1 min-w-0"
                >
                  <p className={TITLE}>{slide.ref.title}</p>
                  <Summary item={slide} />
                </div>
              ),
            )}
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            {item.aired === 0 ? null : <WatchButton anime={item.ref} size="lg" />}
            <Link href={`/anime/${item.ref.id}`} className={button("secondary", "lg")}>
              Details
            </Link>
          </div>
        </div>

        <ul
          data-hold
          aria-label="Choose a featured title"
          className="grid max-w-lg grid-cols-5 gap-2 lg:w-72 lg:shrink-0 lg:grid-cols-1 lg:gap-0.5"
        >
          {items.map((other, i) => (
            <li key={other.ref.id}>
              <button
                type="button"
                onClick={() => show(i, i < index)}
                aria-current={i === index ? "true" : undefined}
                aria-label={other.ref.title}
                className="group relative flex w-full items-center gap-3 rounded-card text-left text-fg-muted transition-colors hover:text-fg aria-[current]:text-fg lg:p-1.5 lg:hover:bg-ink-800/80 lg:aria-[current]:bg-ink-800"
              >
                <span className="relative aspect-2/3 w-full shrink-0 overflow-hidden rounded-card opacity-60 ring-sakura-500 group-hover:opacity-100 group-aria-[current]:opacity-100 group-aria-[current]:ring-2 lg:w-9 lg:rounded-sm lg:group-aria-[current]:ring-0">
                  <Cover
                    sources={refCovers(other.ref)}
                    sizes="(max-width: 1024px) 96px, 36px"
                    small
                  />
                </span>
                <span className="line-clamp-2 text-sm font-semibold max-lg:hidden">
                  {other.ref.title}
                </span>
                {i === index && moving ? (
                  <span
                    onAnimationEnd={() => show(next, false)}
                    className="hero-clock absolute inset-x-1 bottom-1 h-1 origin-left rounded-full bg-sakura-500 lg:inset-x-1.5 lg:bottom-0 lg:h-0.5"
                  />
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const TITLE =
  "font-display line-clamp-3 text-4xl font-extrabold leading-[0.98] tracking-tight wrap-break-word min-[22rem]:text-5xl sm:text-6xl lg:text-7xl short:lg:text-6xl low:text-4xl!";

function Summary({ item }: { item: HeroItem }) {
  return (
    <>
      <p className="mt-4 text-sm font-medium text-fg-muted">{item.meta}</p>
      {item.synopsis ? (
        <p className="mt-3 line-clamp-3 short:line-clamp-2 max-w-prose text-fg-muted">{item.synopsis}</p>
      ) : null}
    </>
  );
}

/** Where the wide banner takes the portrait cover's place. */
const WIDE = "(min-width: 64rem)";

const MOTION = { current: "hero-enter", leaving: "hero-leave", waiting: "invisible" };

/** The very first picture is simply there, so nothing moves before a change. */
const motion = (place: NonNullable<Place>, moved: boolean) =>
  moved || place === "waiting" ? MOTION[place] : "";

/**
 * Wide banner on large screens, the portrait cover on phones. Without a banner
 * the cover would be stretched far past its size on a large screen, so there it
 * becomes a blurred background, with `FrontCover` on top.
 */
function Artwork({
  item,
  place,
  moved,
}: {
  item: HeroItem;
  place: NonNullable<Place>;
  /** False until the first change. */
  moved: boolean;
}) {
  const covers = [item.cover, ...refCovers(item.ref)];
  const banner = useArtwork([item.banner]);
  // The banner is better than nothing on a phone, too.
  const portrait = useArtwork([...covers, item.banner]);
  const common = {
    alt: "",
    sizes: "100vw",
    loading: "eager",
    // The first one is the largest thing on the page, so it must not wait its turn.
    fetchPriority: place === "waiting" ? "low" : "high",
  } as const;
  const wide = banner.src
    ? getImageProps({ ...common, src: banner.src, width: 1920, height: 800 }).props
    : null;
  const tall = portrait.src
    ? getImageProps({ ...common, src: portrait.src, width: 828, height: 1242 }).props
    : null;
  const onError = () => {
    if (wide && window.matchMedia(WIDE).matches) banner.onError();
    else portrait.onError();
  };

  return (
    <div
      className={`absolute inset-0 overflow-hidden bg-ink-900 ${motion(place, moved)}`}
    >
      {tall ? (
        <picture>
          {/* Without resized copies there is no `srcSet`, only the picture itself. */}
          {wide ? <source media={WIDE} srcSet={wide.srcSet ?? wide.src} sizes="100vw" /> : null}
          <img
            {...tall}
            alt=""
            // One that failed before the page was ready to hear about it.
            ref={(img) => {
              if (img?.complete && img.naturalWidth === 0 && img.currentSrc) onError();
            }}
            onError={onError}
            className={`size-full object-cover object-[50%_20%] lg:object-center ${wide ? "" : "lg:scale-110 lg:blur-2xl"}`}
          />
        </picture>
      ) : null}
    </div>
  );
}

/**
 * The sharp cover of a title without a banner, above the fades so they don't
 * darken it. It sits between the words and the list, which only leave room for
 * it on wide screens. Lazy, so smaller screens never download it.
 */
function FrontCover({
  sources,
  motion,
}: {
  sources: ArtworkSources;
  motion: string;
}) {
  return (
    <div className={`absolute inset-0 max-xl:hidden ${motion}`}>
      <div className="shell flex h-full items-end justify-end pb-12">
        <span className="relative mr-80 aspect-2/3 w-48 overflow-hidden rounded-card 2xl:w-56">
          <Cover
            sources={sources}
            sizes="224px"
          />
        </span>
      </div>
    </div>
  );
}
