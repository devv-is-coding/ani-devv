import { Suspense } from "react";

import { AdSlot } from "@/components/ads/ad-slot";
import {
  AnimeGrid,
  AnimeGridSkeleton,
  AnimeRail,
  AnimeRailSkeleton,
} from "@/components/anime/anime-grid";
import { Section } from "@/components/ui/section";
import { getAiringSoon, getCurrentSeason, getTrending } from "@/lib/anime";
import { seasonLabel } from "@/lib/format";

// Validates at dev and build time that this route produces an instant static
// shell from every entry point, rather than us assuming the boundaries are
// placed correctly.
export const unstable_instant = { prefetch: "static" };

export default function HomePage() {
  return (
    <>
      <Hero />

      {/*
       * Cached sections render during prerender and land in the static shell.
       * The airing rail is short-lived, so it streams behind a fallback — the
       * shape PPR is built around.
       */}
      <Suspense fallback={<RailFallback title="Airing next" />}>
        <AiringSoonSection />
      </Suspense>

      <Suspense fallback={<GridFallback title="Trending now" />}>
        <TrendingSection />
      </Suspense>

      <AdSlot placement="home-in-feed" className="mb-14" />

      <Suspense fallback={<GridFallback title="This season" />}>
        <SeasonalSection />
      </Suspense>
    </>
  );
}

function Hero() {
  return (
    <div className="mb-14 pt-6 sm:pt-12">
      <p className="mb-3 font-jp text-sm tracking-[0.2em] text-sakura-400">
        アニメを見つけよう
      </p>
      <h1 className="max-w-3xl font-display text-4xl font-bold leading-[1.1] tracking-tight sm:text-6xl">
        Find your next <span className="text-gradient">obsession</span> — and
        where to watch it.
      </h1>
      <p className="mt-5 max-w-xl text-base text-fg-muted">
        Trending and seasonal anime, updated continuously. Every title links
        straight to the services that legally stream it.
      </p>
    </div>
  );
}

/**
 * Countdowns are only meaningful next to a fresh clock, so this data is cached
 * for minutes and carries its own reference time — see `getAiringSoon`.
 */
async function AiringSoonSection() {
  const { now, items } = await getAiringSoon(12, 48);

  if (items.length === 0) return null;

  return (
    <Section
      title="Airing next"
      subtitle="Episodes dropping in the next 48 hours"
    >
      <AnimeRail items={items} now={now} />
    </Section>
  );
}

async function TrendingSection() {
  const items = await getTrending(12);

  return (
    <Section title="Trending now" href="/search?sort=trending">
      {/* No `now`: this data is cached for hours, so a countdown would drift. */}
      <AnimeGrid items={items} priorityCount={6} />
    </Section>
  );
}

async function SeasonalSection() {
  const { season, year, items } = await getCurrentSeason(12);

  return (
    <Section
      title="This season"
      subtitle={seasonLabel(season, year)}
      href={`/search?season=${season}&year=${year}`}
    >
      <AnimeGrid items={items} priorityCount={0} />
    </Section>
  );
}

function GridFallback({ title }: { title: string }) {
  return (
    <Section title={title}>
      <AnimeGridSkeleton count={12} />
    </Section>
  );
}

function RailFallback({ title }: { title: string }) {
  return (
    <Section title={title}>
      <AnimeRailSkeleton count={8} />
    </Section>
  );
}
