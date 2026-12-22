/** What may be framed, on localhost and in production, and how the Worker starts. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

import { loadApp } from "./load-app.mjs";

// next.config.ts uses the `require` that Next.js gives it.
globalThis.require = createRequire(new URL("../next.config.ts", import.meta.url));

const headersFor = async (NODE_ENV) => {
  const { default: config } = await loadApp("next.config.ts", { env: { NODE_ENV } });
  const everyPage = (await config.headers()).find(({ source }) => source === "/:path*");
  return Object.fromEntries(everyPage.headers.map(({ key, value }) => [key, value]));
};
const directives = (policy) =>
  Object.fromEntries(policy.split("; ").map((part) => [part.split(" ")[0], part.split(" ").slice(1)]));

const development = await headersFor("development");
const production = await headersFor("production");
const policies = [development, production].map((headers) => directives(headers["Content-Security-Policy"]));

test("every security header but the frame list is the same in both environments", () => {
  const [local, live] = policies.map((policy) => ({ ...policy, "frame-src": null }));
  assert.deepEqual(live, local);
  const others = (headers) => ({ ...headers, "Content-Security-Policy": null });
  assert.deepEqual(others(production), others(development));
});

test("frames come from named https hosts only, never from a wildcard", () => {
  for (const policy of policies) {
    assert.equal(policy["frame-src"][0], "'self'");
    for (const origin of policy["frame-src"].slice(1)) assert.match(origin, /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+$/);
    assert.deepEqual([policy["object-src"], policy["frame-ancestors"]], [["'none'"], ["'none'"]]);
  }
});

test("the policy and the check on each source allow the same embed hosts", async () => {
  for (const [i, NODE_ENV] of ["development", "production"].entries()) {
    const { EMBED_HOSTS, isAllowedEmbed } = await loadApp("lib/streaming/hosts.ts", { env: { NODE_ENV } });
    const { ADSTERRA_FRAME_HOSTS } = await loadApp("lib/ads/adsterra.ts");
    const { TURNSTILE_ORIGIN } = await loadApp("lib/auth/bot-check.ts");
    const adHosts = ADSTERRA_FRAME_HOSTS.map((host) => `https://${host}`);
    const framed = policies[i]["frame-src"].slice(1);
    const streaming = framed.filter(
      (origin) => !origin.includes("youtube") && !adHosts.includes(origin) && origin !== TURNSTILE_ORIGIN,
    );
    assert.deepEqual(streaming, EMBED_HOSTS.map((host) => `https://${host}`));
    assert.deepEqual(framed.filter((origin) => adHosts.includes(origin)), adHosts);
    assert.ok(framed.includes(TURNSTILE_ORIGIN));
    assert.ok(streaming.every((origin) => isAllowedEmbed(`${origin}/embed/1`)));
    assert.equal(isAllowedEmbed("https://unrelated.test/embed/1"), false);
  }
});

test("the Worker loads its timing fix before anything from the build", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const main = /"main":\s*"([^"]+)"/.exec(read("wrangler.jsonc"))[1];
  const loaded = [...read(main).matchAll(/(?:import|from) "([^"]+)"/g)].map(([, path]) => path);
  assert.equal(loaded[0], "./worker-ticks.mjs");
  assert.ok(loaded.includes("../../.open-next/worker.js"));
});
