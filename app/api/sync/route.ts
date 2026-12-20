import { connection, type NextRequest } from "next/server";

import { readSyncStatus } from "@/lib/anime/sources/catalog";
import { reportError } from "@/lib/monitoring/report";
import { mayReadMetrics } from "@/lib/monitoring/token";

/**
 * How the sync job is doing, for whoever runs the site: GET /api/sync with
 * `Authorization: Bearer <METRICS_TOKEN>`. For each task: the last try, the last
 * success, what it changed, failed and refused requests, and the next run.
 */
export async function GET(request: NextRequest) {
  await connection();
  const headers = { "Cache-Control": "no-store" };
  if (!mayReadMetrics(request)) {
    return Response.json({ error: "Not allowed" }, { status: 401, headers });
  }
  try {
    const status = await readSyncStatus();
    const failing = status.tasks.filter(({ failuresInARow }) => failuresInARow > 0);
    return Response.json(
      { status: failing.length > 0 ? "degraded" : "ok", failing: failing.map(({ task }) => task), ...status },
      { headers },
    );
  } catch (error) {
    void reportError(error, { event: "api.sync" });
    return Response.json({ error: "The catalog can't be read" }, { status: 503, headers });
  }
}
