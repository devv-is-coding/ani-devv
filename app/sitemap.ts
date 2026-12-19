import type { MetadataRoute } from "next";
import { connection } from "next/server";

import { getCurrentSeason, getFeatured, searchAnime, type SearchQuery } from "@/lib/anime";
import { siteUrl } from "@/lib/site";

const PAGES = ["", "/search", "/genres", "/schedule", "/privacy", "/terms", "/copyright"];

/**
 * The fixed pages and the titles people look for most. It asks for the same lists
 * as the home page, so it normally costs no AniList requests of its own.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const base = siteUrl();
  const { season, year } = await getCurrentSeason();
  const queries: SearchQuery[] = [
    { season, seasonYear: year, sort: "popularity", perPage: 9 },
    { status: "upcoming", sort: "popularity", perPage: 14 },
    { sort: "popularity", perPage: 12 },
    { sort: "recent", perPage: 24 },
  ];
  // Without AniList the sitemap is shorter, not broken.
  const lists = await Promise.allSettled([
    getFeatured(),
    ...queries.map((query) => searchAnime(query)),
  ]);
  const ids = new Set(
    lists.flatMap((list) =>
      list.status === "fulfilled" ? list.value.items.map((anime) => anime.id) : [],
    ),
  );
  return [...PAGES, ...[...ids].map((id) => `/anime/${id}`)].map((path) => ({
    url: `${base}${path || "/"}`,
  }));
}
