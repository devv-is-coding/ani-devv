import { ADSTERRA_UNITS, type AdsterraUnit } from "./adsterra";

/** The places that can show an ad. A new one needs its own units from the ad network. */
export type AdPlacement = "site-footer";

/** The unit for each screen size. A unit's own size is the size of its place. */
export interface PlacementUnits {
  narrow: AdsterraUnit;
  wide: AdsterraUnit;
}

export const PLACEMENTS: Record<AdPlacement, PlacementUnits> = {
  "site-footer": { narrow: ADSTERRA_UNITS.mobile, wide: ADSTERRA_UNITS.desktop },
};

/** Read while building, so changing the setting needs a new build. */
export const ADS_ENABLED = process.env.NEXT_PUBLIC_ADS_ENABLED === "true";
