/** The check against bots on the sign-in forms, with a made-up Turnstile. */
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { loadApp } from "./load-app.mjs";

/** A page on which Turnstile loads, or is blocked. */
async function page({ blocked = false } = {}) {
  const calls = [];
  const scripts = [];
  let options;
  globalThis.window = {};
  globalThis.document = {
    createElement: () => ({ remove() {} }),
    head: {
      append(script) {
        scripts.push(script.src);
        queueMicrotask(() => {
          if (blocked) return script.onerror();
          window.turnstile = {
            render: (_box, given) => ((options = given), calls.push("render"), "widget"),
            reset: (id) => calls.push(`reset ${id}`),
            remove: (id) => calls.push(`remove ${id}`),
          };
          script.onload();
        });
      },
    },
  };
  const { startBotCheck } = await loadApp("lib/auth/bot-check.ts", {
    env: { NEXT_PUBLIC_TURNSTILE_SITE_KEY: "site-key" },
  });
  const check = startBotCheck({}, "login");
  await new Promise((resolve) => setImmediate(resolve));
  return { check, calls, scripts, startBotCheck, options: () => options };
}
afterEach(() => {
  delete globalThis.window;
  delete globalThis.document;
});

test("a form gets the token, also when it is sent before the check is done", async () => {
  const { check, options } = await page();
  assert.deepEqual([options().sitekey, options().action], ["site-key", "login"]);
  const early = check.token();
  options().callback("first");
  assert.equal(await early, "first");
  assert.equal(await check.token(), "first");
});

test("a used or expired token is never sent again", async () => {
  const { check, calls, options } = await page();
  options().callback("first");
  check.renew();
  assert.deepEqual(calls, ["render", "reset widget"]);
  const next = check.token();
  options().callback("second");
  assert.equal(await next, "second");
  options()["expired-callback"]();
  const fresh = check.token();
  options().callback("third");
  assert.equal(await fresh, "third");
});

test("nobody waits for a token that can't come", async (t) => {
  assert.equal(await (await page({ blocked: true })).check.token(), undefined);
  for (const event of ["error-callback", "before-interactive-callback"]) {
    const { check, options } = await page();
    const asked = check.token();
    options()[event]();
    assert.equal(await asked, undefined, event);
  }
  const { check } = await page();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const asked = check.token();
  t.mock.timers.tick(10_000);
  assert.equal(await asked, undefined);
});

test("the script loads once, and again after it was blocked", async () => {
  const working = await page();
  working.startBotCheck({}, "signup");
  assert.equal(working.scripts.length, 1);
  const blocked = await page({ blocked: true });
  blocked.startBotCheck({}, "signup");
  assert.equal(blocked.scripts.length, 2);
});

test("leaving the form takes the box away", async () => {
  const { check, calls } = await page();
  check.stop();
  check.renew();
  assert.deepEqual(calls, ["render", "remove widget"]);
  assert.equal(await check.token(), undefined);
});

test("the site's own key is used without a setting, and an empty setting turns it off", async () => {
  const key = async (value) =>
    (await loadApp("lib/auth/bot-check.ts", { env: { NEXT_PUBLIC_TURNSTILE_SITE_KEY: value } })).TURNSTILE_SITE_KEY;
  assert.match(await key(undefined), /^0x4/);
  assert.equal(await key(""), "");
});
