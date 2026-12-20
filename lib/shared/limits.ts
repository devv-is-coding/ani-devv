import { createHash } from "node:crypto";

import { MemoryBucket, SharedBucket, type Bucket, type Rule } from "./bucket";
import { sharedRedis } from "./redis.mjs";

const KEY = Symbol.for("anidevv.bucket");

/** One bucket for the whole process. Next.js can load this module more than once. */
export function sharedBucket(): Bucket {
  const store = globalThis as { [KEY]?: Bucket };
  const redis = sharedRedis();
  return (store[KEY] ??= redis ? new SharedBucket(redis) : new MemoryBucket());
}

/** Per visitor. Each one is generous for a person and tight for a script. */
export const VISITOR_RULES = {
  /** Typing in the search box sends one request per pause. */
  suggest: { limit: 40, burst: 15, windowMs: 60_000 },
  search: { limit: 40, burst: 15, windowMs: 60_000 },
  recommendations: { limit: 10, burst: 5, windowMs: 60_000 },
  refresh: { limit: 10, burst: 5, windowMs: 60_000 },
  /** One every two minutes per open page. */
  live: { limit: 30, burst: 10, windowMs: 60_000 },
  errors: { limit: 10, burst: 5, windowMs: 60_000 },
} satisfies Record<string, Rule>;

/**
 * The visitor's address, taken from the end of `x-forwarded-for`: each proxy
 * adds the address it saw, so anything further left can be made up by the
 * visitor. `TRUSTED_PROXY_HOPS` says how many proxies stand in front.
 */
export function visitorAddress(
  headers: Pick<Headers, "get">,
  hops = Number(process.env.TRUSTED_PROXY_HOPS) || 1,
): string {
  const chain = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const address = chain.at(-Math.min(hops, chain.length)) ?? "unknown";
  // One home or phone holds a whole /64 of IPv6 addresses.
  return address.includes(":") && !address.startsWith("::ffff:")
    ? address.split(":").slice(0, 4).join(":")
    : address.replace(/^::ffff:/, "");
}

/** Hashed so no address is stored, in memory or in Redis. */
const visitorKey = (headers: Pick<Headers, "get">) =>
  createHash("sha256").update(visitorAddress(headers)).digest("hex").slice(0, 24);

/** Seconds to wait, or 0 when the visitor may go ahead. */
export async function visitorWait(
  name: keyof typeof VISITOR_RULES,
  headers: Pick<Headers, "get">,
): Promise<number> {
  const wait = await sharedBucket().take(`${name}:${visitorKey(headers)}`, VISITOR_RULES[name]);
  return Math.ceil(wait / 1000);
}

/** The answer when a visitor has asked too often, or null to go ahead. */
export async function refuseIfBusy(
  name: keyof typeof VISITOR_RULES,
  headers: Pick<Headers, "get">,
): Promise<Response | null> {
  const wait = await visitorWait(name, headers);
  return wait > 0
    ? Response.json(
        { error: "Too many requests. Wait a moment and try again." },
        { status: 429, headers: { "Retry-After": String(wait), "Cache-Control": "no-store" } },
      )
    : null;
}
