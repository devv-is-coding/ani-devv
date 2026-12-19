import assert from "node:assert/strict";
import { test } from "node:test";

import { RateLimiter } from "../lib/anime/sources/anilist/rate-limit.ts";

/** Queue `count` requests at once and return the second each one was let through. */
async function sendTimes(t, limiter, count, seconds) {
  const start = Date.now();
  const sent = [];
  for (let i = 0; i < count; i++) {
    limiter.take().then(() => sent.push((Date.now() - start) / 1000));
  }
  for (let ms = 0; ms < seconds * 1000; ms += 100) {
    await new Promise(setImmediate);
    t.mock.timers.tick(100);
  }
  await new Promise(setImmediate);
  return sent;
}

const busiestMinute = (sent) =>
  Math.max(...sent.map((from) => sent.filter((at) => at >= from && at <= from + 60).length));

test("no minute ever holds more requests than the limit", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const sent = await sendTimes(t, new RateLimiter(30), 100, 180);
  assert.equal(busiestMinute(sent), 30);
});

test("a third of the limit goes out at once, and the rest is spread out", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const sent = await sendTimes(t, new RateLimiter(30), 13, 20);
  assert.deepEqual(sent, [...Array(10).fill(0), 3, 6, 9]);
});

test("a quiet minute makes the whole burst available again, but no more", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const limiter = new RateLimiter(30);
  await sendTimes(t, limiter, 10, 1);
  t.mock.timers.tick(600_000);
  const sent = await sendTimes(t, limiter, 11, 5);
  assert.deepEqual(sent, [...Array(10).fill(0), 3]);
});

test("a lower limit from AniList is adopted, and a higher one is ignored", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const limiter = new RateLimiter(30);
  limiter.observeLimit(90);
  limiter.observeLimit(Number.NaN);
  limiter.observeLimit(15);
  const sent = await sendTimes(t, limiter, 50, 180);
  assert.equal(busiestMinute(sent), 15);
});
