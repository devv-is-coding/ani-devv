import { NextResponse, type NextRequest } from "next/server";

import {
  afterLink,
  failedLink,
  isOutage,
  isOwnForm,
  parseEmailLink,
  siteHost,
} from "@/lib/auth/email-link";
import { reportError } from "@/lib/monitoring/report";
import { serverClient } from "@/lib/supabase/server";

/** The button on /auth/confirm. Trades the one-time token for a session cookie. */
export async function POST(request: NextRequest) {
  if (!isOwnForm(request.headers)) return new Response("Forbidden", { status: 403 });
  // 303, so the browser asks for the next page instead of sending the form again.
  const go = (path: string) => NextResponse.redirect(new URL(path, request.url), 303);

  const form = await request.formData().catch(() => null);
  const link = form && parseEmailLink((name) => form.get(name));
  const supabase = await serverClient();
  if (!link || !supabase) return go(failedLink(link?.type ?? null));

  const { error } = await supabase.auth.verifyOtp({
    token_hash: link.tokenHash,
    type: link.type,
  });
  if (error) {
    const outage = isOutage(error);
    if (outage) void reportError(error, { event: "auth.verify" });
    return go(failedLink(link.type, outage ? "busy" : "link"));
  }
  return go(afterLink(link.type, form.get("next"), siteHost(request.headers)));
}
