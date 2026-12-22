/** What the watch page needs from any player, whatever is doing the playing. */
export interface PlayerEvents {
  /** Called often while playing. */
  onTime(position: number, duration: number): void;
  /** Called when the position is worth saving now: paused, or leaving. */
  onPause(): void;
  onEnded(): void;
  /** `message` is shown to the viewer. */
  onFail(message: string): void;
}

/** How long a stream may take to load. Long on purpose: some visitors are on slow internet. */
export const LOAD_TIMEOUT_MS = 10 * 60 * 1000;
/** Shown after that. The player adds what to do next. */
export const UNAVAILABLE = "The provider isn't available right now.";
