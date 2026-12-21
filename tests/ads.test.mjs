import assert from "node:assert/strict";
import { test } from "node:test";

import { loadApp } from "./load-app.mjs";

const { canServeAds, DEFAULT_CONSENT, parseConsent } = await loadApp(
  "lib/ads/consent.ts",
);
const { AdSlot } = await loadApp("components/ads/ad-slot.tsx", {
  env: { NEXT_PUBLIC_ADS_ENABLED: "true" },
});

test("advertising requires an explicit grant", () => {
  assert.equal(canServeAds(DEFAULT_CONSENT), false);
  assert.equal(canServeAds(parseConsent(undefined)), false);
  assert.equal(canServeAds(parseConsent("{malformed")), false);
  assert.equal(canServeAds(parseConsent('{"advertising":"denied"}')), false);
  assert.equal(canServeAds(parseConsent('{"advertising":"granted"}')), true);
});

test("ad slots stay hidden without consent and outside the configured footer", () => {
  assert.equal(AdSlot({ placement: "site-footer", adsAllowed: false }), null);
  assert.equal(AdSlot({ placement: "home-leaderboard", adsAllowed: true }), null);
  assert.ok(AdSlot({ placement: "site-footer", adsAllowed: true }));
});
