import type { Bucket, Rule } from "@/lib/shared/bucket";

import { SourceError } from "../../errors";

const MINUTE_MS = 60_000;
/** Even with a long wait allowed, this many waiting means we are overloaded. */
const MAX_QUEUED = 30;

/** A third at once, so a page that needs several requests isn't held up. */
const ruleFor = (limit: number): Rule => ({
  limit,
  burst: Math.max(1, Math.floor(limit / 3)),
  windowMs: MINUTE_MS,
});

interface Waiter {
  go(): void;
  fail(error: Error): void;
}

/**
 * Lets requests through to AniList in order, within its limit.
 *
 * The count lives in a `Bucket`: shared between servers when Redis is set up,
 * otherwise in this process. The queue itself is always local, and short: past
 * `maxWaitMs` a visitor gets the error page with its retry button at once,
 * rather than after the wait.
 */
export class RequestQueue {
  readonly #bucket: Bucket;
  readonly #maxWaitMs: number;
  /** The limit AniList normally has. The current one can be lower for a while. */
  readonly #ceiling: number;
  #limit: number;
  #waiting: Waiter[] = [];
  #running = false;
  /** When the bucket said the next place comes free. */
  #nextAt = 0;

  constructor(bucket: Bucket, limit: number, maxWaitMs: number) {
    this.#bucket = bucket;
    this.#ceiling = limit;
    this.#limit = limit;
    this.#maxWaitMs = maxWaitMs;
  }

  get limit(): number {
    return this.#limit;
  }

  get queued(): number {
    return this.#waiting.length;
  }

  /** Follow the limit AniList reports, down and back up, but never above ours. */
  observeLimit(limit: number): void {
    if (Number.isInteger(limit) && limit > 0) this.#limit = Math.min(limit, this.#ceiling);
  }

  /** AniList said to wait. Nothing is sent before that, by any server. */
  async pause(ms: number): Promise<void> {
    this.#nextAt = Math.max(this.#nextAt, Date.now() + ms);
    await this.#bucket.block("anilist", ms);
    this.#trim();
  }

  /** Resolves when the request may be sent. Rejects when that would take too long. */
  take(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) return Promise.reject(cancelled());
    const wait = this.#expectedWait();
    if (wait > this.#maxWaitMs || this.#waiting.length >= MAX_QUEUED) {
      return Promise.reject(this.#overloaded(wait));
    }
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        this.#waiting = this.#waiting.filter((other) => other !== waiter);
        reject(cancelled());
      };
      const waiter: Waiter = {
        go: () => {
          signal?.removeEventListener("abort", onAbort);
          resolve();
        },
        fail: (error) => {
          signal?.removeEventListener("abort", onAbort);
          reject(error);
        },
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      this.#waiting.push(waiter);
      void this.#run();
    });
  }

  /** Zero while the burst still has room, which is only known after asking. */
  #expectedWait(position = this.#waiting.length): number {
    const { limit, burst, windowMs } = ruleFor(this.#limit);
    const untilNext = Math.max(0, this.#nextAt - Date.now());
    if (untilNext === 0) return 0;
    return untilNext + (position * windowMs) / Math.max(1, limit - burst);
  }

  /** Refuse those who would wait too long, now that the wait is known. */
  #trim() {
    const keep = this.#waiting.findIndex((_, i) => this.#expectedWait(i) > this.#maxWaitMs);
    if (keep < 0) return;
    const error = this.#overloaded(this.#expectedWait(keep));
    for (const waiter of this.#waiting.splice(keep)) waiter.fail(error);
  }

  #overloaded(waitMs: number): SourceError {
    return new SourceError("rate_limited", "Too many requests are waiting for AniList", {
      retryAfter: Math.max(1, Math.ceil(waitMs / 1000)),
    });
  }

  async #run(): Promise<void> {
    if (this.#running) return;
    this.#running = true;
    try {
      while (this.#waiting.length > 0) {
        const wait = await this.#bucket.take("anilist", ruleFor(this.#limit));
        if (wait > 0) {
          this.#nextAt = Date.now() + wait;
          this.#trim();
          await new Promise((resolve) => setTimeout(resolve, wait));
          continue;
        }
        // Everyone may have left while the bucket was asked. One place is lost,
        // which is safe: it only means sending a little less.
        this.#waiting.shift()?.go();
      }
    } finally {
      this.#running = false;
    }
  }
}

const cancelled = () => new SourceError("cancelled", "Nobody is waiting for this any more");
