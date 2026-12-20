import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);

/** As on Cloudflare Workers, where a tick doesn't wait for the other microtasks. */
process.nextTick = (callback, ...args) => queueMicrotask(() => callback(...args));

await import("../lib/shared/worker-ticks.mjs");
// Next.js's own code, which takes over setImmediate and nextTick when it loads.
const { DANGEROUSLY_runPendingImmediatesAfterCurrentTask: drainAfterThisTask } = require(
  "next/dist/server/node-environment-extensions/fast-set-immediate.external.js",
);

test("what a render still has to write is written before the next stage", async () => {
  const order = [];
  await new Promise((resolve) => {
    setTimeout(() => {
      drainAfterThisTask();
      void (async () => {
        // React gets to its setImmediate only after a chain of promises.
        for (let i = 0; i < 10; i++) await null;
        setImmediate(() => order.push("write"));
      })();
    }, 0);
    setTimeout(() => order.push("next stage"), 0);
    setTimeout(resolve, 20);
  });
  assert.deepEqual(order, ["write", "next stage"]);
});

test("ticks keep their order and their arguments", async () => {
  const seen = [];
  process.nextTick((...args) => seen.push(args), 1, "a");
  process.nextTick((...args) => seen.push(args), 2);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(seen, [[1, "a"], [2]]);
});
