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
