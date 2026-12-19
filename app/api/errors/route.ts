import type { NextRequest } from "next/server";

import { MAX_BODY, parseClientError } from "@/lib/monitoring/client-errors";
import { reportError } from "@/lib/monitoring/report";
import { refuseIfBusy } from "@/lib/shared/limits";

/** Failures in the browser: POST /api/errors. See lib/monitoring/browser.ts. */
export async function POST(request: NextRequest) {
  const refused = await refuseIfBusy("errors", request.headers);
  if (refused) return refused;
  if (Number(request.headers.get("content-length")) > MAX_BODY * 4) {
    return new Response(null, { status: 413 });
  }
  const report = parseClientError(await request.text());
  if (!report) return new Response(null, { status: 400 });
  await reportError(new Error(report.message), {
    event: `browser.${report.event}`,
    kind: "browser",
    digest: report.digest,
  });
  return new Response(null, { status: 204 });
}
