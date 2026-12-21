import { AdsterraBanner } from "@/components/ads/adsterra-banner";
import { ADS_ENABLED, type AdPlacement } from "@/lib/ads/config";

export function AdSlot({
  placement,
  className = "",
  adsAllowed,
}: {
  placement: AdPlacement;
  className?: string;
  adsAllowed: boolean;
}) {
  if (!ADS_ENABLED || !adsAllowed || placement !== "site-footer") return null;

  return <AdsterraBanner className={className} />;
}
