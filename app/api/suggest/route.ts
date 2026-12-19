import type { NextRequest } from "next/server";

import { searchAnime } from "@/lib/anime";
import { displayTitle, metaLine } from "@/lib/format";

export interface Suggestion {
  id: number;
  title: string;
  meta: string;
  cover: string | null;
}

/** Search suggestions: GET /api/suggest?q=frieren */
export async function GET(request: NextRequest) {
  const term = (request.nextUrl.searchParams.get("q") ?? "").trim().toLowerCase();
  if (term.length < 2 || term.length > 100) return Response.json([]);
  try {
    const { items } = await searchAnime({ term, perPage: 6 });
    return Response.json(
      items.map(
        (anime): Suggestion => ({
          id: anime.id,
          title: displayTitle(anime.title),
          meta: metaLine(anime),
          cover: anime.coverImage.large,
        }),
      ),
      { headers: { "Cache-Control": "public, max-age=300" } },
    );
  } catch (error) {
    console.error("[suggest]", error);
    return Response.json({ error: "Search is busy" }, { status: 503 });
  }
}
