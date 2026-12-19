/**
 * Ad configuration.
 *
 * No provider is wired yet — by design. This module defines *where* inventory
 * can appear and *what shape* each placement is, so adopting a network later is
 * a change to `components/ads/ad-slot.tsx` plus this file, and touches no page.
 *
 * The consent gate in `lib/ads/consent.ts` is the piece that is genuinely hard
 * to retrofit, which is why it exists before any network does.
 */

export type AdPlacement =
  | "home-leaderboard"
  | "home-in-feed"
  | "detail-sidebar"
  | "search-in-feed";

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
  "home-in-feed": {
    size: { width: 320, height: 250 },
    desktopSize: { width: 970, height: 250 },
    label: "In-feed",
  },
  "detail-sidebar": {
    size: { width: 300, height: 250 },
    label: "Sidebar",
  },
  "search-in-feed": {
    size: { width: 320, height: 250 },
    desktopSize: { width: 728, height: 90 },
    label: "In-feed",
  },
};

/**
 * Master switch. Ads stay off until a provider is chosen and configured, so
 * nothing renders a placeholder into production by accident.
 */
export const ADS_ENABLED = process.env.NEXT_PUBLIC_ADS_ENABLED === "true";

/** Shown in dev so slot positions are visible while laying pages out. */
export const ADS_DEBUG = process.env.NODE_ENV === "development";
