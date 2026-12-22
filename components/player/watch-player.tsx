"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useOnLeave } from "@/lib/hooks/use-on-leave";
import { progressKey, recordPlayback, resumePosition } from "@/lib/library/logic";
import { saveNow, updateLibrary, updatePreferences, useLibraryState } from "@/lib/library/store";
import type { AnimeRef } from "@/lib/library/types";
import type { PlayableSource } from "@/lib/streaming";

import { EmbedPlayer } from "./embed-player";
import { VideoPlayer } from "./video-player";

const SAVE_EVERY_MS = 10_000;
/** Opening a page and leaving again shouldn't end up in someone's history. */
const MIN_WATCHED_SECONDS = 5;
const NEXT_AFTER_SECONDS = 8;

/** Set when one episode leads into the next, so the next starts by itself. */
let continuePlaying = false;

const AUDIO = { sub: "Sub", dub: "Dub" };

/** Picks a source, keeps the place, and leads into the next episode. */
export function WatchPlayer({
  anime,
  episode,
  title,
  sources,
  previousHref,
  nextHref,
}: {
  anime: AnimeRef;
  episode: number;
  title: string;
  sources: PlayableSource[];
  previousHref: string | null;
  nextHref: string | null;
}) {
  const router = useRouter();
  const phase = useLibraryState((s) => s.phase);
  const preferences = useLibraryState((s) => s.preferences);
  const progress = useLibraryState((s) => s.library.progress[progressKey(anime.id, episode)]);

  const [sourceIndex, setSourceIndex] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);
  const [autoPlay, setAutoPlay] = useState(() => continuePlaying);

  const latest = useRef({ position: 0, duration: 0, savedAt: 0 });
  const source = sources[sourceIndex] ?? sources[0];

  const save = useCallback(({ later = false } = {}) => {
    const { position, duration } = latest.current;
    if (position < MIN_WATCHED_SECONDS) return;
    latest.current.savedAt = Date.now();
    updateLibrary(
      (library, now) => recordPlayback(library, { anime, episode, position, duration }, now),
      { later },
    );
  }, [anime, episode]);

  useEffect(() => {
    continuePlaying = false;
    const onHide = () => {
      if (document.visibilityState !== "hidden") return;
      save();
      void saveNow();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      save();
    };
  }, [save]);

  // A new player, which takes the old one with its sound out of the page. Whoever comes
  // back finds it stopped, at the saved place.
  useOnLeave(() => {
    setAttempt((n) => n + 1);
    setAutoPlay(false);
    setEnded(false);
  });

  const onTime = useCallback(
    (position: number, duration: number) => {
      const state = latest.current;
      state.position = position;
      state.duration = duration;
      if (state.savedAt === 0) state.savedAt = Date.now();
      else if (Date.now() - state.savedAt >= SAVE_EVERY_MS) save({ later: true });
    },
    [save],
  );
  const onEnded = useCallback(() => {
    latest.current.position = latest.current.duration;
    save();
    setEnded(true);
  }, [save]);
  const onPause = useCallback(() => save(), [save]);
  const onRate = useCallback((playbackRate: number) => updatePreferences({ playbackRate }), []);
  const onAudioLanguage = useCallback(
    (audioLanguage: string) => updatePreferences({ audioLanguage }),
    [],
  );

  function restart(index: number) {
    if (!Number.isInteger(index) || index < 0 || index >= sources.length) return;
    save();
    setSourceIndex(index);
    setFailure(null);
    setEnded(false);
    setAttempt((n) => n + 1);
  }

  return (
    <div>
      <div className="relative">
        {phase === "loading" ? (
          // The saved position decides where playback starts, so wait for it.
          <div className="shimmer aspect-video w-full low:max-h-[calc(100svh-4rem)]" />
        ) : failure ? (
          <div role="alert" className="grid aspect-video w-full place-items-center bg-ink-900 px-6">
            <div className="max-w-md text-center">
              <p className="font-display text-xl font-bold">This source isn&apos;t working</p>
              <p className="mt-2 text-sm text-fg-muted">
                {failure}
                {sources.length > 1
                  ? " Pick another source below, or try again later."
                  : " Please try again later."}
              </p>
              <button
                type="button"
                onClick={() => restart(sourceIndex)}
                className={`${button("primary")} mt-5`}
              >
                Try again
              </button>
            </div>
          </div>
        ) : (
          <Player
            key={`${source.id}-${attempt}`}
            source={source}
            title={title}
            resumeAt={resumePosition(progress)}
            autoPlay={autoPlay}
            rate={preferences.playbackRate}
            onRate={onRate}
            audioLanguage={preferences.audioLanguage}
            onAudioLanguage={onAudioLanguage}
            previousHref={previousHref}
            nextHref={nextHref}
            onTime={onTime}
            onPause={onPause}
            onEnded={onEnded}
            onFail={setFailure}
          />
        )}
        {ended && nextHref && !failure ? (
          <UpNext
            automatic={preferences.autoplayNext}
            onGo={() => {
              continuePlaying = true;
              router.push(nextHref);
            }}
            onCancel={() => setEnded(false)}
          />
        ) : null}
      </div>

      {phase === "error" ? (
        <p role="alert" className="mt-3 text-sm text-warn">
          Your library didn&apos;t load, so your place isn&apos;t being saved. Reload the page to try
          again.
        </p>
      ) : null}
      {source.notice ? (
        <p className="mt-3 text-sm text-warn">
          {source.provider === "samples"
            ? source.notice
            : "This option may not be available. Try another."}
        </p>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        {sources.length > 1 ? (
          <label className="flex items-center gap-3">
            <span className="text-fg-muted">Source</span>
            <select
              className="field min-h-10! w-auto! text-sm!"
              value={String(sourceIndex)}
              onChange={(event) => restart(Number(event.target.value))}
            >
              {sources.map((s, index) => (
                <option key={s.id} value={index}>
                  Option {index + 1}
                  {s.audio ? ` (${AUDIO[s.audio]})` : ""}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span className="text-fg-muted">
            Source: Option {sourceIndex + 1}
            {source.audio ? ` (${AUDIO[source.audio]})` : ""}
          </span>
        )}
        <label className="flex min-h-10 cursor-pointer items-center gap-2 text-fg-muted pointer-coarse:min-h-11">
          <input
            type="checkbox"
            className="size-4.5 accent-sakura-500"
            checked={preferences.autoplayNext}
            disabled={phase !== "ready"}
            onChange={(event) => updatePreferences({ autoplayNext: event.target.checked })}
          />
          Play the next episode automatically
        </label>
      </div>
    </div>
  );
}

type PlayerProps = Omit<React.ComponentProps<typeof VideoPlayer>, "source" | "startAt"> & {
  source: PlayableSource;
  resumeAt: number;
};

/** Reads the saved position once. Later saves must not restart the stream. */
function Player({ source, resumeAt, ...props }: PlayerProps) {
  const [startAt] = useState(resumeAt);
  if (source.kind === "embed") return <EmbedPlayer source={source} title={props.title} onFail={props.onFail} />;
  return <VideoPlayer source={source} startAt={startAt} {...props} />;
}

function UpNext({
  automatic,
  onGo,
  onCancel,
}: {
  automatic: boolean;
  onGo(): void;
  onCancel(): void;
}) {
  const [left, setLeft] = useState(NEXT_AFTER_SECONDS);
  const goRef = useRef(onGo);
  useEffect(() => {
    goRef.current = onGo;
  });

  useEffect(() => {
    if (!automatic) return;
    const timer = setInterval(() => setLeft((n) => n - 1), 1000);
    return () => clearInterval(timer);
  }, [automatic]);
  useEffect(() => {
    if (left === 0) goRef.current();
  }, [left]);

  return (
    <div className="absolute inset-0 z-10 grid place-items-center bg-ink-950/90 px-6 text-center">
      <div>
        <p className="font-display text-2xl font-bold">
          {automatic ? `Next episode in ${Math.max(left, 0)}` : "That was the episode"}
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <button type="button" onClick={onGo} className={button("primary")}>
            <Icon name="play" />
            Next episode
          </button>
          <button type="button" onClick={onCancel} className={button("secondary")}>
            {automatic ? "Cancel" : "Stay here"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Prev and next under the player, for every kind of source. */
export function EpisodeNav({
  previousHref,
  nextHref,
}: {
  previousHref: string | null;
  nextHref: string | null;
}) {
  return (
    <nav aria-label="Episodes" className="flex gap-2">
      {previousHref ? (
        <Link href={previousHref} className={button("secondary", "sm")}>
          <Icon name="left" className="size-4" />
          Previous
        </Link>
      ) : null}
      {nextHref ? (
        <Link href={nextHref} className={button("secondary", "sm")}>
          Next
          <Icon name="right" className="size-4" />
        </Link>
      ) : null}
    </nav>
  );
}
