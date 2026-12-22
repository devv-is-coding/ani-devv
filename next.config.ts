import type { NextConfig } from "next";

import { ADSTERRA_FRAME_HOSTS } from "./lib/ads/adsterra";
import { ARTWORK_HOSTS } from "./lib/anime/artwork";
import { TURNSTILE_ORIGIN } from "./lib/auth/bot-check";
import { FRAME_HOSTS } from "./lib/streaming/hosts";

/*
 * Pages are served from a prerendered shell, so a per-request nonce for scripts
 * isn't possible. The policy limits everything that doesn't need one: what may
 * be framed, who may frame us, where forms go, and plugins.
 */
const CONTENT_SECURITY_POLICY = [
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  `frame-src 'self' ${[
    ...[...FRAME_HOSTS, ...ADSTERRA_FRAME_HOSTS].map((host) => `https://${host}`),
    TURNSTILE_ORIGIN,
  ].join(" ")}`,
].join("; ");

const nextConfig: NextConfig = {
  // Cache Components turns on Partial Prerendering and unlocks `use cache` /
  // `cacheLife` / `cacheTag`, so most visits never reach the database.
  cacheComponents: true,
  // Links keep prefetching as they did before Next 16.5. Turning this on is a
  // separate change: node_modules/next/dist/docs/app/guides/adopting-partial-prefetching.md
  partialPrefetching: false,

  // Keeps `use cache` data across restarts, and shares it between servers when
  // Redis is set up. See lib/shared/cache-handler.mjs.
  cacheHandlers: {
    default: require.resolve("./lib/shared/cache-handler.mjs"),
  },

  // For `lib/monitoring/measure.ts`. Vercel sets VERCEL to "1".
  env: { BUILT_ON_VERCEL: process.env.VERCEL ?? "" },

  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      // These addresses hold a one-time sign-in token, so no other site may see them.
      // Not "no-referrer": the form on /auth/confirm would lose its Origin header.
      { source: "/auth/:path*", headers: [{ key: "Referrer-Policy", value: "same-origin" }] },
    ];
  },

  images: {
    // On Vercel pictures come straight from the hosts below, at their own size, as they do
    // on Cloudflare. Vercel counts every resized copy, and answers 402 for all of them once
    // the plan's few thousand a month are used up. No other cover helps then.
    unoptimized: process.env.VERCEL === "1",
    // The only hosts covers and banners come from. The image optimizer fetches what
    // it is given, so this list stays as short as possible.
    remotePatterns: ARTWORK_HOSTS.map(([hostname, folder]) => ({
      protocol: "https" as const,
      hostname,
      pathname: `${folder}**`,
    })),
    // Changed artwork nearly always has a new address, so resized copies stay valid.
    minimumCacheTTL: 60 * 60 * 24 * 31,
    // Covers are portrait; these widths match the card sizes we actually render.
    imageSizes: [96, 128, 185, 256, 320, 460],
  },
};

export default nextConfig;
