"use client";

import { useEffect, useRef, useState } from "react";

import { Icon } from "@/components/ui/icon";
import type { YouTubeSource } from "@/lib/streaming";
import { nextIndex, parseEpisodeNumber } from "@/lib/streaming/youtube-match";

import type { PlayerEvents } from "./types";

/** The parts of YouTube's IFrame API used here. */
interface YTPlayer {
  cuePlaylist(options: { listType: "playlist"; list: string }): void;
  cueVideoById(options: { videoId: string; startSeconds?: number }): void;
  playVideo(): void;
  getPlaylist(): string[] | null;
  getCurrentTime(): number;
  getDuration(): number;
  getVideoData?(): { title?: string; video_id?: string };
  destroy(): void;
}
interface YTApi {
  Player: new (
    element: HTMLElement,
    options: {
      host: string;
      width: string;
      height: string;
      playerVars: Record<string, string | number>;
      events: {
        onReady(): void;
        onStateChange(event: { data: number }): void;
        onError(event: { data: number }): void;
      };
    },
  ) => YTPlayer;
}
declare global {
  interface Window {
    YT?: YTApi & { ready?(callback: () => void): void };
  }
}

const ENDED = 0;
const PLAYING = 1;
const PAUSED = 2;
const CUED = 5;

let api: Promise<YTApi> | null = null;

function loadApi(): Promise<YTApi> {
  api ??= new Promise<YTApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onload = () => window.YT?.ready?.(() => resolve(window.YT as YTApi));
    script.onerror = () => {
      api = null;
      script.remove();
      reject(new Error("YouTube is unreachable"));
    };
    document.head.append(script);
  });
  return api;
}

const ERRORS: Record<number, string> = {
  100: "This video was removed from YouTube.",
  101: "The channel doesn't allow this video to play outside YouTube, or not in your country.",
  150: "The channel doesn't allow this video to play outside YouTube, or not in your country.",
};

/**
 * Official playlists, in YouTube's own player and with YouTube's own controls.
 * Nothing is requested from YouTube until the viewer presses play.
 */
export function YouTubePlayer({
  source,
  episode,
  startAt,
  title,
  ...events
}: PlayerEvents & {
  source: YouTubeSource;
  episode: number;
  startAt: number;
  title: string;
}) {
  const [started, setStarted] = useState(false);

  if (started) {
    return <Embed source={source} episode={episode} startAt={startAt} {...events} />;
  }
  return (
    <button
      type="button"
      onClick={() => setStarted(true)}
      className="group grid aspect-video w-full place-items-center bg-ink-900 text-center"
    >
      <span className="flex flex-col items-center gap-4 px-6">
        <span className="grid size-18 place-items-center rounded-full bg-sakura-500 text-ink-950 transition-colors group-hover:bg-sakura-400">
          <Icon name="play" className="size-9" />
        </span>
        <span className="text-sm text-fg-muted">
          <span className="sr-only">Play {title}. </span>
          Plays from {source.label} on YouTube. YouTube&apos;s own terms and cookies apply.
        </span>
      </span>
    </button>
  );
}

function Embed({
  source,
  episode,
  startAt,
  onTime,
  onPause,
  onEnded,
  onFail,
}: PlayerEvents & { source: YouTubeSource; episode: number; startAt: number }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const eventsRef = useRef<PlayerEvents>({ onTime, onPause, onEnded, onFail });
  useEffect(() => {
    eventsRef.current = { onTime, onPause, onEnded, onFail };
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let player: YTPlayer | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    let found = false;

    const report = () => {
      if (player && found) eventsRef.current.onTime(player.getCurrentTime(), player.getDuration());
    };
    const fail = (message: string) => {
      if (!stopped) eventsRef.current.onFail(message);
    };

    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    /** The title takes a moment to arrive after a video is cued. */
    async function titleOf(player: YTPlayer, videoId: string) {
      for (let i = 0; i < 20 && !stopped; i++) {
        const data = player.getVideoData?.();
        if (data?.video_id === videoId && data.title) return data.title;
        await wait(150);
      }
      return "";
    }

    async function findEpisode(player: YTPlayer, ids: string[]) {
      const tried = new Set<number>();
      let index: number | null = episode - 1;
      while (index !== null && index < ids.length) {
        tried.add(index);
        player.cueVideoById({ videoId: ids[index], startSeconds: startAt });
        const number = parseEpisodeNumber(await titleOf(player, ids[index]));
        if (stopped) return;
        // A title without a number: trust the playlist's order.
        if (number === null || number === episode) {
          found = true;
          player.playVideo();
          return;
        }
        index = nextIndex({ episode, count: ids.length, index, found: number, tried });
      }
      fail(`Episode ${episode} isn't in this official playlist.`);
    }

    loadApi()
      .then((YT) => {
        if (stopped) return;
        // YouTube replaces the element it is given, so React mustn't own it.
        const mount = document.createElement("div");
        host.replaceChildren(mount);
        let searching = false;
        player = new YT.Player(mount, {
          host: "https://www.youtube-nocookie.com",
          width: "100%",
          height: "100%",
          playerVars: { playsinline: 1, rel: 0, origin: window.location.origin },
          events: {
            onReady: () =>
              player?.cuePlaylist({ listType: "playlist", list: source.playlistId }),
            onStateChange: ({ data }) => {
              if (stopped || !player) return;
              if (data === CUED && !searching) {
                searching = true;
                const ids = player.getPlaylist() ?? [];
                if (ids.length === 0) fail("This official playlist is empty or private.");
                else void findEpisode(player, ids);
              }
              clearInterval(timer);
              if (data === PLAYING) timer = setInterval(report, 1000);
              if (data === PAUSED) {
                report();
                eventsRef.current.onPause();
              }
              if (data === ENDED && found) eventsRef.current.onEnded();
            },
            onError: ({ data }) => fail(ERRORS[data] ?? "YouTube couldn't play this video."),
          },
        });
      })
      .catch(() => fail("YouTube couldn't be reached."));

    return () => {
      stopped = true;
      clearInterval(timer);
      player?.destroy();
      host.replaceChildren();
    };
  }, [source.playlistId, episode, startAt]);

  return <div ref={hostRef} className="aspect-video w-full bg-black [&_iframe]:size-full" />;
}
