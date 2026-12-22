import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { loadApp } from "./load-app.mjs";

const {
  AUTO_GRANT_DELAY_MS,
  autoGrantDelay,
  canServeAds,
  DEFAULT_CONSENT,
  parseConsent,
} = await loadApp(
  "lib/ads/consent.ts",
);
const { AdSlot } = await loadApp("components/ads/ad-slot.tsx", {
  env: { NEXT_PUBLIC_ADS_ENABLED: "true" },
});

test("advertising stays blocked until a grant is saved", () => {
  assert.equal(canServeAds(DEFAULT_CONSENT), false);
  assert.equal(canServeAds(parseConsent(undefined)), false);
  assert.equal(canServeAds(parseConsent("{malformed")), false);
  assert.equal(canServeAds(parseConsent('{"advertising":"denied"}')), false);
  assert.equal(canServeAds(parseConsent('{"advertising":"granted"}')), true);
});

test("the no-choice grant timer keeps its deadline across visits", () => {
  const startedAt = 1_000;
  assert.equal(autoGrantDelay(null, startedAt), 60 * 1000);
  assert.equal(autoGrantDelay(String(startedAt), startedAt + 30 * 1000), 30 * 1000);
  assert.equal(autoGrantDelay(String(startedAt), startedAt + 60 * 1000), 0);
  assert.equal(autoGrantDelay("invalid", startedAt), 60 * 1000);
  assert.equal(autoGrantDelay(String(startedAt + 1), startedAt), 60 * 1000);
});

test("both choices can be pressed", async () => {
  const { AdvertisingConsentChoices } = await loadApp("components/ads/consent-choices.tsx", {
    stubs: { "@/app/actions/advertising-consent": "export const saveAdvertisingConsent = async () => {};" },
  });
  const html = renderToStaticMarkup(createElement(AdvertisingConsentChoices));
  assert.match(html, /Allow ads/);
  assert.match(html, /Reject ads/);
  assert.doesNotMatch(html, / disabled=/);
});

test("the notice about ad blockers can always be closed", async () => {
  const { AdBlockNotice } = await loadApp("components/ads/ad-block-notice.tsx");
  const html = renderToStaticMarkup(createElement(AdBlockNotice));
  assert.match(html, /only banners, not pop-ups/);
  assert.match(html, /No thanks/);
});

test("an ad slot stays empty without consent, and while ads are turned off", async () => {
  const slot = { placement: "site-footer" };
  assert.equal(AdSlot({ ...slot, adsAllowed: false }), null);
  assert.ok(AdSlot({ ...slot, adsAllowed: true }));
  const off = await loadApp("components/ads/ad-slot.tsx", { env: { NEXT_PUBLIC_ADS_ENABLED: undefined } });
  assert.equal(off.AdSlot({ ...slot, adsAllowed: true }), null);
});

test("nothing says a different time than the timer uses", async () => {
  assert.equal(AUTO_GRANT_DELAY_MS, 60 * 1000);
  for (const file of ["app/privacy/page.tsx", "components/ads/consent-ui.tsx"]) {
    const text = (await readFile(new URL(`../${file}`, import.meta.url), "utf8")).replace(/\s+/g, " ");
    assert.match(text, /one minute/);
    assert.doesNotMatch(text, /\d+ minutes/);
  }
});
