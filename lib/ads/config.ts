/**
 * Ad configuration.
 *
 * The footer is configured for the publisher-provided Adsterra banner sizes.
 *
 * The consent gate in `lib/ads/consent.ts` is the piece that is genuinely hard
 * to retrofit, which is why it exists before any network does.
 */

export type AdPlacement =
  | "home-leaderboard"
  | "site-footer";

export interface AdSize {
  width: number;
  height: number;
}

export interface PlacementConfig {
  /** Reserved box, so filling the slot never shifts layout (protects CLS). */
  size: AdSize;
  /** Larger box used from `md` up, when the placement is responsive. */
  desktopSize?: AdSize;
  label: string;
}

export const PLACEMENTS: Record<AdPlacement, PlacementConfig> = {
  "home-leaderboard": {
    size: { width: 320, height: 100 },
    desktopSize: { width: 728, height: 90 },
    label: "Leaderboard",
  },
  "site-footer": {
    size: { width: 320, height: 50 },
    desktopSize: { width: 728, height: 90 },
    label: "Footer leaderboard",
  },
};

/**
 * Public build-time switch; keep disabled until the integration is ready for
 * the environment where the build will be deployed.
 */
export const ADS_ENABLED = process.env.NEXT_PUBLIC_ADS_ENABLED === "true";
