import type { NextRequest } from "next/server";

import { getVersions } from "@/lib/anime";
import { readPositive } from "@/lib/anime/load";
import { refuseIfBusy } from "@/lib/shared/limits";

/**
 * When each part of the catalog last changed: GET /api/live, or /api/live?anime=1
 * for one title. Open pages ask this now and then, and only load something new
 * when an answer is different (components/live-updates.tsx).
 */
export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("anime");
  const anime = raw === null ? undefined : readPositive(raw, 2 ** 31 - 1);
  if (anime === null) return Response.json({ error: "Not a title" }, { status: 400 });
  const refused = await refuseIfBusy("live", request.headers);
  if (refused) return refused;
  return Response.json(await getVersions(anime), {
    headers: { "Cache-Control": "public, max-age=30, s-maxage=30" },
  });
}
