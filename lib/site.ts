/** Facts about this copy of the site, from the environment. All of it is public. */

const clean = (value: string | undefined) => value?.trim() || null;

/** The site's own address, without a slash at the end. */
export function siteUrl(env: Record<string, string | undefined> = process.env): string {
  const host = clean(env.VERCEL_PROJECT_PRODUCTION_URL);
  const raw = clean(env.NEXT_PUBLIC_SITE_URL) ?? (host ? `https://${host}` : null);
  return raw && URL.canParse(raw) ? new URL(raw).origin : "http://localhost:3000";
}
