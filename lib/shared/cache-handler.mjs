import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, stat, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { sharedRedis } from "./redis.mjs";

/**
 * Where `use cache` data is kept.
 *
 * Memory first, then one place that outlives the process: Redis when it is set
 * up, otherwise a folder on disk. A restart used to empty the cache, and filling
 * it again ran into AniList's limit of 30 requests a minute.
 *
 * Unlike the built-in handler, an entry past its `revalidate` time is still
 * served until it expires, while Next.js fetches a new one in the background. So
 * a short AniList outage shows slightly older data instead of an error.
 *
 * Nothing here may throw: a cache that fails is only a slow cache.
 */

/** @typedef {import("next/cache").CacheEntry} CacheEntry */
/** @typedef {Omit<CacheEntry, "value">} Meta */
/** @typedef {{ meta: Meta, body: Buffer }} Stored */
/**
 * @typedef {{
 *   read(key: string): Promise<Stored | null>,
 *   write(key: string, entry: Stored): Promise<void>,
 *   readTags(): Promise<Record<string, number>>,
 *   writeTags(tags: string[], at: number): Promise<void>,
 * }} Backend
 */

const MEMORY_BYTES = 50 * 1024 * 1024;
/** Redis services refuse very large values, and one page never needs them. */
const MAX_REMOTE_BYTES = 900_000;
const MAX_FILES = 5000;
const SWEEP_EVERY_MS = 60 * 60 * 1000;
const TAGS_EVERY_MS = 5000;
/** Entries without an end still have to leave the store some day. */
const MAX_TTL_S = 60 * 60 * 24 * 30;

const hash = (/** @type {string} */ key) => createHash("sha256").update(key).digest("hex");

const expiresAt = (/** @type {Meta} */ { timestamp, expire }) =>
  timestamp + Math.min(expire, MAX_TTL_S) * 1000;

/** One line of JSON, then the bytes. @param {Stored} entry */
export const pack = ({ meta, body }) =>
  Buffer.concat([Buffer.from(`${JSON.stringify({ ...meta, size: body.length })}\n`), body]);

/** Null for anything damaged or cut short. @param {Buffer} data @returns {Stored | null} */
export function unpack(data) {
  const end = data.indexOf(10);
  if (end < 0) return null;
  try {
    const { size, ...meta } = JSON.parse(data.subarray(0, end).toString("utf8"));
    const body = data.subarray(end + 1);
    const valid =
      body.length === size &&
      Array.isArray(meta.tags) &&
      [meta.timestamp, meta.expire, meta.revalidate, meta.stale].every(Number.isFinite);
    return valid ? { meta, body } : null;
  } catch {
    return null;
  }
}

/** @param {import("./redis.mjs").RedisSend} send @returns {Backend} */
export function redisBackend(send) {
  const prefix = "anidevv:cache:";
  return {
    async read(key) {
      const value = await send(["GET", prefix + hash(key)]);
      return typeof value === "string" ? unpack(Buffer.from(value, "base64")) : null;
    },
    async write(key, entry) {
      const ttl = Math.ceil((expiresAt(entry.meta) - Date.now()) / 1000);
      const value = pack(entry).toString("base64");
      if (ttl <= 0 || value.length > MAX_REMOTE_BYTES) return;
      await send(["SET", prefix + hash(key), value, "EX", ttl]);
    },
    async readTags() {
      const flat = await send(["HGETALL", "anidevv:tags"]);
      /** @type {Record<string, number>} */
      const tags = {};
      if (Array.isArray(flat)) {
        for (let i = 0; i + 1 < flat.length; i += 2) tags[String(flat[i])] = Number(flat[i + 1]);
      }
      return tags;
    },
    async writeTags(tags, at) {
      await send(["HSET", "anidevv:tags", ...tags.flatMap((tag) => [tag, at])]);
    },
  };
}

/** @param {string} folder @returns {Backend} */
export function diskBackend(folder) {
  const tagsFile = join(folder, "tags.json");
  let sweptAt = 0;

  // Written beside the target and then renamed, so a reader never sees half a file.
  async function save(/** @type {string} */ file, /** @type {string | Buffer} */ data) {
    await mkdir(folder, { recursive: true });
    const temporary = join(folder, `${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, data);
      await rename(temporary, file);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  /** Deletes what has expired, and the oldest files when there are too many. */
  async function sweep() {
    /** @type {Array<{ file: string, at: number }>} */
    const kept = [];
    for (const name of await readdir(folder)) {
      if (!/\.(entry|tmp)$/.test(name)) continue;
      const file = join(folder, name);
      // The file's own date stands in for its expiry. See `write`.
      const { mtimeMs } = await stat(file);
      if (name.endsWith(".tmp") ? mtimeMs < Date.now() - SWEEP_EVERY_MS : mtimeMs < Date.now()) {
        await rm(file, { force: true });
      } else kept.push({ file, at: mtimeMs });
    }
    kept.sort((a, b) => a.at - b.at);
    for (const { file } of kept.slice(0, Math.max(0, kept.length - MAX_FILES))) {
      await rm(file, { force: true });
    }
  }

  return {
    async read(key) {
      try {
        return unpack(await readFile(join(folder, `${hash(key)}.entry`)));
      } catch {
        return null;
      }
    },
    async write(key, entry) {
      const file = join(folder, `${hash(key)}.entry`);
      await save(file, pack(entry));
      const end = new Date(expiresAt(entry.meta));
      await utimes(file, end, end);
      if (Date.now() - sweptAt > SWEEP_EVERY_MS) {
        sweptAt = Date.now();
        await sweep().catch(() => {});
      }
    },
    async readTags() {
      try {
        return JSON.parse(await readFile(tagsFile, "utf8"));
      } catch {
        return {};
      }
    },
    async writeTags(tags, at) {
      const known = await this.readTags();
      await save(tagsFile, JSON.stringify({ ...known, ...Object.fromEntries(tags.map((t) => [t, at])) }));
    },
  };
}

/** @param {Backend | null} backend @returns {import("next/cache").CacheHandler} */
export function createCacheHandler(backend) {
  /** Oldest use first, which is what a Map gives when entries are put back on use. */
  /** @type {Map<string, Stored>} */
  const memory = new Map();
  let memoryBytes = 0;
  /** @type {Map<string, Promise<void>>} */
  const pending = new Map();
  /** @type {Record<string, number>} */
  let tagTimes = {};
  let tagsReadAt = 0;
  let warned = false;

  const warn = (/** @type {unknown} */ error) => {
    if (warned) return;
    warned = true;
    console.error(
      JSON.stringify({
        level: "error",
        event: "cache.store_failed",
        message: error instanceof Error ? error.message : String(error),
      }),
    );
  };

  function forget(/** @type {string} */ key) {
    const old = memory.get(key);
    if (!old) return;
    memoryBytes -= old.body.length;
    memory.delete(key);
  }

  function remember(/** @type {string} */ key, /** @type {Stored} */ entry) {
    forget(key);
    if (entry.body.length > MEMORY_BYTES / 4) return;
    memory.set(key, entry);
    memoryBytes += entry.body.length;
    for (const oldest of memory.keys()) {
      if (memoryBytes <= MEMORY_BYTES) break;
      forget(oldest);
    }
  }

  const age = (/** @type {Stored | null | undefined} */ entry) =>
    entry ? Date.now() - entry.meta.timestamp : Infinity;
  const isFresh = (/** @type {Stored | null | undefined} */ entry) =>
    !!entry && age(entry) < entry.meta.revalidate * 1000;
  const isUsable = (/** @type {Stored | null | undefined} */ entry) =>
    !!entry &&
    Date.now() < expiresAt(entry.meta) &&
    entry.meta.tags.every((tag) => (tagTimes[tag] ?? 0) <= entry.meta.timestamp);

  return {
    async get(key) {
      await pending.get(key);
      let entry = memory.get(key) ?? null;
      if (backend && !isFresh(entry)) {
        // Another server may have fetched a newer one already.
        const stored = await backend.read(key).catch((error) => (warn(error), null));
        if (stored && age(stored) < age(entry)) entry = stored;
      }
      if (!entry || !isUsable(entry)) {
        forget(key);
        return undefined;
      }
      remember(key, entry);
      const { meta, body } = entry;
      return {
        ...meta,
        value: new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(body));
            controller.close();
          },
        }),
      };
    },

    async set(key, pendingEntry) {
      let finish = () => {};
      const work = new Promise((/** @type {(value: void) => void} */ resolve) => {
        finish = resolve;
      });
      pending.set(key, work);
      /** @type {Stored | null} */
      let entry = null;
      try {
        const { value, ...meta } = await pendingEntry;
        // Throws when the render was cut short, and half a value is never kept.
        const body = Buffer.from(await new Response(value).arrayBuffer());
        if (meta.expire > 0) {
          entry = { meta, body };
          remember(key, entry);
        }
      } catch {
        // The page itself reports the failure.
      } finally {
        finish();
        if (pending.get(key) === work) pending.delete(key);
      }
      if (entry && backend) await backend.write(key, entry).catch(warn);
    },

    async refreshTags() {
      if (!backend || Date.now() - tagsReadAt < TAGS_EVERY_MS) return;
      tagsReadAt = Date.now();
      const stored = await backend.readTags().catch((error) => (warn(error), {}));
      tagTimes = { ...tagTimes, ...stored };
    },

    async getExpiration(tags) {
      return Math.max(0, ...tags.map((tag) => tagTimes[tag] ?? 0));
    },

    // Marks the tags as out of date at once, also for the profile form that may
    // serve old data a little longer: this site has no use for that.
    async updateTags(tags) {
      const now = Date.now();
      for (const tag of tags) tagTimes[tag] = now;
      await backend?.writeTags(tags, now).catch(warn);
    },
  };
}

/** A build has nothing to share: its keys belong to a build that isn't running yet. */
function chooseBackend() {
  if (process.env.NEXT_PHASE === "phase-production-build") return null;
  const redis = sharedRedis();
  if (redis) return redisBackend(redis);
  const folder = process.env.CACHE_DIR || join(process.cwd(), ".next", "cache", "anidevv");
  return process.env.CACHE_DIR === "off" ? null : diskBackend(folder);
}

const cacheHandler = createCacheHandler(chooseBackend());
export default cacheHandler;
