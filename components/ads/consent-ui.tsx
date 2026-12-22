import Link from "next/link";
import { cookies } from "next/headers";

import { AdvertisingConsentChoices } from "@/components/ads/consent-choices";
import { WhyAds } from "@/components/ads/why-ads";
import { ADS_ENABLED } from "@/lib/ads/config";
import {
  canServeAds,
  CONSENT_COOKIE,
  parseConsent,
} from "@/lib/ads/consent";

async function readConsent() {
  const cookieStore = await cookies();
  return parseConsent(cookieStore.get(CONSENT_COOKIE)?.value);
}

export async function AdvertisingConsentBanner() {
  if (!ADS_ENABLED) return null;

  const consent = await readConsent();
  if (consent.advertising !== "unknown") return null;

  return (
    <aside
      aria-label="Advertising preferences"
      className="fixed inset-x-0 bottom-[calc(3.5rem_+_env(safe-area-inset-bottom))] z-40 border border-ink-700 bg-ink-900 md:bottom-0"
    >
      <div className="shell flex flex-col gap-3 py-4 md:flex-row md:items-center md:justify-between">
        <div className="max-w-prose space-y-1 text-sm text-fg-muted">
          <h2 className="text-base font-semibold text-fg">Support anidevv by allowing ads</h2>
          <p className="text-fg">
            <WhyAds />
          </p>
          <p>
            The banners come from Adsterra and may include adult ads. If you do
            not choose, ads will be enabled automatically after one minute.
            Adsterra may use browser or device details and storage to
            serve and measure ads.{" "}
            <Link
              href="/privacy"
              className="font-semibold text-sakura-400 underline underline-offset-4"
            >
              Read our Privacy page
            </Link>
            .
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <AdvertisingConsentChoices autoGrantAfterDelay />
        </div>
      </div>
    </aside>
  );
}

export async function AdvertisingConsentPreferences() {
  const consent = await readConsent();
  const choice = canServeAds(consent)
    ? "Ads allowed"
    : consent.advertising === "denied"
      ? "Ads rejected"
      : "No choice saved";

  return (
    <section className="space-y-3">
      <h2 className="text-2xl font-bold text-fg">Advertising preferences</h2>
      <p>
        <WhyAds />
      </p>
      <p>Current choice: {choice}. The choice is stored for up to 180 days.</p>
      <p>
        If you do not choose within one minute, ads are enabled automatically.
        You can reject them here at any time.
      </p>
      <p>
        This site uses Adsterra banners. Adult ads may appear. When ads are
        enabled, Adsterra may receive your IP address, browser or device
        details, and page or referrer information, and may use cookies or
        similar storage.{" "}
        <a
          href="https://adsterra.com/privacy-policy/"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-sakura-400 underline underline-offset-4"
        >
          Read Adsterra&apos;s privacy policy
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        .
      </p>
      <AdvertisingConsentChoices />
    </section>
  );
}
