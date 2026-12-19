import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AdSlot } from "@/components/ads/ad-slot";
import { WatchLinks } from "@/components/anime/watch-links";
import { Badge } from "@/components/ui/badge";
import { getAnimeById, isNotFound } from "@/lib/anime";
import type { AnimeDetail } from "@/lib/anime/types";
import {
  displayTitle,
  formatLabel,
  metaLine,
  scoreOutOfTen,
  secondaryTitle,
  statusLabel,
} from "@/lib/format";

/**
 * Instant-navigation validation.
 *
 * This route reads `params`, so validation needs concrete values to render
 * against — hence `runtime` with a sample rather than `static`. Id 1 is Cowboy
 * Bebop, the oldest and most stable entry in AniList's catalogue, so the sample
 * won't rot out from under the build.
 */
export const unstable_instant = {
  prefetch: "static",
  samples: [{ params: { id: "1" } }],
};

/** Parsed once here so both the page and metadata reject junk ids identically. */
function parseId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) notFound();
  return id;
}

async function loadAnime(id: number): Promise<AnimeDetail> {
  try {
    return await getAnimeById(id);
  } catch (error) {
    if (isNotFound(error)) notFound();
    throw error;
  }
}

export async function generateMetadata(
  props: PageProps<"/anime/[id]">,
): Promise<Metadata> {
  const { id } = await props.params;

  try {
    const anime = await loadAnime(parseId(id));
    const title = displayTitle(anime.title);
    const cover = anime.coverImage.extraLarge ?? anime.coverImage.large;

    return {
      title,
      description:
        anime.description?.slice(0, 160) ??
        `Where to watch ${title}, plus details and ratings.`,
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
      {props.params.then(({ id }) => <AnimeDetailContent rawId={id} />)}
    </Suspense>
  );
}

async function AnimeDetailContent({ rawId }: { rawId: string }) {
  const anime = await loadAnime(parseId(rawId));

  const title = displayTitle(anime.title);
  const secondary = secondaryTitle(anime.title);
  const score = scoreOutOfTen(anime.averageScore);
  const cover = anime.coverImage.extraLarge ?? anime.coverImage.large;
  const accent = anime.coverImage.color ?? undefined;

  return (
    <article
      style={accent ? ({ "--accent": accent } as React.CSSProperties) : undefined}
    >
      {anime.bannerImage ? (
        <div className="relative -mx-4 mb-8 h-44 overflow-hidden sm:h-64">
          <Image
            src={anime.bannerImage}
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/50 to-transparent" />
        </div>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
        <div className="mx-auto w-40 shrink-0 sm:w-52 lg:mx-0 lg:w-full">
          {cover ? (
            <Image
              src={cover}
              alt={`Cover art for ${title}`}
              width={460}
              height={690}
              priority
              sizes="(max-width: 1024px) 208px, 220px"
              className="w-full rounded-card ring-1 ring-white/10 accent-glow"
            />
          ) : null}
        </div>

        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Badge tone={anime.status === "airing" ? "airing" : "neutral"}>
              {statusLabel(anime.status)}
            </Badge>
            <Badge>{formatLabel(anime.format)}</Badge>
            {score ? <Badge tone="score">★ {score}</Badge> : null}
          </div>

          <h1 className="font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
            {title}
          </h1>
          {secondary ? (
            <p className="mt-1.5 font-jp text-base text-fg-subtle">{secondary}</p>
          ) : null}

          <p className="mt-3 text-sm text-fg-muted">{metaLine(anime)}</p>

          {anime.studios.length > 0 ? (
            <p className="mt-1 text-sm text-fg-subtle">
              {anime.studios.map((s) => s.name).join(", ")}
            </p>
          ) : null}

          {anime.genres.length > 0 ? (
            <ul className="mt-5 flex flex-wrap gap-2">
              {anime.genres.map((genre) => (
                <li key={genre}>
                  <Badge tone="accent">{genre}</Badge>
                </li>
              ))}
            </ul>
          ) : null}

          {/* The core feature: link out to licensed services, never embed. */}
          <section className="mt-8">
            <h2 className="rule-accent font-display text-lg font-bold">
              Where to watch
            </h2>
            <WatchLinks links={anime.streamingLinks} />
          </section>

          {anime.description ? (
            <section className="mt-8">
              <h2 className="rule-accent font-display text-lg font-bold">
                Synopsis
              </h2>
              <p className="max-w-2xl whitespace-pre-line text-sm leading-relaxed text-fg-muted">
                {anime.description}
              </p>
            </section>
          ) : null}

          {anime.trailer ? (
            <section className="mt-8">
              <h2 className="rule-accent font-display text-lg font-bold">
                Trailer
              </h2>
              <a
                href={anime.trailer.url}
                target="_blank"
                rel="noopener noreferrer"
                className="glass inline-flex items-center gap-3 rounded-card p-3 transition-transform hover:-translate-y-0.5"
              >
                {anime.trailer.thumbnail ? (
                  <Image
                    src={anime.trailer.thumbnail}
                    alt=""
                    width={120}
                    height={68}
                    className="rounded-md"
                  />
                ) : null}
                <span className="pr-2 text-sm font-medium">
                  Watch on {anime.trailer.site}{" "}
                  <span aria-hidden="true">↗</span>
                </span>
              </a>
            </section>
          ) : null}

          <AdSlot placement="detail-sidebar" className="mt-10" />
        </div>
      </div>
    </article>
  );
}

/** Mirrors the loaded layout so streaming in doesn't reflow the page. */
function DetailSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-8 lg:grid-cols-[220px_1fr]">
      <div className="mx-auto w-40 sm:w-52 lg:mx-0 lg:w-full">
        <div className="shimmer aspect-2/3 rounded-card" />
      </div>
      <div className="min-w-0 space-y-4">
        <div className="shimmer h-5 w-40 rounded-full" />
        <div className="shimmer h-9 w-3/4 rounded" />
        <div className="shimmer h-4 w-1/2 rounded" />
        <div className="space-y-2 pt-6">
          <div className="shimmer h-3.5 w-full rounded" />
          <div className="shimmer h-3.5 w-11/12 rounded" />
          <div className="shimmer h-3.5 w-4/5 rounded" />
        </div>
      </div>
    </div>
  );
}
