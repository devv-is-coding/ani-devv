const MINUTE_MS = 60_000;

/**
 * Spaces requests so that no minute holds more than `limit` of them.
 *
 * A third may go out at once, so a page that needs several requests isn't held
 * up. The other two thirds become available evenly over the minute. The two
 * together must stay within the limit: a burst of the full limit plus a refill
 * at the full limit would allow twice as many.
 *
 * Scope note: this is module state, so it governs one server process. A build
 * next to a running dev server, or several serverless instances, each count
 * only their own requests. There, the real protection is the `use cache` layer
 * keeping requests off the upstream entirely, and a shared limiter (Redis) is
 * the upgrade path if that stops being enough.
 */
export class RateLimiter {
  #limit = 0;
  #burst = 0;
  #intervalMs = 0;
  /** When every request so far is paid off and the full burst is back. */
  #clearAt = 0;

  constructor(limit: number) {
    this.#setLimit(limit);
  }

  #setLimit(limit: number): void {
    this.#limit = limit;
    this.#burst = Math.max(1, Math.floor(limit / 3));
    this.#intervalMs = MINUTE_MS / Math.max(1, limit - this.#burst);
  }

  /** Adopt a smaller limit when upstream reports one. */
  observeLimit(limit: number): void {
    if (Number.isFinite(limit) && limit > 0 && limit < this.#limit) this.#setLimit(limit);
  }

  /** Resolves when the request may be sent, in the order requests arrived. */
  async take(): Promise<void> {
    const now = Date.now();
    this.#clearAt = Math.max(this.#clearAt, now) + this.#intervalMs;
    const wait = this.#clearAt - this.#burst * this.#intervalMs - now;
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, Math.ceil(wait)));
  }
}
