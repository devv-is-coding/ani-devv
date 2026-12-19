import type { RedisSend } from "./redis.mjs";

/**
 * Counting requests against a limit.
 *
 * A bucket allows `burst` requests at once and refills evenly, and both together
 * never exceed `limit` in any window. It stores one number per key: the moment
 * when every request so far is paid off.
 */
export interface Rule {
  /** The most requests in any `windowMs`. */
  limit: number;
  /** How many of those may go out at once. */
  burst: number;
  windowMs: number;
}

export interface Bucket {
  /** Takes a place and returns 0, or takes nothing and returns the wait in ms. */
  take(key: string, rule: Rule): Promise<number>;
  /** Lets nothing through for a while, e.g. after a 429. */
  block(key: string, ms: number): Promise<void>;
}

const intervalOf = ({ limit, burst, windowMs }: Rule) =>
  windowMs / Math.max(1, limit - burst);

/** Keys from visitors can't be allowed to grow without end. */
const MAX_KEYS = 10_000;

/** Counts inside this process only. */
export class MemoryBucket implements Bucket {
  #clearAt = new Map<string, number>();
  #blockedUntil = new Map<string, number>();
  #prunedAt = 0;

  async take(key: string, rule: Rule): Promise<number> {
    const now = Date.now();
    const blocked = (this.#blockedUntil.get(key) ?? 0) - now;
    if (blocked > 0) return Math.ceil(blocked);

    const interval = intervalOf(rule);
    const next = Math.max(this.#clearAt.get(key) ?? 0, now) + interval;
    const wait = next - rule.burst * interval - now;
    if (wait > 0) return Math.ceil(wait);

    // Once a minute, so a visitor's key is gone soon after it stops mattering.
    const full = this.#clearAt.size >= MAX_KEYS && !this.#clearAt.has(key);
    if (full || now - this.#prunedAt >= 60_000) this.#prune(now);
    this.#clearAt.set(key, next);
    return 0;
  }

  async block(key: string, ms: number): Promise<void> {
    this.#blockedUntil.set(key, Math.max(this.#blockedUntil.get(key) ?? 0, Date.now() + ms));
  }

  #prune(now: number) {
    this.#prunedAt = now;
    for (const map of [this.#clearAt, this.#blockedUntil]) {
      for (const [key, at] of map) if (at <= now) map.delete(key);
    }
    // Still full of active keys: drop the oldest half rather than everything.
    if (this.#clearAt.size < MAX_KEYS) return;
    for (const key of [...this.#clearAt.keys()].slice(0, MAX_KEYS / 2)) this.#clearAt.delete(key);
  }
}

/**
 * The same sum as `MemoryBucket.take`, run inside Redis so that two servers
 * can't both take the last place. It uses Redis's clock, because the servers'
 * own clocks differ.
 */
const TAKE = `
local t = redis.call('TIME')
local now = t[1] * 1000 + math.floor(t[2] / 1000)
local blocked = redis.call('PTTL', KEYS[2])
if blocked > 0 then return blocked end
local interval = tonumber(ARGV[1])
local burst = tonumber(ARGV[2])
local clear = tonumber(redis.call('GET', KEYS[1]) or '0')
local nxt = math.max(clear, now) + interval
local wait = nxt - burst * interval - now
if wait > 0 then return math.ceil(wait) end
redis.call('SET', KEYS[1], string.format('%.0f', nxt), 'PX', math.ceil(nxt - now) + 1000)
return 0`;

/** Counts across every server. Falls back to this process when Redis is down. */
export class SharedBucket implements Bucket {
  #send: RedisSend;
  #local = new MemoryBucket();

  constructor(send: RedisSend) {
    this.#send = send;
  }

  async take(key: string, rule: Rule): Promise<number> {
    try {
      const wait = Number(
        await this.#send([
          "EVAL", TAKE, 2, `anidevv:limit:${key}`, `anidevv:block:${key}`,
          Math.ceil(intervalOf(rule)), rule.burst,
        ]),
      );
      if (Number.isFinite(wait)) return wait;
    } catch {
      // Already logged by the client.
    }
    return this.#local.take(key, rule);
  }

  async block(key: string, ms: number): Promise<void> {
    await this.#local.block(key, ms);
    try {
      await this.#send(["SET", `anidevv:block:${key}`, 1, "PX", Math.ceil(ms)]);
    } catch {
      // The local block still holds.
    }
  }
}
