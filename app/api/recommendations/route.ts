import type { NextRequest } from "next/server";

import { getRecommendations } from "@/lib/anime";
import { toRef } from "@/lib/format";
import { reportError } from "@/lib/monitoring/report";
import { refuseIfBusy } from "@/lib/shared/limits";

const MAX_IDS = 5;

/** Suggestions from liked titles: GET /api/recommendations?ids=1,2,3 */
export async function GET(request: NextRequest) {
  const ids = [
    ...new Set(
      (request.nextUrl.searchParams.get("ids") ?? "")
        .split(",")
        .map(Number)
        .filter((id) => Number.isInteger(id) && id > 0 && id < 2 ** 31),
    ),
  ].slice(0, MAX_IDS);
  if (ids.length === 0) return Response.json([]);
  const refused = await refuseIfBusy("recommendations", request.headers);
  if (refused) return refused;
  try {
    const items = await getRecommendations(ids, request.signal);
    return Response.json(items.map(toRef), {
      headers: { "Cache-Control": "public, max-age=3600" },
    });
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    void reportError(error, { event: "api.recommendations" });
    return Response.json({ error: "Suggestions are busy" }, { status: 503 });
  }
}
