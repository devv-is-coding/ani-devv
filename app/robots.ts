import type { MetadataRoute } from "next";

import { siteUrl } from "@/lib/site";

/**
 * Asks crawlers to leave alone what costs a database request per address, and
 * what is only about one visitor. It is a request, not protection: the limits
 * are enforced in lib/shared/limits.ts.
 *
 * GPTBot collects pages to train AI. On 2026-12-20 it opened a title about every two
 * seconds and was the only visitor, which is a lot for a free hosting plan.
 */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // `/search` itself is allowed. Every filter combination is not.
        disallow: ["/api/", "/auth/", "/search?", "/watch/"],
      },
      { userAgent: "GPTBot", disallow: "/" },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
