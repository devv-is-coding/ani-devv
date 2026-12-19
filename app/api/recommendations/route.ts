import type { NextRequest } from "next/server";

import { getRecommendations } from "@/lib/anime";
import { toRef } from "@/lib/format";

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
  ]
    .slice(0, MAX_IDS)
    .sort((a, b) => a - b);
  if (ids.length === 0) return Response.json([]);
  try {
    const items = await getRecommendations(ids);
    return Response.json(items.map(toRef), {
      headers: { "Cache-Control": "public, max-age=3600" },
    });
  } catch (error) {
    console.error("[recommendations]", error);
    return Response.json({ error: "Suggestions are busy" }, { status: 503 });
  }
}
