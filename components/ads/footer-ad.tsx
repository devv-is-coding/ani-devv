import { cookies } from "next/headers";

import { AdSlot } from "@/components/ads/ad-slot";
import { ADS_ENABLED } from "@/lib/ads/config";
import {
  canServeAds,
  CONSENT_COOKIE,
  parseConsent,
} from "@/lib/ads/consent";

export async function FooterAd() {
  if (!ADS_ENABLED) return null;

  const cookieStore = await cookies();
  const consent = parseConsent(cookieStore.get(CONSENT_COOKIE)?.value);

  return (
    <AdSlot
      placement="site-footer"
      className="shell mb-8"
      adsAllowed={canServeAds(consent)}
    />
  );
}
