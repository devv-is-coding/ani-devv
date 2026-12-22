/** Facts about this copy of the site, from the environment. All of it is public. */

const clean = (value: string | undefined) => value?.trim() || null;

/**
 * Spelled out, because Next.js puts a value into the build only where its full name
 * is written. Cloudflare has these while building and not while running, so a page made
 * there later would otherwise name localhost as its address.
 */
const fromBuild = {
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  NEXT_PUBLIC_CONTACT_EMAIL: process.env.NEXT_PUBLIC_CONTACT_EMAIL,
  VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
};

/**
 * Where visitors can write to. Not in the code, because the code is public and this may
 * be someone's own address. Null hides every mention of it.
 */
export function contactEmail(): string | null {
  const address = clean(fromBuild.NEXT_PUBLIC_CONTACT_EMAIL);
  return address && /^[^\s@?&]+@[^\s@?&]+\.[^\s@?&]+$/.test(address) ? address : null;
}

/** The site's own address, without a slash at the end. */
export function siteUrl(env: Record<string, string | undefined> = fromBuild): string {
  const host = clean(env.VERCEL_PROJECT_PRODUCTION_URL);
  const raw = clean(env.NEXT_PUBLIC_SITE_URL) ?? (host ? `https://${host}` : null);
  return raw && URL.canParse(raw) ? new URL(raw).origin : "http://localhost:3000";
}
