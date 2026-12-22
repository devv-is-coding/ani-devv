import { AdSlot } from "@/components/ads/ad-slot";
import { ADS_ENABLED } from "@/lib/ads/config";
import { canServeAds } from "@/lib/ads/consent";
import { readConsent } from "@/lib/ads/read-consent";

export async function FooterAd() {
  if (!ADS_ENABLED) return null;

  return (
    <AdSlot
      placement="site-footer"
      className="shell mb-8"
      adsAllowed={canServeAds(await readConsent())}
    />
  );
}
