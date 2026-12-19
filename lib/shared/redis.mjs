/**
 * A small client for Redis over HTTPS, the protocol Upstash and Vercel KV speak.
 * Plain Redis works too, behind a proxy that offers the same protocol.
 *
 * It is plain JavaScript because Next.js loads the cache handler outside the
 * bundle, where TypeScript and the `@/` alias don't work.
 *
 * Redis is optional. Without it every server keeps its own cache and its own
 * request count, which is fine for one server and not for several.
 */

const TIMEOUT_MS = 1500;
/** After a failure, leave Redis alone this long instead of slowing every request. */
const REST_MS = 30_000;

/** @typedef {(command: Array<string | number>) => Promise<unknown>} RedisSend */

/** @returns {{ url: string, token: string } | null} */
export function redisConfig(env = process.env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url, token } : null;
}

export class RedisUnavailable extends Error {
  /** @param {string} message @param {unknown} [cause] */
  constructor(message, cause) {
    super(message, { cause });
    this.name = "RedisUnavailable";
  }
}

/**
 * Sends one command. Throws `RedisUnavailable` for every kind of failure, so
 * callers have one thing to fall back from.
 *
 * @param {{ url: string, token: string }} config
 * @param {{ fetch?: typeof fetch, now?: () => number, onFailure?: (error: RedisUnavailable) => void }} [options]
 * @returns {RedisSend}
 */
export function createRedis(config, { fetch = globalThis.fetch, now = Date.now, onFailure } = {}) {
  let restUntil = 0;

  /** @param {string} message @param {unknown} [cause] */
  const fail = (message, cause) => {
    restUntil = now() + REST_MS;
    const error = new RedisUnavailable(message, cause);
    onFailure?.(error);
    return error;
  };

  return async (command) => {
    if (now() < restUntil) throw new RedisUnavailable("Redis failed a moment ago");
    let response;
    let body;
    try {
      response = await fetch(config.url, {
        method: "POST",
        headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
        body: JSON.stringify(command),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: "no-store",
      });
      body = await response.json();
    } catch (cause) {
      throw fail("Redis didn't answer", cause);
    }
    // The reply can repeat the command, so only the status is kept.
    if (!response.ok || body?.error) throw fail(`Redis refused a command (${response.status})`);
    return body?.result ?? null;
  };
}

const KEY = Symbol.for("anidevv.redis");

/**
 * The shared client, or null when Redis isn't set up. Kept on `globalThis`
 * because the cache handler and the app load separate copies of this file.
 *
 * @returns {RedisSend | null}
 */
export function sharedRedis() {
  const store = /** @type {Record<symbol, RedisSend | null | undefined>} */ (globalThis);
  if (store[KEY] === undefined) {
    const config = redisConfig();
    store[KEY] = config
      ? createRedis(config, {
          onFailure: (error) =>
            console.error(
              JSON.stringify({
                level: "error",
                event: "redis.failed",
                message: error.message,
                cause: error.cause instanceof Error ? error.cause.name : undefined,
              }),
            ),
        })
      : null;
  }
  return store[KEY] ?? null;
}
