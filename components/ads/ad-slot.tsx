import { AdsterraBanner } from "@/components/ads/adsterra-banner";
import { ADS_ENABLED, PLACEMENTS, type AdPlacement } from "@/lib/ads/config";

/** The only way an ad gets onto a page. Nothing is requested from the network without a grant. */
export function AdSlot({
  placement,
  className = "",
  adsAllowed,
}: {
  placement: AdPlacement;
  className?: string;
  adsAllowed: boolean;
}) {
  if (!ADS_ENABLED || !adsAllowed) return null;

  return <AdsterraBanner units={PLACEMENTS[placement]} className={className} />;
}
