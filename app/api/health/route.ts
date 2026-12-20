import { connection, type NextRequest } from "next/server";

import { health, snapshot, type Health } from "@/lib/monitoring/metrics";
import { mayReadMetrics } from "@/lib/monitoring/token";
import { redisConfig } from "@/lib/shared/redis.mjs";
import { supabaseConfig } from "@/lib/supabase/config";

/**
 * For an uptime monitor: GET /api/health.
 *
 * It answers 200 while this server works. An outage of the catalog, a provider or
 * the database shows as "degraded", still with a 200, because restarting this server
 * wouldn't help. The states come from real traffic: checking the health asks nobody
 * anything. With `Authorization: Bearer <METRICS_TOKEN>` it adds counters. How the
 * sync job is doing is at /api/sync.
 */
export async function GET(request: NextRequest) {
  // Without this the answer from the build would be served forever.
  await connection();
  const services: Record<string, Health | "off"> = {
    catalog: supabaseConfig ? health("catalog") : "off",
    // Only asked by the site while the catalog can't be read.
    kitsu: health("kitsu"),
    streams: health("streams"),
    database: supabaseConfig ? health("database") : "off",
  };
  const degraded = Object.values(services).includes("failing");
  return Response.json(
    {
      status: degraded ? "degraded" : "ok",
      services,
      sharedState: redisConfig() ? "redis" : "local",
      ...(mayReadMetrics(request)
        ? { uptimeSeconds: Math.floor(process.uptime()), metrics: snapshot() }
        : {}),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
