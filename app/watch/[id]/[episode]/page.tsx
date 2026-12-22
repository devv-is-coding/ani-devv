import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Artwork } from "@/components/anime/artwork";
import { EpisodeList } from "@/components/anime/episode-list";
import { NextEpisode } from "@/components/anime/next-episode";
import { WatchLinks } from "@/components/anime/watch-links";
import { LibraryActions } from "@/components/library/library-actions";
import { WatchedButton } from "@/components/library/watched-button";
import { EpisodeNav, WatchPlayer } from "@/components/player/watch-player";
import { button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { coversOf } from "@/lib/anime/artwork";
import { loadAnime, parseEpisode } from "@/lib/anime/load";
import type { AnimeDetail } from "@/lib/anime/types";
import { requestTime } from "@/lib/clock";
import { displayTitle, toRef } from "@/lib/format";
import { leavePageOut } from "@/lib/shared/page-mark";
import { getEpisodes, getWatchOptions, type WatchOptions } from "@/lib/streaming";
import { episodeState } from "@/lib/streaming/episodes";
import { lookupLinks } from "@/lib/streaming/lookup";

export const instant = true;

export async function generateMetadata(
  props: PageProps<"/watch/[id]/[episode]">,
): Promise<Metadata> {
  const { id, episode } = await props.params;
  // The anime's own page is the one to find in a search engine.
  const robots = { index: false, follow: true };
  try {
    const number = parseEpisode(episode);
    const anime = await loadAnime(id);
    return { title: `${displayTitle(anime.title)}, episode ${number}`, robots };
  } catch {
    return { title: "Watch", robots };
  }
}

export default function WatchPage(props: PageProps<"/watch/[id]/[episode]">) {
  return (
    <Suspense fallback={<WatchSkeleton />}>
      {props.params.then(({ id, episode }) => (
        <WatchContent rawId={id} rawEpisode={episode} />
      ))}
    </Suspense>
  );
}

const LAYOUT =
  "mx-auto w-full max-w-[110rem] lg:grid lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-6 lg:px-6 lg:pt-6";

async function WatchContent({ rawId, rawEpisode }: { rawId: string; rawEpisode: string }) {
  const number = parseEpisode(rawEpisode);
  const anime = await loadAnime(rawId);
  const now = await requestTime();
  // Beyond the last episode there will ever be.
  if (anime.episodes !== null && number > anime.episodes) {
    leavePageOut("missing");
    notFound();
  }

  const [episodes, options] = await Promise.all([
    getEpisodes(anime, now),
    getWatchOptions(anime, number),
  ]);
  if (options.failed) leavePageOut("failed");
  const ref = toRef(anime);
  const title = displayTitle(anime.title);
  const released = episodeState(anime, number, now) !== "upcoming";
  const playerSources: WatchOptions["sources"] = options.sources.map((source, index) => ({
    ...source,
    id: `source-${index + 1}`,
    provider: "stream",
    label: `Option ${index + 1}`,
    notice:
      source.provider === "samples"
        ? "Sample film for testing the player. This is not the anime."
        : source.notice
          ? "This option may not be available. Try another."
          : undefined,
  }));
  const seasons = anime.relations.filter(
    ({ relation, anime: other }) =>
      (relation === "Prequel" || relation === "Sequel") && other.status !== "upcoming",
  );
  const name = episodes[number - 1]?.title;

  const href = (n: number) => `/watch/${anime.id}/${n}`;
  const previousHref = number > 1 ? href(number - 1) : null;
  const nextHref = number < episodes.length ? href(number + 1) : null;

  return (
    <div className={LAYOUT}>
      <div className="min-w-0">
        {!released ? (
          <NotReleased anime={anime} number={number} />
        ) : options.sources.length > 0 ? (
          <div className="max-lg:[&>div>p]:px-4 max-lg:[&>div>div:last-child]:px-4 md:max-lg:[&>div>p]:px-8 md:max-lg:[&>div>div:last-child]:px-8">
            <WatchPlayer
              key={`${anime.id}-${number}`}
              anime={ref}
              episode={number}
              title={`${title}, episode ${number}`}
              sources={playerSources}
              previousHref={previousHref}
              nextHref={nextHref}
            />
          </div>
        ) : (
          <WatchElsewhere anime={anime} number={number} options={options} />
        )}

        <div className="px-4 pt-5 md:px-8 lg:px-0">
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
            <div className="min-w-0">
              <h1 className="text-2xl font-bold sm:text-3xl">
                Episode {number}
                {name ? `: ${name}` : ""}
              </h1>
              <Link
                href={`/anime/${anime.id}`}
                className="mt-1 inline-flex min-h-8 items-center font-semibold pointer-coarse:min-h-11 text-fg-muted underline decoration-ink-600 underline-offset-4 hover:text-fg"
              >
                {title}
              </Link>
            </div>
            <EpisodeNav previousHref={previousHref} nextHref={nextHref} />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {released ? <WatchedButton anime={ref} episode={number} /> : null}
            <LibraryActions anime={ref} />
          </div>
        </div>
      </div>

      <aside className="px-4 pt-10 md:px-8 lg:px-0 lg:pt-0">
        {episodes.length > 0 ? (
          <section>
            <h2 className="mb-2 text-xl font-bold">Episodes</h2>
            <EpisodeList
              anime={ref}
              episodes={episodes}
              current={number}
              className="max-h-[min(36rem,65svh)] overflow-y-auto lg:max-h-[36rem] pointer-fine:overscroll-contain"
            />
          </section>
        ) : null}
        {seasons.length > 0 ? (
          <section className="mt-10">
            <h2 className="mb-2 text-xl font-bold">Other seasons</h2>
            <ul>
              {seasons.map(({ relation, anime: other }) => (
                <li key={other.id} className="border-t border-ink-800">
                  <Link
                    href={`/watch/${other.id}/1`}
                    className="group flex min-h-13 items-center justify-between gap-4 py-2 text-sm"
                  >
                    <span className="line-clamp-2 font-medium group-hover:text-sakura-400">
                      {displayTitle(other.title)}
                    </span>
                    <span className="shrink-0 text-xs text-fg-subtle">{relation}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {options.sources.length > 0 && options.services.length > 0 ? (
          <section className="mt-10">
            <h2 className="mb-3 text-xl font-bold">Official services</h2>
            <WatchLinks links={options.services} />
          </section>
        ) : null}
      </aside>
    </div>
  );
}

/** The stage when there is nothing to play: the artwork, and what to do instead. */
function Stage({ anime, children }: { anime: AnimeDetail; children: React.ReactNode }) {
  return (
    <div className="relative isolate flex min-h-96 items-end overflow-hidden bg-ink-900 lg:aspect-video lg:max-h-[44rem] lg:w-full">
      <Artwork
        sources={[anime.bannerImage, ...coversOf(anime.coverImage)]}
        alt=""
        fill
        preload
        fetchPriority="high"
        sizes="(max-width: 1024px) 100vw, 1300px"
        className="-z-10 object-cover"
      />
      <div className="absolute inset-0 -z-10 bg-linear-to-t from-ink-950 via-ink-950/85 to-ink-950/40" />
      <div className="w-full max-w-2xl px-4 py-5 sm:py-8 md:px-8">{children}</div>
    </div>
  );
}

/** No source can play here, so the licensed services are the way to watch it. */
function WatchElsewhere({
  anime,
  number,
  options: { services, failed },
}: {
  anime: AnimeDetail;
  number: number;
  options: WatchOptions;
}) {
  const official = services.map((service) => ({
    key: String(service.id),
    label: service.note ? `${service.site}, ${service.note}` : service.site,
    url: service.url,
  }));
  const known = official.length > 0;
  const links = known
    ? official.slice(0, 8)
    : lookupLinks(displayTitle(anime.title)).map(({ site, url }) => ({
        key: site,
        label: `Search ${site}`,
        url,
      }));

  let heading = `Watch episode ${number} on an official service`;
  let text =
    "This site doesn't have the rights to play it here. Watch it there, then tick it off to keep your place.";
  if (failed) {
    if (!known) heading = "The player couldn't load";
    text = known
      ? "We couldn't check whether it plays here. Watch it there, or reload this page in a minute."
      : "We couldn't check for a video just now. Reload this page in a minute, or look the title up on an official service.";
  } else if (!known) {
    heading = `Find episode ${number} on an official service`;
    text =
      "We don't have a direct link for this title yet, so these open a search. Watched it? Tick it off to keep your place.";
  }

  return (
    <Stage anime={anime}>
      <p className="font-display text-2xl font-bold sm:text-3xl">{heading}</p>
      <p className="mt-2 max-w-prose text-sm text-fg-muted">{text}</p>
      <ul className="mt-5 flex flex-wrap gap-2">
        {links.map((link, i) => (
          <li key={link.key}>
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className={button(known && i === 0 ? "primary" : "secondary")}
            >
              {link.label}
              <Icon name="external" className="size-4" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
    </Stage>
  );
}

function NotReleased({ anime, number }: { anime: AnimeDetail; number: number }) {
  return (
    <Stage anime={anime}>
      <p className="font-display text-2xl font-bold sm:text-3xl">
        Episode {number} isn&apos;t out yet
      </p>
      {anime.nextAiringEpisode ? (
        <NextEpisode {...anime.nextAiringEpisode} className="mt-2 text-sm font-semibold text-airing" />
      ) : (
        <p className="mt-2 text-sm text-fg-muted">No release date has been announced.</p>
      )}
    </Stage>
  );
}

function WatchSkeleton() {
  return (
    <div aria-hidden="true" className={LAYOUT}>
      <div>
        <div className="shimmer aspect-video max-h-[44rem] w-full" />
        <div className="space-y-3 px-4 pt-5 md:px-8 lg:px-0">
          <div className="shimmer h-9 w-2/3 rounded-sm" />
          <div className="shimmer h-5 w-1/3 rounded-sm" />
        </div>
      </div>
      <div className="px-4 pt-10 md:px-8 lg:px-0 lg:pt-0">
        <div className="shimmer h-96 rounded-card" />
      </div>
    </div>
  );
}
