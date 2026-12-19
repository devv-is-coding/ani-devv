/**
 * Where to go after signing in. Only a path on this site is allowed: anything
 * else would let a crafted link send people to another site.
 */
export function safeNextPath(value: string | null | undefined, fallback = "/library"): string {
  if (!value || !value.startsWith("/") || /[\\\s]/.test(value)) return fallback;
  const base = "https://site.invalid";
  if (!URL.canParse(value, base)) return fallback;
  const url = new URL(value, base);
  return url.origin === base ? url.pathname + url.search + url.hash : fallback;
}
