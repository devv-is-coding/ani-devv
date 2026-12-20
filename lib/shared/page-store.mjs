/**
 * Keeps finished pages in Cloudflare's cache and sends them without starting Next.js.
 *
 * A page from here takes about a millisecond of processing. The free plan allows 10, and
 * Next.js needs far more (page-maker.mjs). That is possible because the server never looks
 * at who is asking: the visitor's own list is filled in by the browser.
 *
 * Only for Cloudflare, see worker.mjs. The cache belongs to one data center, and it does
 * nothing on a workers.dev address, where every page comes from Next.js as before.
 */

import { getBotType } from "next/dist/shared/lib/router/utils/is-bot.js";

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * For `fresh` seconds a page is sent as it is. Until `keep` it is still sent, and a new one
 * is made meanwhile. LiveUpdates brings an open page up to date in any case. `frame` is for
 * addresses whose prefetched frame is the same for every title. `query` pages depend on
 * what is asked; the others aren't kept with a query, which can hold a sign-in token.
 */
const PAGES = [
  { path: /^\/$/, fresh: MINUTE, keep: HOUR },
  { path: /^\/schedule$/, fresh: MINUTE, keep: HOUR },
  { path: /^\/anime\/[1-9]\d{0,9}$/, fresh: 5 * MINUTE, keep: DAY, frame: "/anime" },
  { path: /^\/watch\/[1-9]\d{0,9}\/[1-9]\d{0,4}$/, fresh: 5 * MINUTE, keep: DAY, frame: "/watch" },
  { path: /^\/search$/, fresh: 5 * MINUTE, keep: HOUR, frame: "/search", query: true },
  { path: /^\/genres$/, fresh: HOUR, keep: DAY },
  // As long as the route itself allows: app/api/live/route.ts.
  { path: /^\/api\/live$/, fresh: 30, keep: 30, query: true },
  // The same for everyone until the next deploy.
  {
    path: /^\/(copyright|forgot-password|history|library|login|privacy|profile|register|reset-password|settings|terms)$/,
    fresh: DAY,
    keep: DAY,
  },
];

/** What Next.js makes a different answer for. Anything else in `Vary` isn't kept. */
const VARIES_BY = ["rsc", "next-router-state-tree", "next-router-prefetch", "next-router-segment-prefetch"];
/**
 * All that a kept page is made from. Cookies and the rest are left out, so nothing of one
 * visitor can reach another. The address is for the search limit.
 */
const PASSED_ON = [...VARIES_BY, "next-url", "accept", "user-agent", "x-forwarded-for"];

const KEPT_AT = "x-page-kept-at";
/** Headers that mean something else inside the cache, so they are kept under another name. */
const RENAMED = ["cache-control", "vary"];
const renamed = (name) => `x-page-${name}`;

/** Pages that asked not to be kept, see page-mark.ts. */
const marks = (globalThis[Symbol.for("anidevv.page-marks")] ??= new WeakMap());
export const markOf = (ctx) => marks.get(ctx) ?? null;

/** When this copy of the site last asked for a new page, so a crowd asks only once. */
const asked = new Map();
const ASK_AGAIN_MS = 30_000;

function ruleFor(request, url) {
  if (request.method !== "GET") return null;
  if (request.headers.has("next-action") || request.headers.has("x-prerender-revalidate")) return null;
  if (request.headers.get("cookie")?.includes("__prerender_bypass")) return null;
  const rule = PAGES.find(({ path }) => path.test(url.pathname));
  if (!rule) return null;
  const extra = [...url.searchParams.keys()].some((name) => name !== "_rsc");
  return extra && !rule.query ? null : rule;
}

async function keyFor(request, url, rule, version) {
  const query = new URLSearchParams(url.search);
  // Next.js's checksum of the headers below.
  query.delete("_rsc");
  const header = (name) => request.headers.get(name) ?? "";
  const isFrame = rule.frame && header("next-router-prefetch") === "1" && header("next-router-segment-prefetch");
  const parts = [
    url.host,
    isFrame ? `frame ${rule.frame}` : `page ${url.pathname}?${query}`,
    ...VARIES_BY.map(header),
    // Next.js puts the title and preview in another place for some bots.
    getBotType(header("user-agent")) ?? "",
  ];
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(parts)));
  const hash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `https://pages.invalid/${version}/${hash}`;
}

function canBeKept(response) {
  const varies = (response.headers.get("vary") ?? "").toLowerCase().split(",").map((name) => name.trim()).filter(Boolean);
  return response.status === 200 && !response.headers.has("set-cookie") && varies.every((name) => VARIES_BY.includes(name));
}

/** Both the page and its headers, as `cache` holds them. */
async function keep(cache, key, response, rule, markAfter) {
  const body = await response.arrayBuffer();
  // Asked only now: a page can fail after its first part was sent.
  const mark = await markAfter();
  if (mark === "missing") return void (await cache.delete(key));
  if (mark) return;
  if (response.headers.get("content-type")?.startsWith("text/html")) {
    const end = new TextDecoder().decode(body.slice(-16));
    if (!end.trimEnd().endsWith("</html>")) return;
  }
  const headers = new Headers(response.headers);
  for (const name of RENAMED) {
    const value = headers.get(name);
    headers.delete(name);
    if (value !== null) headers.set(renamed(name), value);
  }
  headers.set("cache-control", `public, max-age=${rule.keep}`);
  headers.set(KEPT_AT, String(Date.now()));
  await cache.put(key, new Response(body, { headers }));
}

function send(response, store) {
  const headers = new Headers(response.headers);
  if (store !== "miss") {
    // The cache adds some of its own, which would tell the browser to keep the page.
    for (const name of [...RENAMED, "age", "expires", "cf-cache-status", KEPT_AT]) headers.delete(name);
    for (const name of RENAMED) {
      const value = headers.get(renamed(name));
      headers.delete(renamed(name));
      if (value !== null) headers.set(name, value);
    }
  }
  headers.set("x-page-store", store);
  return new Response(response.body, { status: response.status, headers });
}

/** After the visitor has the older page. */
function refresh(request, key, cache, rule, ctx, make) {
  const now = Date.now();
  if (now - (asked.get(key) ?? 0) < ASK_AGAIN_MS) return;
  if (asked.size > 1000) asked.clear();
  asked.set(key, now);
  const again = async () => {
    const { response, mark } = await make(withoutVisitor(request));
    if (canBeKept(response)) await keep(cache, key, response, rule, mark);
  };
  ctx.waitUntil(again().catch(report));
}

function withoutVisitor(request) {
  const headers = new Headers();
  for (const name of PASSED_ON) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  // Says which part of the world is asking, for page-maker.mjs.
  return new Request(request.url, { headers, cf: request.cf });
}

const report = (error) => console.error(JSON.stringify({ level: "error", event: "page-store", message: String(error) }));

/**
 * Answers `request` from the store, or with `make`, which asks Next.js.
 *
 * @param {Request} request
 * @param {Record<string, any>} env
 * @param {{ waitUntil(work: Promise<unknown>): void }} ctx
 * @param {(request: Request) => Promise<{ response: Response, mark: () => Promise<string | null> }>} make
 * @returns {Promise<Response>}
 */
export async function servePage(request, env, ctx, make) {
  const url = new URL(request.url);
  const rule = ruleFor(request, url);
  // A page names the files of its own build, so each deploy starts with an empty store.
  const version = env.CF_VERSION_METADATA?.id;
  if (!rule || !version) return (await make(request)).response;

  let cache, key;
  try {
    key = await keyFor(request, url, rule, version);
    cache = await caches.open("pages");
    const kept = await cache.match(key);
    const age = kept ? (Date.now() - Number(kept.headers.get(KEPT_AT))) / 1000 : Infinity;
    if (kept && age < rule.keep) {
      if (age < rule.fresh) return send(kept, "hit");
      refresh(request, key, cache, rule, ctx, make);
      return send(kept, "stale");
    }
  } catch (error) {
    report(error);
    return (await make(request)).response;
  }

  // Not the visitor's own request: leaving early would cut the page that is kept.
  const { response, mark } = await make(withoutVisitor(request));
  if (!canBeKept(response) || !response.body) return response;
  const [visitor, store] = response.body.tee();
  ctx.waitUntil(keep(cache, key, new Response(store, response), rule, mark).catch(report));
  return send(new Response(visitor, response), "miss");
}
