import { NextResponse, type NextRequest } from "next/server";

import { safeNextPath } from "@/lib/auth/next-path";
import { serverClient } from "@/lib/supabase/server";

/** Emailed links land here. Trades the one-time code for a session cookie. */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const supabase = await serverClient();
  if (code && supabase) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(
        new URL(safeNextPath(searchParams.get("next")), request.url),
      );
    }
  }
  return NextResponse.redirect(new URL("/login?error=link", request.url));
}
