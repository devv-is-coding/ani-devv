import { safeNextPath } from "./next-path";

/** The links our emails hold. See supabase/templates/. */
const LINK_TYPES = ["signup", "email", "recovery", "email_change"] as const;
export type LinkType = (typeof LINK_TYPES)[number];

export interface EmailLink {
  tokenHash: string;
  type: LinkType;
}

/** Null when the link is cut off or was changed. */
export function parseEmailLink(get: (name: string) => unknown): EmailLink | null {
  const tokenHash = get("token_hash");
  const type = LINK_TYPES.find((known) => known === get("type"));
  return type && typeof tokenHash === "string" && /^[\w-]{20,200}$/.test(tokenHash)
    ? { tokenHash, type }
    : null;
}

/**
 * Where a link leads once it worked. Supabase puts the whole callback address in
 * the email, so the path is taken out of it. Only this site's own is accepted.
 */
export function afterLink(type: LinkType | null, next: unknown, host: string | null): string {
  // The session it gives is for choosing a password, whatever the link says.
  if (type === "recovery") return "/reset-password";
  const fallback = type === "email_change" ? "/settings" : "/library";
  if (typeof next !== "string") return fallback;
  if (!/^https?:\/\//i.test(next)) return safeNextPath(next, fallback);
  const url = URL.parse(next);
  return url && url.host === host ? safeNextPath(url.searchParams.get("next"), fallback) : fallback;
}

/** Where a link leads that didn't work. "link": expired or used. "busy": not checked. */
export const failedLink = (type: LinkType | null, reason: "link" | "busy" = "link") =>
  `${type === "recovery" ? "/forgot-password" : "/login"}?error=${reason}`;

/**
 * Whether Supabase itself failed, rather than turning the link down. An answer
 * that never came has status 0. Too many requests isn't the link's fault either.
 */
export const isOutage = ({ status = 0 }: { status?: number }) =>
  status < 400 || status >= 500 || status === 429;

/**
 * Whether a form was sent from this site. Without this, another site could sign
 * someone in to an account that isn't theirs.
 */
export function isOwnForm(headers: Pick<Headers, "get">): boolean {
  const site = headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = URL.parse(headers.get("origin") ?? "");
  return origin !== null && origin.host === siteHost(headers);
}

/** The host the visitor used, also behind a proxy. */
export const siteHost = (headers: Pick<Headers, "get">) =>
  headers.get("x-forwarded-host") ?? headers.get("host");
