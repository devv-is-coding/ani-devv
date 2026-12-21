import Link from "next/link";
import { cookies } from "next/headers";

import { saveAdvertisingConsent } from "@/app/actions/advertising-consent";
import { button } from "@/components/ui/button";
import { ADS_ENABLED } from "@/lib/ads/config";
import {
  canServeAds,
  CONSENT_COOKIE,
  parseConsent,
} from "@/lib/ads/consent";

function ConsentChoice({
  value,
  label,
  variant,
  disabled = false,
}: {
  value: "granted" | "denied";
  label: string;
  variant: "primary" | "secondary";
  disabled?: boolean;
}) {
  return (
    <form action={saveAdvertisingConsent}>
      <input type="hidden" name="advertising" value={value} />
      <button className={button(variant, "sm")} type="submit" disabled={disabled}>
        {label}
      </button>
    </form>
  );
}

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
          <h2 className="font-semibold text-fg">Advertising preferences</h2>
          <p>
            We use Adsterra banners, and our settings may allow adult ads. If
            you allow ads, Adsterra may use browser or device details and
            storage to serve and measure them.{" "}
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
          <ConsentChoice value="granted" label="Allow ads" variant="primary" />
          <ConsentChoice value="denied" label="Reject ads" variant="secondary" disabled/>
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
      <p>Current choice: {choice}. The choice is stored for up to 180 days.</p>
      <p>
        This site uses Adsterra banners. Adult ads may appear. When you allow
        ads, Adsterra may receive your IP address, browser or device details,
        and page or referrer information, and may use cookies or similar
        storage.{" "}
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
      <div className="flex flex-wrap gap-2">
        <ConsentChoice value="granted" label="Allow ads" variant="primary" />
        <ConsentChoice value="denied" label="Reject ads" variant="secondary" disabled />
      </div>
    </section>
  );
}
