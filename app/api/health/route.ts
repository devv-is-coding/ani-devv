import { timingSafeEqual } from "node:crypto";
import { connection, type NextRequest } from "next/server";

import { health, snapshot, type Health } from "@/lib/monitoring/metrics";
import { redisConfig } from "@/lib/shared/redis.mjs";
import { supabaseConfig } from "@/lib/supabase/config";

/** A short comparison time would give the token away one character at a time. */
function mayReadMetrics(request: NextRequest): boolean {
  const expected = process.env.METRICS_TOKEN;
  if (!expected) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${expected}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

/**
 * For an uptime monitor: GET /api/health.
 *
 * It answers 200 while this server works. An outage at AniList or in the database
 * shows as "degraded", still with a 200, because restarting this server wouldn't
 * help. The states come from real traffic: checking the health never spends an
 * AniList request. With `Authorization: Bearer <METRICS_TOKEN>` it adds counters.
 */
export async function GET(request: NextRequest) {
  // Without this the answer from the build would be served forever.
  await connection();
  const services: Record<string, Health | "off"> = {
    anilist: health("anilist"),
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
