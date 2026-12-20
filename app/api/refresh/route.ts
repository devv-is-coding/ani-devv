import type { NextRequest } from "next/server";

import { MAX_IDS_PER_REQUEST, searchAnime } from "@/lib/anime";
import { toRef } from "@/lib/format";
import { reportError } from "@/lib/monitoring/report";
import { refuseIfBusy } from "@/lib/shared/limits";

/**
 * Current details for saved titles: GET /api/refresh?ids=1,2,3
 *
 * A title that is missing from the answer isn't in the catalog, or is for adults
 * only. The browser then keeps what was saved.
 */
export async function GET(request: NextRequest) {
  const ids = [
    ...new Set(
      (request.nextUrl.searchParams.get("ids") ?? "")
        .split(",", MAX_IDS_PER_REQUEST + 1)
        .map(Number)
        .filter((id) => Number.isInteger(id) && id > 0 && id < 2 ** 31),
    ),
  ];
  if (ids.length === 0 || ids.length > MAX_IDS_PER_REQUEST) {
    return Response.json({ error: `Send 1 to ${MAX_IDS_PER_REQUEST} ids` }, { status: 400 });
  }
  const refused = await refuseIfBusy("refresh", request.headers);
  if (refused) return refused;
  try {
    const { items } = await searchAnime(
      { ids, sort: "popularity", perPage: MAX_IDS_PER_REQUEST },
      request.signal,
    );
    return Response.json(items.map(toRef), {
      headers: { "Cache-Control": "private, max-age=3600" },
    });
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    void reportError(error, { event: "api.refresh" });
    return Response.json({ error: "Details are busy" }, { status: 503 });
  }
}
