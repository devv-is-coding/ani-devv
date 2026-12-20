import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";

import { AdSlot } from "@/components/ads/ad-slot";
import { Cover } from "@/components/anime/cover";
import { AnimeRail } from "@/components/anime/anime-grid";
import { EpisodeList } from "@/components/anime/episode-list";
import { NextEpisode } from "@/components/anime/next-episode";
import { TrailerButton } from "@/components/anime/trailer-button";
import { WatchLinks } from "@/components/anime/watch-links";
import { LiveUpdates } from "@/components/live-updates";
import { LibraryActions } from "@/components/library/library-actions";
import { WatchButton } from "@/components/library/watch-button";
import { Badge } from "@/components/ui/badge";
import { button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Section } from "@/components/ui/section";
import { SECTIONS, getVersions, versionOf } from "@/lib/anime";
import { loadAnime } from "@/lib/anime/load";
import type { AnimeDetail } from "@/lib/anime/types";
import { requestTime } from "@/lib/clock";
import {
  displayTitle,
  formatLabel,
  fuzzyDate,
  scoreOutOfTen,
  seasonLabel,
  statusLabel,
  toRef,
} from "@/lib/format";
import { browseHref } from "@/lib/search-params";
import { getEpisodes } from "@/lib/streaming";
import { airedCount } from "@/lib/streaming/episodes";

export const instant = true;

export async function generateMetadata(
  props: PageProps<"/anime/[id]">,
): Promise<Metadata> {
  const { id } = await props.params;
  try {
    const anime = await loadAnime(id);
    const title = displayTitle(anime.title);
    const cover = anime.coverImage.extraLarge ?? anime.coverImage.large;

    return {
      title,
      description:
        anime.description?.slice(0, 160) ??
        `Where to watch ${title}, plus episodes and details.`,
      alternates: { canonical: `/anime/${anime.id}` },
      openGraph: {
        title,
        type: "video.tv_show",
        images: cover ? [{ url: cover }] : undefined,
      },
    };
  } catch {
    // Metadata must never take the page down; the page renders its own error.
    return { title: "Anime" };
  }
}

/**
 * There is no `generateStaticParams`, so `id` is request-time only and awaiting
 * `params` suspends. Resolving it inline inside a `<Suspense>` boundary lets the
 * page frame prerender into the static shell while the title streams in.
 */
export default function AnimeDetailPage(props: PageProps<"/anime/[id]">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      {props.params.then(({ id }) => (
        <AnimeDetailContent rawId={id} />
      ))}
    </Suspense>
  );
}

async function AnimeDetailContent({ rawId }: { rawId: string }) {
  const anime = await loadAnime(rawId);
  const now = await requestTime();
  const version = versionOf(await getVersions(anime.id), SECTIONS.title);
  const episodes = await getEpisodes(anime, now);
  // Shown when nobody knows how far a show got, since then some may well be out.
  const watchable = episodes.length > 0 || airedCount(anime, now) === null;

  const ref = toRef(anime);
  const title = displayTitle(anime.title);
  const cover = anime.coverImage.extraLarge ?? anime.coverImage.large;
  const originals = [anime.title.romaji, anime.title.native].filter(
    (name): name is string => Boolean(name) && name !== title,
  );

  return (
    <article>
      <LiveUpdates sections={["title"]} version={version} anime={anime.id} />
      <div className="relative isolate">
        <Backdrop anime={anime} />
        <div className="shell grid gap-x-10 gap-y-6 pb-10 pt-24 sm:pt-36 md:grid-cols-[13rem_1fr] md:items-end lg:grid-cols-[16rem_1fr] lg:pt-48">
          <div className="relative aspect-2/3 w-36 overflow-hidden rounded-card bg-ink-850 shadow-[0_24px_48px_-16px_oklch(0_0_0/0.9)] sm:w-44 md:w-full">
            <Cover
              src={cover}
              alt={`Cover art for ${title}`}
              preload
              sizes="(max-width: 768px) 176px, 256px"
            />
          </div>

          <div className="min-w-0">
            <h1 className="text-4xl font-extrabold leading-none tracking-tight sm:text-5xl lg:text-6xl">
              {title}
            </h1>
            {originals.length > 0 ? (
              <p className="mt-3 font-jp text-fg-muted">{originals.join(" · ")}</p>
            ) : null}
            <Facts anime={anime} />
            {anime.nextAiringEpisode ? (
              <NextEpisode {...anime.nextAiringEpisode} className="mt-3 text-sm font-semibold text-airing" />
            ) : null}

            <div className="mt-6 flex flex-wrap items-center gap-2">
              {watchable ? <WatchButton anime={ref} /> : null}
              <Trailer anime={anime} title={title} />
              <LibraryActions anime={ref} />
            </div>
          </div>
        </div>
      </div>

      <div className="shell grid gap-x-12 gap-y-12 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-12">
          {anime.description ? (
            <section>
              <h2 className="mb-3 text-2xl font-bold">Synopsis</h2>
              <p className="max-w-prose whitespace-pre-line leading-relaxed text-fg-muted">
                {anime.description}
              </p>
            </section>
          ) : null}

          <section>
            <h2 className="mb-3 text-2xl font-bold">Episodes</h2>
            {episodes.length > 0 ? (
              <EpisodeList anime={ref} episodes={episodes} />
            ) : (
              <p className="text-sm text-fg-muted">
                {watchable
                  ? "It isn't known yet how many episodes are out."
                  : "Not out yet. Save it to My List to find it again when it starts."}
              </p>
            )}
          </section>
        </div>

        <aside className="space-y-10">
          <section>
            <h2 className="mb-3 text-xl font-bold">Official services</h2>
            <WatchLinks links={anime.streamingLinks} />
          </section>
          <Details anime={anime} />
          <AdSlot placement="detail-sidebar" />
        </aside>
      </div>

      <div className="shell">
        {anime.relations.length > 0 ? (
          <Section offscreen title="Related">
            <AnimeRail
              label="Related"
              items={uniqueById(anime.relations.map((r) => r.anime))}
              note={(item) => anime.relations.find((r) => r.anime.id === item.id)?.relation}
            />
          </Section>
        ) : null}
        {anime.recommendations.length > 0 ? (
          <Section offscreen title="You might also like">
            <AnimeRail label="You might also like" items={uniqueById(anime.recommendations)} />
          </Section>
        ) : null}
      </div>
    </article>
  );
}

const uniqueById = <T extends { id: number }>(items: T[]): T[] => [
  ...new Map(items.map((item) => [item.id, item])).values(),
];

/** The wide banner. Titles without one get a flat panel in the cover's colour. */
function Backdrop({ anime }: { anime: AnimeDetail }) {
  return (
    <div className="absolute inset-x-0 top-0 -z-10 h-72 overflow-hidden sm:h-96 lg:h-[30rem]">
      {anime.bannerImage ? (
        <Image src={anime.bannerImage} alt="" fill preload fetchPriority="high" sizes="100vw" className="object-cover" />
      ) : (
        <div
          className="size-full opacity-25"
          style={{ backgroundColor: anime.coverImage.color ?? "var(--color-ink-700)" }}
        />
      )}
      <div className="absolute inset-0 bg-linear-to-t from-ink-950 via-ink-950/70 to-ink-950/20" />
    </div>
  );
}

function Facts({ anime }: { anime: AnimeDetail }) {
  const score = scoreOutOfTen(anime.averageScore);
  const facts = [
    formatLabel(anime.format),
    anime.season && anime.seasonYear ? seasonLabel(anime.season, anime.seasonYear) : null,
    anime.episodes ? `${anime.episodes} episode${anime.episodes === 1 ? "" : "s"}` : null,
    anime.duration ? `${anime.duration} min` : null,
  ].filter((fact) => fact && fact !== "—");

  return (
    <div className="mt-4 space-y-3 text-sm text-fg-muted">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Badge tone={anime.status === "airing" ? "airing" : "neutral"}>
          {statusLabel(anime.status)}
        </Badge>
        {score ? (
          <span>
            <span className="font-semibold tabular-nums text-warn">{score}</span> out of 10
          </span>
        ) : null}
        {facts.map((fact) => (
          <span key={fact}>{fact}</span>
        ))}
      </p>
      {anime.genres.length > 0 ? (
        <ul className="flex flex-wrap gap-x-5">
          {anime.genres.map((genre) => (
            <li key={genre}>
              <Link
                href={browseHref({ genre })}
                className="inline-flex min-h-7 items-center font-semibold text-fg underline pointer-coarse:min-h-11 decoration-ink-600 underline-offset-4 hover:decoration-sakura-500"
              >
                {genre}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Trailer({ anime, title }: { anime: AnimeDetail; title: string }) {
  if (!anime.trailer) return null;
  if (anime.trailer.site === "youtube") {
    return <TrailerButton videoId={anime.trailer.id} title={title} />;
  }
  return (
    <a
      href={anime.trailer.url}
      target="_blank"
      rel="noopener noreferrer"
      className={button("secondary")}
    >
      <Icon name="external" className="size-4" />
      Trailer<span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function Details({ anime }: { anime: AnimeDetail }) {
  const start = fuzzyDate(anime.startDate);
  const end = fuzzyDate(anime.endDate);
  const rows: Array<[string, ReactNode]> = [
    ["Aired", start && end && start !== end ? `${start} to ${end}` : start],
    ["Studio", anime.studios.map((s) => s.name).join(", ")],
    ["Also known as", anime.synonyms.slice(0, 6).join(", ")],
  ];
  const known = rows.filter(([, value]) => value);
  if (known.length === 0) return null;
  return (
    <section>
      <h2 className="mb-3 text-xl font-bold">Details</h2>
      <dl className="space-y-3 text-sm">
        {known.map(([label, value]) => (
          <div key={label}>
            <dt className="text-fg-subtle">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Mirrors the loaded layout so streaming in doesn't reflow the page. */
function DetailSkeleton() {
  return (
    <div aria-hidden="true" className="shell">
      <div className="grid gap-x-10 gap-y-6 pb-10 pt-24 sm:pt-36 md:grid-cols-[13rem_1fr] md:items-end lg:grid-cols-[16rem_1fr] lg:pt-48">
        <div className="shimmer aspect-2/3 w-36 rounded-card sm:w-44 md:w-full" />
        <div className="space-y-4">
          <div className="shimmer h-14 w-3/4 rounded-sm" />
          <div className="shimmer h-5 w-1/2 rounded-sm" />
          <div className="shimmer h-11 w-80 max-w-full rounded-card" />
        </div>
      </div>
      <div className="max-w-prose space-y-2.5">
        <div className="shimmer h-4 w-full rounded-sm" />
        <div className="shimmer h-4 w-11/12 rounded-sm" />
        <div className="shimmer h-4 w-4/5 rounded-sm" />
      </div>
    </div>
  );
}
