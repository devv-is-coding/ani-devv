"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

import { button } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
import { clockTime } from "@/lib/format";
import { useHydrated } from "@/lib/hooks/use-now";
import { PLAYBACK_RATES } from "@/lib/library/logic";
import type { FileSource } from "@/lib/streaming";

import type { PlayerEvents } from "./types";
import { useVideoSource } from "./use-video-source";

const HIDE_AFTER_MS = 3000;
const SKIP_SECONDS = 10;

interface Props extends PlayerEvents {
  source: FileSource;
  title: string;
  startAt: number;
  autoPlay: boolean;
  rate: number;
  onRate(rate: number): void;
  /** Language of the audio track picked last, here or in another episode. */
  audioLanguage: string | null;
  onAudioLanguage(language: string): void;
  previousHref: string | null;
  nextHref: string | null;
}

/** Our own player, for direct streams. Everything it does works from the keyboard. */
export function VideoPlayer({
  source,
  title,
  startAt,
  autoPlay,
  rate,
  onRate,
  audioLanguage,
  onAudioLanguage,
  previousHref,
  nextHref,
  onTime,
  onPause,
  onEnded,
  onFail,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const touched = useRef(false);
  /** Set by the first play. Before it, loading and resuming move the time too. */
  const started = useRef(false);

  const { tracks, setLevel, setAudio, setSubtitle } = useVideoSource(
    videoRef,
    source,
    startAt,
    onFail,
    audioLanguage,
  );
  const canPopOut = useHydrated() && document.pictureInPictureEnabled === true;

  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(true);
  const [time, setTime] = useState(startAt);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [settings, setSettings] = useState(false);
  const [active, setActive] = useState(true);

  const showControls = active || !playing || settings;

  const wake = useCallback(() => {
    setActive(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setActive(false), HIDE_AFTER_MS);
  }, []);
  useEffect(() => () => clearTimeout(hideTimer.current), []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    // A refused play() shows the paused controls, which is the right state.
    if (video.paused) void video.play().catch(() => {});
    else video.pause();
  }, []);

  const seekTo = useCallback((seconds: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration)) return;
    video.currentTime = Math.min(Math.max(seconds, 0), video.duration);
    setTime(video.currentTime);
    // Reported now: the new spot may still be loading when someone leaves.
    if (started.current) onTime(video.currentTime, video.duration);
  }, [onTime]);

  const toggleFullscreen = useCallback(() => {
    const root = rootRef.current;
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (root?.requestFullscreen) void root.requestFullscreen().catch(() => {});
    else {
      // iPhones only allow the video itself to go full screen.
      (videoRef.current as { webkitEnterFullscreen?(): void } | null)?.webkitEnterFullscreen?.();
    }
  }, []);

  const togglePictureInPicture = useCallback(() => {
    // The browser refuses until the video has loaded. Pressing it again then works.
    if (document.pictureInPictureElement) void document.exitPictureInPicture().catch(() => {});
    else void videoRef.current?.requestPictureInPicture().catch(() => {});
  }, []);

  const changeVolume = useCallback((value: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = Math.min(Math.max(value, 0), 1);
    video.muted = video.volume === 0;
  }, []);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === rootRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
      // Loading a stream resets the rate to this one.
      videoRef.current.defaultPlaybackRate = rate;
    }
  }, [rate]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement;
      if (target.closest("input, select, textarea, [contenteditable], dialog")) return;
      const video = videoRef.current;
      if (!video) return;
      const onButton = target.closest("button, a") !== null;

      const step = PLAYBACK_RATES.indexOf(rate);
      const actions: Record<string, () => void> = {
        k: togglePlay,
        j: () => seekTo(video.currentTime - SKIP_SECONDS),
        l: () => seekTo(video.currentTime + SKIP_SECONDS),
        arrowleft: () => seekTo(video.currentTime - 5),
        arrowright: () => seekTo(video.currentTime + 5),
        m: () => (video.muted = !video.muted),
        f: toggleFullscreen,
        c: () => {
          if (tracks.subtitles.length > 0) {
            setSubtitle(tracks.subtitle ? null : tracks.subtitles[0].key);
          }
        },
        "<": () => onRate(PLAYBACK_RATES[Math.max(step - 1, 0)]),
        ">": () => onRate(PLAYBACK_RATES[Math.min(step + 1, PLAYBACK_RATES.length - 1)]),
      };
      // Space presses a focused button, and arrows scroll the page elsewhere.
      if (!onButton) actions[" "] = togglePlay;
      if (rootRef.current?.contains(target)) {
        actions.arrowup = () => changeVolume(video.volume + 0.1);
        actions.arrowdown = () => changeVolume(video.volume - 0.1);
      }
      const action = actions[event.key.toLowerCase()];
      if (!action) return;
      event.preventDefault();
      action();
      wake();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [changeVolume, onRate, rate, seekTo, setSubtitle, toggleFullscreen, togglePlay, tracks, wake]);

  // Not in the last second: the button would be gone before anyone could press it.
  const skip = source.skips?.find(({ from, to }) => time >= from && time < to - 1);

  const share = (value: number) => `${duration > 0 ? (value / duration) * 100 : 0}%`;

  return (
    <div
      ref={rootRef}
      role="region"
      aria-label={`Video player: ${title}`}
      onPointerMove={(event) => event.pointerType !== "touch" && wake()}
      onFocus={wake}
      className={`@container relative aspect-video w-full low:max-h-[calc(100svh-4rem)] overflow-hidden bg-black ${showControls ? "" : "cursor-none"}`}
    >
      <video
        ref={videoRef}
        playsInline
        preload="metadata"
        autoPlay={autoPlay}
        // Only asked for when needed: hosts without CORS would refuse the video.
        crossOrigin={source.subtitles.length > 0 ? "anonymous" : undefined}
        className="size-full"
        onPointerDown={(event) => {
          touched.current = event.pointerType === "touch";
        }}
        onClick={() => {
          if (settings) setSettings(false);
          else if (!touched.current) togglePlay();
          else if (showControls && playing) setActive(false);
          else wake();
        }}
        onDoubleClick={() => !touched.current && toggleFullscreen()}
        onPlay={() => {
          started.current = true;
          setPlaying(true);
          wake();
        }}
        onPause={() => {
          setPlaying(false);
          onPause();
        }}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onCanPlay={() => setWaiting(false)}
        onSeeked={() => setWaiting(false)}
        onDurationChange={(event) => setDuration(event.currentTarget.duration || 0)}
        onTimeUpdate={(event) => {
          const video = event.currentTarget;
          setTime(video.currentTime);
          if (started.current) onTime(video.currentTime, video.duration);
        }}
        onProgress={(event) => {
          const { buffered: ranges, currentTime } = event.currentTarget;
          for (let i = 0; i < ranges.length; i++) {
            if (ranges.start(i) <= currentTime && currentTime <= ranges.end(i)) {
              setBuffered(ranges.end(i));
            }
          }
        }}
        onVolumeChange={(event) => {
          setVolume(event.currentTarget.volume);
          setMuted(event.currentTarget.muted);
        }}
        onEnded={onEnded}
        onError={(event) => {
          // hls.js reports its own errors. This is for files the browser plays.
          if (event.currentTarget.getAttribute("src") === source.url) {
            onFail("The video couldn't be loaded.");
          }
        }}
      >
        {source.subtitles.map((track) => (
          <track
            key={track.url}
            kind="subtitles"
            src={track.url}
            srcLang={track.language}
            label={track.label}
          />
        ))}
      </video>

      {waiting ? (
        <div role="status" className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="size-12 animate-spin rounded-full border-4 border-white/25 border-t-white" />
          <span className="sr-only">{time > startAt ? "Buffering" : "Loading video"}</span>
        </div>
      ) : !playing ? (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          onClick={togglePlay}
          className="absolute inset-0 m-auto hidden size-18 place-items-center rounded-full bg-sakura-500 text-ink-950 transition-colors hover:bg-sakura-400 @2xl:grid"
        >
          <Icon name="play" className="size-9" />
        </button>
      ) : null}

      {/* One row can't hold every control on a small player, so the main ones are here. */}
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-18 top-0 flex items-center justify-center text-white transition-opacity duration-200 focus-within:opacity-100 @2xl:hidden ${showControls ? "" : "opacity-0"}`}
      >
        <div
          className={`flex items-center rounded-full bg-ink-950/60 @sm:gap-2 ${showControls ? "pointer-events-auto" : ""}`}
        >
          {/* On the smallest, these two are only in the row under the player. */}
          <span className="hidden @md:block">
            {previousHref ? <ControlLink icon="previous" label="Previous episode" href={previousHref} /> : null}
          </span>
          <Control icon="back10" label="Back 10 seconds" onClick={() => seekTo(time - SKIP_SECONDS)} />
          <button
            type="button"
            aria-label={playing ? "Pause" : "Play"}
            onClick={togglePlay}
            className={`grid size-14 place-items-center rounded-full bg-sakura-500 text-ink-950 ${waiting ? "invisible" : ""}`}
          >
            <Icon name={playing ? "pause" : "play"} className="size-7" />
          </button>
          <Control icon="forward10" label="Forward 10 seconds" onClick={() => seekTo(time + SKIP_SECONDS)} />
          <span className="hidden @md:block">
            {nextHref ? <ControlLink icon="next" label="Next episode" href={nextHref} /> : null}
          </span>
        </div>
      </div>

      {skip ? (
        <button
          type="button"
          onClick={() => seekTo(skip.to)}
          className={`${button("secondary", "sm")} absolute right-1 top-1 z-1 max-@2xl:min-h-11 max-@sm:px-2! @2xl:bottom-24 @2xl:right-5 @2xl:top-auto`}
        >
          {skip.kind === "intro" ? "Skip intro" : "Skip credits"}
        </button>
      ) : null}

      <div
        className={`absolute inset-x-0 bottom-0 bg-linear-to-t from-black/90 to-transparent px-2 pb-1 transition-opacity duration-200 focus-within:opacity-100 @2xl:px-4 @2xl:pb-2 @2xl:pt-14 in-[:fullscreen]:pb-[max(0.5rem,env(safe-area-inset-bottom))]! in-[:fullscreen]:pl-[max(1rem,env(safe-area-inset-left))]! in-[:fullscreen]:pr-[max(1rem,env(safe-area-inset-right))]! ${showControls ? "" : "pointer-events-none opacity-0"}`}
      >
        <input
          type="range"
          aria-label="Seek"
          aria-valuetext={`${clockTime(time)} of ${clockTime(duration)}`}
          min={0}
          max={duration || 1}
          step="any"
          value={Math.min(time, duration || 1)}
          disabled={duration === 0}
          onChange={(event) => seekTo(Number(event.target.value))}
          className="scrub w-full"
          style={{ "--played": share(time), "--buffered": share(buffered) } as CSSProperties}
        />
        <div className="flex items-center text-white">
          <span className="hidden @2xl:flex">
            <Control icon={playing ? "pause" : "play"} label={playing ? "Pause" : "Play"} onClick={togglePlay} />
            {previousHref ? <ControlLink icon="previous" label="Previous episode" href={previousHref} /> : null}
            {nextHref ? <ControlLink icon="next" label="Next episode" href={nextHref} /> : null}
            <Control icon="back10" label="Back 10 seconds" onClick={() => seekTo(time - SKIP_SECONDS)} />
            <Control icon="forward10" label="Forward 10 seconds" onClick={() => seekTo(time + SKIP_SECONDS)} />
          </span>
          <Control
            icon={muted ? "muted" : "volume"}
            label={muted ? "Unmute" : "Mute"}
            onClick={() => {
              const video = videoRef.current;
              if (!video) return;
              video.muted = !video.muted;
              if (!video.muted && video.volume === 0) video.volume = 0.5;
            }}
          />
          <input
            type="range"
            aria-label="Volume"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(event) => changeVolume(Number(event.target.value))}
            className="scrub hidden w-20 @3xl:block"
            style={{ "--played": `${(muted ? 0 : volume) * 100}%`, "--buffered": "0%" } as CSSProperties}
          />
          <span className="ml-2 whitespace-nowrap text-xs tabular-nums @2xl:text-sm">
            {clockTime(time)} / {clockTime(duration)}
          </span>

          <span className="ml-auto flex">
            {tracks.subtitles.length > 0 ? (
              <Control
                icon="captions"
                label="Subtitles"
                pressed={tracks.subtitle !== null}
                onClick={() =>
                  setSubtitle(tracks.subtitle ? null : tracks.subtitles[0].key)
                }
              />
            ) : null}
            <Control
              icon="settings"
              label="Player settings"
              expanded={settings}
              onClick={() => setSettings(!settings)}
            />
            {canPopOut ? (
              <span className="hidden @sm:block">
                <Control
                  icon="pictureInPicture"
                  label="Picture in picture"
                  onClick={togglePictureInPicture}
                />
              </span>
            ) : null}
            <Control
              icon={fullscreen ? "exitFullscreen" : "fullscreen"}
              label={fullscreen ? "Exit full screen" : "Full screen"}
              onClick={toggleFullscreen}
            />
          </span>
        </div>
      </div>

      {settings ? (
        <div
          onKeyDown={(event) => event.key === "Escape" && setSettings(false)}
          className="absolute bottom-14 right-2 z-1 max-h-[calc(100%-4rem)] w-64 space-y-2 overflow-y-auto overscroll-contain rounded-card bg-ink-900/95 p-3 text-sm @2xl:bottom-16 @2xl:right-4"
        >
          <Choice label="Speed" value={String(rate)} onChange={(v) => onRate(Number(v))}>
            {PLAYBACK_RATES.map((r) => (
              <option key={r} value={r}>
                {r === 1 ? "Normal" : `${r}×`}
              </option>
            ))}
          </Choice>
          {tracks.levels.length > 1 ? (
            <Choice label="Quality" value={String(tracks.level)} onChange={(v) => setLevel(Number(v))}>
              <option value="-1">Auto</option>
              {tracks.levels.map(({ index, label }) => (
                <option key={index} value={index}>
                  {label}
                </option>
              ))}
            </Choice>
          ) : null}
          {tracks.audio.length > 1 ? (
            <Choice
              label="Audio"
              value={String(tracks.audioIndex)}
              onChange={(v) => {
                setAudio(Number(v));
                const language = tracks.audio[Number(v)]?.language;
                if (language) onAudioLanguage(language);
              }}
            >
              {tracks.audio.map(({ index, label }) => (
                <option key={index} value={index}>
                  {label}
                </option>
              ))}
            </Choice>
          ) : null}
          {tracks.subtitles.length > 0 ? (
            <Choice label="Subtitles" value={tracks.subtitle ?? ""} onChange={(v) => setSubtitle(v || null)}>
              <option value="">Off</option>
              {tracks.subtitles.map(({ key, label }) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Choice>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const CONTROL =
  "inline-grid size-11 shrink-0 place-items-center rounded-card text-white/85 transition-colors hover:text-white";

function Control({
  icon,
  label,
  onClick,
  pressed,
  expanded,
}: {
  icon: IconName;
  label: string;
  onClick(): void;
  pressed?: boolean;
  expanded?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      aria-expanded={expanded}
      onClick={onClick}
      className={`${CONTROL} ${pressed ? "text-sakura-400!" : ""}`}
    >
      <Icon name={icon} className="size-6" />
    </button>
  );
}

function ControlLink({ icon, label, href }: { icon: IconName; label: string; href: string }) {
  return (
    <Link href={href} aria-label={label} title={label} className={CONTROL}>
      <Icon name={icon} className="size-6" />
    </Link>
  );
}

function Choice({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
  children: ReactNode;
}) {
  return (
    <label className="flex items-center justify-between gap-4">
      <span className="text-fg-muted">{label}</span>
      <select
        className="field min-h-10! w-36! text-sm!"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
    </label>
  );
}
