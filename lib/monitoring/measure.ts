/**
 * Vercel's Web Analytics and Speed Insights. Only Vercel answers their addresses, so
 * they stay out of local builds and the Worker. `next.config.ts` writes the answer into
 * the build: asked again while running it could differ, and break pages made earlier.
 */
export const MEASURED = process.env.BUILT_ON_VERCEL === "1";

/**
 * What may be sent about a visit: the page, never what follows it. That can be the
 * words of a search, or a one-time sign-in code. The pages that handle those codes
 * aren't reported at all.
 */
export function withoutPrivateParts<E extends { url: string }>(event: E): E | null {
  const url = URL.parse(event.url);
  if (!url || /^\/(auth|reset-password)(\/|$)/.test(url.pathname)) return null;
  return { ...event, url: url.origin + url.pathname };
}
