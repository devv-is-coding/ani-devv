import type { NextRequest } from "next/server";

import { searchAnime } from "@/lib/anime";
import { coversOf } from "@/lib/anime/artwork";
import { displayTitle, metaLine } from "@/lib/format";
import { reportError } from "@/lib/monitoring/report";
import { refuseIfBusy } from "@/lib/shared/limits";

export interface Suggestion {
  id: number;
  title: string;
  meta: string;
  covers: string[];
}

/** Search suggestions: GET /api/suggest?q=frieren */
export async function GET(request: NextRequest) {
  const term = (request.nextUrl.searchParams.get("q") ?? "").trim().toLowerCase();
  if (term.length < 2 || term.length > 100) return Response.json([]);
  const refused = await refuseIfBusy("suggest", request.headers);
  if (refused) return refused;
  try {
    const { items } = await searchAnime({ term, perPage: 6 }, request.signal);
    return Response.json(
      items.map(
        (anime): Suggestion => ({
          id: anime.id,
          title: displayTitle(anime.title),
          meta: metaLine(anime),
          covers: coversOf(anime.coverImage),
        }),
      ),
      { headers: { "Cache-Control": "public, max-age=300" } },
    );
  } catch (error) {
    // The search box drops its request on every key press. That isn't a failure.
    if (request.signal.aborted) return new Response(null, { status: 499 });
    void reportError(error, { event: "api.suggest" });
    return Response.json({ error: "Search is busy" }, { status: 503 });
  }
}
