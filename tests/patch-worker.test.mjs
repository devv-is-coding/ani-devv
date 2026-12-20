/** On Cloudflare no request may wait for another one, see scripts/patch-worker.mjs. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

import { letRequestsWorkAlone } from "../scripts/patch-worker.mjs";

const require = createRequire(import.meta.url);
const BATCHER = require.resolve("next/dist/lib/batcher.js");
const source = readFileSync(BATCHER, "utf8");

/** Next.js's own class, from source code that may have been changed. */
function load(code) {
  const loaded = { exports: {} };
  new Function("module", "exports", "require", code)(loaded, loaded.exports, createRequire(BATCHER));
  return loaded.exports.Batcher;
}

/** Asks for the same thing twice. The first request is stopped before it has an answer. */
async function afterOneIsCutOff(Batcher) {
  const batcher = Batcher.create({});
  void batcher.batch("/anime/[id]", () => new Promise(() => {}));
  const second = batcher.batch("/anime/[id]", async () => "page");
  return Promise.race([second, new Promise((resolve) => setTimeout(resolve, 50, "waits forever"))]);
}

test("a request that was cut off doesn't hold up the next one", async () => {
  // Without the change, so that this test fails to make sense once Next.js solves it.
  assert.equal(await afterOneIsCutOff(load(source)), "waits forever");
  assert.equal(await afterOneIsCutOff(load(letRequestsWorkAlone(source).code)), "page");
});

test("the minified copies inside Next.js are changed too", () => {
  for (const name of ["app-page-turbo.runtime.prod.js", "app-route-turbo.runtime.prod.js"]) {
    const { code, changed } = letRequestsWorkAlone(readFileSync(require.resolve(`next/dist/compiled/next-server/${name}`), "utf8"));
    assert.ok(changed > 0, name);
    assert.doesNotMatch(code, /this\.pending\.get\(/, name);
  }
});

test("changing a Worker twice is harmless", () => {
  const once = letRequestsWorkAlone(source).code;
  assert.deepEqual(letRequestsWorkAlone(once), { code: once, changed: 0 });
});

test("the build stops when Next.js no longer looks the way this expects", () => {
  assert.throws(() => letRequestsWorkAlone("nothing here"), /patch-worker/);
  assert.throws(() => letRequestsWorkAlone(source.replace("return pending;", "return await pending;")), /patch-worker/);
});

test("the Cloudflare build always makes the change", () => {
  const { scripts } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(scripts["cf:build"], "opennextjs-cloudflare build && node scripts/patch-worker.mjs");
});
