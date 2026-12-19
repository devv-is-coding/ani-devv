import type { MetadataRoute } from "next";

import { siteUrl } from "@/lib/site";

/**
 * Asks crawlers to leave alone what costs an AniList request per address, and
 * what is only about one visitor. It is a request, not protection: the limits
 * are enforced in lib/shared/limits.ts.
 */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // `/search` itself is allowed. Every filter combination is not.
      disallow: ["/api/", "/auth/", "/search?", "/watch/"],
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
