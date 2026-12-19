import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components (Next 16) turns on Partial Prerendering by default and
  // unlocks `use cache` / `cacheLife` / `cacheTag`. The upstream API is capped
  // at 30 req/min, so serving from a prerendered shell is load-bearing here,
  // not an optimisation.
  cacheComponents: true,

  experimental: {
    // Surfaces the "Instant Navs" panel in Next DevTools so we can inspect
    // exactly what lands in the static shell per route.
    instantNavigationDevToolsToggle: true,
  },

  images: {
    remotePatterns: [
      { protocol: "https", hostname: "s4.anilist.co" },
      { protocol: "https", hostname: "i.ytimg.com" },
    ],
    // AniList gives changed artwork a new address, so resized copies stay valid.
    minimumCacheTTL: 60 * 60 * 24 * 31,
    // Covers are portrait; these widths match the card sizes we actually render.
    imageSizes: [96, 128, 185, 256, 320, 460],
  },
};

export default nextConfig;
