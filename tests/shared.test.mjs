import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { createCacheHandler, diskBackend, pack, redisBackend, unpack } from "../lib/shared/cache-handler.mjs";
import { createRedis, redisConfig } from "../lib/shared/redis.mjs";
import { loadApp } from "./load-app.mjs";

const { refuseIfBusy, visitorAddress } = await loadApp("lib/shared/limits.ts");

// Cache ---------------------------------------------------------------------------

const entry = (text, change = {}) => ({
  value: new Response(text).body,
  tags: ["anime"], stale: 10, timestamp: Date.now(), revalidate: 60, expire: 600,
  ...change,
});
const set = (handler, key, value) => handler.set(key, Promise.resolve(value));
async function get(handler, key) {
  const found = await handler.get(key, []);
  return found && new Response(found.value).text();
}
async function folder(t) {
  const path = await mkdtemp(join(tmpdir(), "anidevv-test-"));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}

test("an entry can be read more than once, and is gone once it expires", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const handler = createCacheHandler(null);
  await set(handler, "k", entry("hello"));
  assert.equal(await get(handler, "k"), "hello");
  assert.equal(await get(handler, "k"), "hello");
  // Out of date, but better than an error while the source is down.
  t.mock.timers.tick(599_000);
  assert.equal(await get(handler, "k"), "hello");
  t.mock.timers.tick(1_000);
  assert.equal(await get(handler, "k"), undefined);
});

test("a restart keeps the cache on disk, without half or damaged files", async (t) => {
  const path = await folder(t);
  await set(createCacheHandler(diskBackend(path)), "k", entry("kept"));
  assert.equal(await get(createCacheHandler(diskBackend(path)), "k"), "kept");

  const [file] = (await readdir(path)).filter((name) => name.endsWith(".entry"));
  const data = await readFile(join(path, file));
  await writeFile(join(path, file), data.subarray(0, data.length - 2));
  assert.equal(await get(createCacheHandler(diskBackend(path)), "k"), undefined);
});

test("updating a tag drops what it marks, also for a server that starts later", async (t) => {
  const path = await folder(t);
  const handler = createCacheHandler(diskBackend(path));
  await set(handler, "a", entry("a", { timestamp: Date.now() - 1000 }));
  await set(handler, "b", entry("b", { timestamp: Date.now() - 1000, tags: ["other"] }));
  await handler.updateTags(["anime"]);
  assert.equal(await get(handler, "a"), undefined);
  assert.equal(await get(handler, "b"), "b");
  const later = createCacheHandler(diskBackend(path));
  await later.refreshTags();
  assert.equal(await get(later, "a"), undefined);
  assert.equal(await get(later, "b"), "b");
});

test("a render that fails stores nothing, and a store that fails breaks nothing", async (t) => {
  t.mock.method(console, "error", () => {});
  const down = async () => {
    throw new Error("down");
  };
  const handler = createCacheHandler({ read: down, write: down, readTags: down, writeTags: down });
  const value = new ReadableStream({ start: (c) => c.error(new Error("cut short")) });
  await set(handler, "bad", entry("", { value }));
  assert.equal(await get(handler, "bad"), undefined);
  await set(handler, "good", entry("fine"));
  await handler.refreshTags();
  await handler.updateTags(["other"]);
  assert.equal(await get(handler, "good"), "fine");
});

test("two servers share entries through Redis, with an end date on each", async () => {
  const values = new Map();
  const commands = [];
  const send = async (command) => {
    commands.push(command);
    const [name, key, value] = command;
    if (name === "SET") values.set(key, value);
    return name === "GET" ? (values.get(key) ?? null) : null;
  };
  await set(createCacheHandler(redisBackend(send)), "k", entry("shared"));
  assert.equal(await get(createCacheHandler(redisBackend(send)), "k"), "shared");
  const write = commands.find(([name]) => name === "SET");
  assert.equal(write[3], "EX");
  assert.ok(write[4] > 0 && write[4] <= 600);
});

test("stored entries are checked before they are used", () => {
  const meta = { tags: [], stale: 1, timestamp: 1, expire: 1, revalidate: 1 };
  const packed = pack({ meta, body: Buffer.from("x\ny") });
  assert.equal(unpack(packed).body.toString(), "x\ny");
  for (const bad of [Buffer.from(""), Buffer.from("{}\n"), Buffer.from("no json\nx"), packed.subarray(0, -1)]) {
    assert.equal(unpack(bad), null);
  }
});

// Redis ---------------------------------------------------------------------------

test("Redis is off until both settings are there", () => {
  assert.equal(redisConfig({}), null);
  assert.equal(redisConfig({ KV_REST_API_URL: "https://x" }), null);
  assert.deepEqual(redisConfig({ UPSTASH_REDIS_REST_URL: "https://x", UPSTASH_REDIS_REST_TOKEN: "t" }), {
    url: "https://x", token: "t",
  });
});

test("a Redis failure rests for a while instead of slowing every request", async () => {
  let now = 0;
  let calls = 0;
  let response = () => new Response("", { status: 500 });
  const failures = [];
  const send = createRedis({ url: "https://x", token: "secret" }, {
    now: () => now,
    onFailure: (error) => failures.push(error.message),
    fetch: async () => (calls++, response()),
  });
  await assert.rejects(send(["GET", "k"]));
  await assert.rejects(send(["GET", "k"]));
  assert.equal(calls, 1);
  assert.equal(failures.length, 1);
  assert.doesNotMatch(failures[0], /secret/);
  now = 31_000;
  response = () => Response.json({ result: "v" });
  assert.equal(await send(["GET", "k"]), "v");
});

// Visitors ------------------------------------------------------------------------

test("a visitor can't choose their own address", () => {
  const from = (value, hops) => visitorAddress(new Headers(value ? { "x-forwarded-for": value } : {}), hops);
  assert.equal(from("1.1.1.1, 9.9.9.9", 1), "9.9.9.9");
  assert.equal(from("6.6.6.6, 1.1.1.1, 9.9.9.9", 2), "1.1.1.1");
  assert.equal(from("9.9.9.9", 3), "9.9.9.9");
  assert.equal(from(null, 1), "unknown");
  // One home holds a whole /64.
  assert.equal(from("2001:db8:1:2:aaaa::1", 1), from("2001:db8:1:2:bbbb::2", 1));
  assert.equal(from("::ffff:9.9.9.9", 1), "9.9.9.9");
});

test("too many requests from one visitor are refused, without stopping others", async () => {
  delete globalThis[Symbol.for("anidevv.bucket")];
  const ask = (address) => refuseIfBusy("refresh", new Headers({ "x-forwarded-for": address }));
  const answers = [];
  for (let i = 0; i < 8; i++) answers.push(await ask("1.2.3.4"));
  assert.equal(answers.filter((a) => a === null).length, 5);
  const refused = answers.at(-1);
  assert.equal(refused.status, 429);
  assert.ok(Number(refused.headers.get("retry-after")) > 0);
  assert.equal(await ask("5.6.7.8"), null);
});
