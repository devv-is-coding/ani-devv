"use client";

import type Hls from "hls.js";
import { useEffect, useRef, useState, type RefObject } from "react";

import type { FileSource } from "@/lib/streaming";

export interface TrackOption {
  /** "external:0" or "stream:2". */
  key: string;
  label: string;
}

export interface SourceTracks {
  /** Heights, e.g. 1080. Keyed by level index. */
  levels: Array<{ index: number; label: string }>;
  /** -1 means automatic. */
  level: number;
  audio: Array<{ index: number; label: string; language: string | null }>;
  audioIndex: number;
  subtitles: TrackOption[];
  /** Null when subtitles are off. */
  subtitle: string | null;
}

const START_TIMEOUT_MS = 25_000;

const NONE: SourceTracks = {
  levels: [],
  level: -1,
  audio: [],
  audioIndex: -1,
  subtitles: [],
  subtitle: null,
};

/**
 * Attaches a stream to a <video> and exposes the choices it offers.
 *
 * HLS goes through hls.js where the browser supports it, because that is what
 * makes quality and audio selectable. iPhones play HLS themselves. The library
 * is only downloaded when an HLS stream is opened.
 */
export function useVideoSource(
  videoRef: RefObject<HTMLVideoElement | null>,
  source: FileSource,
  startAt: number,
  onFail: (message: string) => void,
  audioLanguage: string | null,
) {
  const hlsRef = useRef<Hls | null>(null);
  const [tracks, setTracks] = useState<SourceTracks>(() => ({
    ...NONE,
    subtitles: source.subtitles.map((track, i) => ({
      key: `external:${i}`,
      label: track.label,
    })),
  }));
  // The stream must not restart when a parent re-renders with a new callback, or
  // when another audio track is picked.
  const failRef = useRef(onFail);
  const languageRef = useRef(audioLanguage);
  useEffect(() => {
    failRef.current = onFail;
  });

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let stopped = false;
    let hls: Hls | null = null;

    // A host that accepts the request and never answers causes no error event.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expectStart = () => {
      if (video.readyState > 0 || timer) return;
      timer = setTimeout(
        () => failRef.current("The stream is taking too long to start."),
        START_TIMEOUT_MS,
      );
    };
    const onStarted = () => clearTimeout(timer);
    // Phones may load nothing at all before play is pressed, which isn't a failure.
    video.addEventListener("play", expectStart);
    video.addEventListener("loadedmetadata", onStarted);

    const playDirectly = () => {
      video.src = source.url;
      video.addEventListener(
        "loadedmetadata",
        () => {
          if (startAt > 0 && startAt < video.duration) video.currentTime = startAt;
        },
        { once: true },
      );
    };

    async function attach(video: HTMLVideoElement) {
      const { default: Hls } = await import("hls.js");
      if (stopped) return;
      if (!Hls.isSupported()) {
        if (video.canPlayType("application/vnd.apple.mpegurl")) playDirectly();
        else failRef.current("This browser can't play this stream.");
        return;
      }

      const player = new Hls({
        startPosition: startAt > 0 ? startAt : -1,
        capLevelToPlayerSize: true,
        ...(languageRef.current ? { audioPreference: { lang: languageRef.current } } : {}),
      });
      hls = player;
      hlsRef.current = player;
      const patch = (change: Partial<SourceTracks>) =>
        setTracks((current) => ({ ...current, ...change }));

      player.on(Hls.Events.MANIFEST_PARSED, () =>
        patch({
          // Several levels can share a height at different bitrates. Keep the best.
          levels: [
            ...new Map(
              player.levels.map((level, index) => [level.height, { index, label: `${level.height}p` }]),
            ).values(),
          ]
            .filter((level) => level.label !== "0p")
            .reverse(),
        }),
      );
      player.on(Hls.Events.AUDIO_TRACKS_UPDATED, () =>
        patch({
          audio: player.audioTracks.map((track, index) => ({
            index,
            label: track.name || track.lang || `Track ${index + 1}`,
            language: track.lang || null,
          })),
          audioIndex: player.audioTrack,
        }),
      );
      player.on(Hls.Events.AUDIO_TRACK_SWITCHED, (_event, { id }) => patch({ audioIndex: id }));
      player.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_event, { subtitleTracks }) =>
        setTracks((current) => ({
          ...current,
          subtitles: [
            ...current.subtitles.filter((track) => track.key.startsWith("external:")),
            ...subtitleTracks.map((track, index) => ({
              key: `stream:${index}`,
              label: track.name || track.lang || `Track ${index + 1}`,
            })),
          ],
        })),
      );
      player.on(Hls.Events.SUBTITLE_TRACK_SWITCH, (_event, { id }) => {
        if (id >= 0) patch({ subtitle: `stream:${id}` });
      });

      let recoveries = 0;
      player.on(Hls.Events.ERROR, (_event, data) => {
        // hls.js already retried anything that isn't fatal.
        if (!data.fatal) return;
        const manifest = data.details.startsWith("manifest");
        if (recoveries++ < 2 && !manifest) {
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) return player.recoverMediaError();
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) return player.startLoad();
        }
        failRef.current(
          data.type === Hls.ErrorTypes.NETWORK_ERROR
            ? "The stream couldn't be reached."
            : "This browser couldn't play the stream.",
        );
      });

      expectStart();
      player.loadSource(source.url);
      player.attachMedia(video);
    }

    if (source.kind === "mp4") playDirectly();
    else attach(video).catch(() => failRef.current("The player couldn't be loaded."));

    return () => {
      stopped = true;
      clearTimeout(timer);
      video.removeEventListener("play", expectStart);
      video.removeEventListener("loadedmetadata", onStarted);
      hls?.destroy();
      hlsRef.current = null;
      video.removeAttribute("src");
      video.load();
    };
  }, [videoRef, source, startAt]);

  return {
    tracks,
    setLevel(level: number) {
      if (!hlsRef.current) return;
      hlsRef.current.currentLevel = level;
      setTracks((current) => ({ ...current, level }));
    },
    setAudio(index: number) {
      if (hlsRef.current) hlsRef.current.audioTrack = index;
    },
    setSubtitle(key: string | null) {
      const index = Number(key?.split(":")[1] ?? -1);
      const inStream = key?.startsWith("stream:") ?? false;
      videoRef.current?.querySelectorAll("track").forEach((element, i) => {
        element.track.mode = !inStream && i === index ? "showing" : "disabled";
      });
      if (hlsRef.current) {
        hlsRef.current.subtitleDisplay = inStream;
        hlsRef.current.subtitleTrack = inStream ? index : -1;
      }
      setTracks((current) => ({ ...current, subtitle: key }));
    },
  };
}
