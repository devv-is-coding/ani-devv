import assert from "node:assert/strict";
import { test } from "node:test";

import { loadApp } from "./load-app.mjs";

const { RequestQueue } = await loadApp("lib/anime/sources/rate-limit.ts");
const perMinute = (limit) => ({ limit, burst: limit / 3, windowMs: 60_000 });
const { MemoryBucket, SharedBucket } = await loadApp("lib/shared/bucket.ts");

const clock = (t) => t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
const settle = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
/** Lets time pass in small steps, as it does for real. */
async function pass(t, seconds) {
  for (let ms = 0; ms < seconds * 1000; ms += 100) {
    await settle();
    t.mock.timers.tick(100);
  }
  await settle();
}

/** Ask `count` times at once and return the second each one was let through. */
async function sendTimes(t, queue, count, seconds) {
  const start = Date.now();
  const sent = [];
  const refused = [];
  for (let i = 0; i < count; i++) {
    queue.take().then(
      () => sent.push((Date.now() - start) / 1000),
      (error) => refused.push(error),
    );
  }
  await pass(t, seconds);
  return { sent, refused };
}
const busiestMinute = (sent) =>
  Math.max(...sent.map((from) => sent.filter((at) => at >= from && at < from + 60).length));

test("a third of the limit goes out at once, and the rest is spread out", async (t) => {
  clock(t);
  const { sent } = await sendTimes(t, new RequestQueue(new MemoryBucket(), "test", perMinute(30), 60_000), 13, 20);
  assert.deepEqual(sent, [...Array(10).fill(0), 3, 6, 9]);
});

test("no minute ever holds more requests than the limit", async (t) => {
  clock(t);
  const queue = new RequestQueue(new MemoryBucket(), "test", perMinute(30), 600_000);
  const start = Date.now();
  const sent = [];
  for (let second = 0; second < 180; second++) {
    queue.take().then(() => sent.push((Date.now() - start) / 1000), () => {});
    await pass(t, 1);
  }
  assert.ok(sent.length > 60);
  assert.ok(busiestMinute(sent) <= 30, String(busiestMinute(sent)));
});

test("those who would wait too long are refused at once, with the time to wait", async (t) => {
  clock(t);
  const { sent, refused } = await sendTimes(
    t, new RequestQueue(new MemoryBucket(), "test", perMinute(30), 9_000), 30, 1,
  );
  assert.equal(sent.length, 10);
  assert.ok(refused.length >= 16, String(refused.length));
  for (const error of refused) {
    assert.equal(error.kind, "rate_limited");
    assert.ok(error.retryAfter > 0);
  }
});

test("someone who leaves gives up their place, and nobody else's", async (t) => {
  clock(t);
  const queue = new RequestQueue(new MemoryBucket(), "test", perMinute(30), 60_000);
  await sendTimes(t, queue, 10, 0);
  const leaving = new AbortController();
  const results = [];
  const first = queue.take(leaving.signal).catch((error) => error.kind);
  queue.take().then(() => results.push("second"));
  await settle();
  assert.equal(queue.queued, 2);
  leaving.abort();
  assert.equal(await first, "cancelled");
  assert.equal(queue.queued, 1);
  await pass(t, 4);
  assert.deepEqual(results, ["second"]);
  await assert.rejects(queue.take(AbortSignal.abort()), (error) => error.kind === "cancelled");
});

test("a lower limit from a provider is adopted, and the normal one comes back", () => {
  const queue = new RequestQueue(new MemoryBucket(), "test", perMinute(30), 60_000);
  for (const [seen, expected] of [[90, 30], [NaN, 30], [15, 15], [0, 15], [30, 30]]) {
    queue.observeLimit(seen);
    assert.equal(queue.limit, expected);
  }
});

test("after a provider says to wait, nothing goes out before that", async (t) => {
  clock(t);
  const queue = new RequestQueue(new MemoryBucket(), "test", perMinute(30), 20_000);
  await queue.pause(10_000);
  const { sent } = await sendTimes(t, queue, 2, 12);
  assert.deepEqual(sent, [10, 10]);

  // Longer than anyone should stand in line: refused, not queued.
  await queue.pause(60_000);
  await assert.rejects(queue.take(), (error) => error.kind === "rate_limited" && error.retryAfter === 60);
  await pass(t, 60);
  await queue.take();
});

test("each key has its own count, and an unused one is forgotten within a minute", async (t) => {
  clock(t);
  const bucket = new MemoryBucket();
  const rule = { limit: 2, burst: 1, windowMs: 60_000 };
  assert.equal(await bucket.take("a", rule), 0);
  assert.ok((await bucket.take("a", rule)) > 0);
  assert.equal(await bucket.take("b", rule), 0);
  t.mock.timers.tick(61_000);
  assert.equal(await bucket.take("a", rule), 0);
});

test("the shared count asks Redis, and counts here while Redis is down", async () => {
  const commands = [];
  let down = false;
  const bucket = new SharedBucket(async (command) => {
    if (down) throw new Error("down");
    commands.push(command);
    return 1234;
  });
  const rule = { limit: 2, burst: 1, windowMs: 60_000 };
  assert.equal(await bucket.take("k", rule), 1234);
  assert.equal(commands[0][0], "EVAL");
  assert.equal(commands[0][3], "anidevv:limit:k");
  down = true;
  assert.equal(await bucket.take("k", rule), 0);
  assert.ok((await bucket.take("k", rule)) > 0);
});
