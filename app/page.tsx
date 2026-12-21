import type { Metadata } from "next";
import { Suspense } from "react";

import { LiveUpdates } from "@/components/live-updates";
import { AdSlot } from "@/components/ads/ad-slot";
import {
  AnimeGridSkeleton,
  AnimeIndex,
  AnimeRail,
  AnimeRailSkeleton,
  LeadGrid,
  RankedRail,
} from "@/components/anime/anime-grid";
import { Hero, type HeroItem } from "@/components/home/hero";
import {
  ReleaseList,
  ReleaseListSkeleton,
} from "@/components/home/release-list";
import { ContinueWatching } from "@/components/library/continue-row";
import { Recommended } from "@/components/library/recommended";
import { Section } from "@/components/ui/section";
import {
  getAiringSoon,
  getCurrentSeason,
  getFeatured,
  getLatestReleases,
  getSection,
  getVersions,
  versionOf,
  SECTIONS,
  type Section as LiveSection,
} from "@/lib/anime";
import { orWhenVisited } from "@/lib/anime/build";
import { metaLine, scoreOutOfTen, seasonLabel, toRef, toRelease } from "@/lib/format";
import { airedCount } from "@/lib/streaming/episodes";

export const metadata: Metadata = { alternates: { canonical: "/" } };
// Checks in development that this route produces an instant static shell from
// every entry point, rather than us assuming the boundaries are placed correctly.
export const instant = true;

/**
 * Cached sections render during prerender and land in the static shell. The
 * personal ones are filled in by the browser, since only it knows the library.
 */
export default function HomePage() {
  return (
    <>
      <Suspense fallback={<div className="shimmer h-[34rem] short:h-[28rem]! lg:h-[38rem]" />}>
        <FeaturedSection />
      </Suspense>

      <Suspense fallback={null}>
        <Live />
      </Suspense>

      <div className="shell">
        <AdSlot placement="home-leaderboard" className="mt-8" adsAllowed={false} />

        <ContinueWatching />

        <div className="grid gap-x-12 lg:grid-cols-2">
          <Suspense fallback={<GuideFallback title="Latest episodes" />}>
            <LatestSection />
          </Suspense>
          <Suspense fallback={<GuideFallback title="Airing next" />}>
            <AiringNextSection />
          </Suspense>
        </div>

        <Suspense fallback={<RailFallback title="Trending now" />}>
          <TrendingSection />
        </Suspense>

        <Recommended />

        <Suspense fallback={<GridFallback title="This season" />}>
          <SeasonSection />
        </Suspense>

        <Suspense fallback={<RailFallback title="Coming up" />}>
          <UpcomingSection />
        </Suspense>

        <Suspense fallback={<GridFallback title="All-time popular" />}>
          <PopularSection />
        </Suspense>

        <Suspense fallback={<RailFallback title="Recently added" />}>
          <RecentSection />
        </Suspense>
      </div>
    </>
  );
}

const LIVE: LiveSection[] = ["airing", "trending", "season", "upcoming", "popular", "recent"];

/** Loads a section again when the catalog has something new for it. */
async function Live() {
  const versions = await getVersions();
  const version = versionOf(versions, LIVE.flatMap((section) => [...SECTIONS[section]]));
  return <LiveUpdates sections={LIVE} version={version} />;
}

/** The hero shows the first of these, and "Trending now" all of them. */
const HERO_TITLES = 5;

async function FeaturedSection() {
  const { now, items } = await orWhenVisited(() => getFeatured());
  const hero = items.slice(0, HERO_TITLES).map((anime): HeroItem => {
    const score = scoreOutOfTen(anime.averageScore);
    return {
      ref: toRef(anime),
      banner: anime.bannerImage,
      cover: anime.coverImage.extraLarge,
      meta: [score ? `${score} out of 10` : null, metaLine(anime), anime.genres.slice(0, 3).join(", ")]
        .filter(Boolean)
        .join(" · "),
      synopsis: anime.description?.slice(0, 320) ?? "",
      aired: airedCount(anime, now),
    };
  });
  return hero.length > 0 ? <Hero items={hero} /> : null;
}

async function LatestSection() {
  const { now, entries } = await orWhenVisited(() => getLatestReleases(7));
  if (entries.length === 0) return null;
  return (
    <Section title="Latest episodes" href="/schedule" hrefLabel="Schedule">
      <ReleaseList kind="released" now={now} releases={entries.map(toRelease)} />
    </Section>
  );
}

async function AiringNextSection() {
  const { now, entries } = await orWhenVisited(() => getAiringSoon(7));
  if (entries.length === 0) return null;
  return (
    <Section title="Airing next" className="max-lg:mt-10">
      <ReleaseList kind="upcoming" now={now} releases={entries.map(toRelease)} />
    </Section>
  );
}

async function TrendingSection() {
  // The same cached list as the hero, so the two always agree.
  const { items } = await orWhenVisited(() => getFeatured());
  return (
    <Section offscreen title="Trending now" subtitle="by followers on Kitsu" href="/search?sort=trending">
      <RankedRail label="Trending now" items={items} />
    </Section>
  );
}

async function SeasonSection() {
  const { season, year } = await getCurrentSeason();
  const { items } = await orWhenVisited(() =>
    getSection("season", { season, seasonYear: year, sort: "popularity", perPage: 9 }),
  );
  return (
    <Section
      offscreen
      className="[--tall:142rem] sm:[--tall:66rem] lg:[--tall:54rem]"
      title="This season"
      subtitle={seasonLabel(season, year)}
      href={`/search?season=${season}&year=${year}`}
    >
      <LeadGrid items={items} />
    </Section>
  );
}

async function UpcomingSection() {
  const { items } = await orWhenVisited(() =>
    getSection("upcoming", { status: "upcoming", sort: "popularity", perPage: 14 }),
  );
  return (
    <Section offscreen title="Coming up" href="/search?status=upcoming&sort=popularity">
      <AnimeRail
        label="Coming up"
        items={items}
        note={(anime) =>
          anime.season && anime.seasonYear
            ? seasonLabel(anime.season, anime.seasonYear)
            : "Date to be announced"
        }
      />
    </Section>
  );
}

async function PopularSection() {
  const { items } = await orWhenVisited(() =>
    getSection("popular", { sort: "popularity", perPage: 12 }),
  );
  return (
    <Section
      offscreen
      className="[--tall:73rem] sm:[--tall:38rem] lg:[--tall:27rem]"
      title="All-time popular"
      href="/search?sort=popularity"
    >
      <AnimeIndex items={items} />
    </Section>
  );
}

async function RecentSection() {
  const { items } = await orWhenVisited(() =>
    getSection("recent", { sort: "recent", perPage: 24 }),
  );
  return (
    <Section
      offscreen
      title="Recently added"
      subtitle="New in the catalogue"
      href="/search?sort=recent"
    >
      <AnimeRail label="Recently added" items={items.slice(0, 14)} />
    </Section>
  );
}

function GuideFallback({ title }: { title: string }) {
  return (
    <Section title={title}>
      <ReleaseListSkeleton count={7} />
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
