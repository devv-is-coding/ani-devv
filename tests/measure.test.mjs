/** What Vercel's visitor numbers may contain. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { loadApp } from "./load-app.mjs";

const { withoutPrivateParts } = await loadApp("lib/monitoring/measure.ts");
const sent = (path) => withoutPrivateParts({ type: "pageview", url: `https://site.test${path}` });

test("only the page is reported, without search words or anything after them", () => {
  assert.deepEqual(sent("/search?q=my+secret#top"), { type: "pageview", url: "https://site.test/search" });
  assert.equal(sent("/anime/21").url, "https://site.test/anime/21");
  assert.equal(sent("/login?next=/library").url, "https://site.test/login");
});

test("pages that handle sign-in codes are never reported", () => {
  for (const path of ["/auth/confirm?token_hash=abc&type=signup", "/auth/callback?code=abc", "/reset-password?code=abc", "/auth"]) {
    assert.equal(sent(path), null);
  }
  assert.equal(withoutPrivateParts({ type: "vital", url: "not an address" }), null);
  assert.ok(sent("/authors"));
});

test("visits are measured on Vercel only", async () => {
  for (const [BUILT_ON_VERCEL, expected] of [["1", true], ["", false], [undefined, false]]) {
    const { MEASURED } = await loadApp("lib/monitoring/measure.ts", { env: { BUILT_ON_VERCEL } });
    assert.equal(MEASURED, expected);
  }
});
