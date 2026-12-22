import { cookies } from "next/headers";

import { CONSENT_COOKIE, parseConsent, type ConsentState } from "./consent";

/** The visitor's saved choice. Reads the request, so call it inside `<Suspense>`. */
export async function readConsent(): Promise<ConsentState> {
  const cookieStore = await cookies();
  return parseConsent(cookieStore.get(CONSENT_COOKIE)?.value);
}
