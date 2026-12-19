import { NextResponse, type NextRequest } from "next/server";

import { failedLink, isOutage, parseEmailLink } from "@/lib/auth/email-link";
import { safeNextPath } from "@/lib/auth/next-path";
import { reportError } from "@/lib/monitoring/report";
import { serverClient } from "@/lib/supabase/server";

/**
 * Emailed links land here when the project still uses Supabase's own email
 * templates. Trades the one-time code for a session cookie. Such a code only works
 * in the browser that asked for it, which is why ours send people to /auth/confirm.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const go = (path: string) => NextResponse.redirect(new URL(path, request.url));

  // A template that adds the token to this address instead.
  if (parseEmailLink((name) => searchParams.get(name))) {
    return go(`/auth/confirm?${searchParams}`);
  }
  const next = safeNextPath(searchParams.get("next"));
  const type = next.startsWith("/reset-password") ? "recovery" : null;
  const code = searchParams.get("code");
  const supabase = await serverClient();
  if (code && supabase) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return go(next);
    // An old link is normal. An outage is worth knowing about.
    if (isOutage(error)) {
      void reportError(error, { event: "auth.callback" });
      return go(failedLink(type, "busy"));
    }
  }
  return go(failedLink(type));
}
