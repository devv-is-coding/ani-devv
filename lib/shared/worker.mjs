/** Where the site starts on Cloudflare Workers, set as "main" in wrangler.jsonc. */

// First: it has to be in place before any of Next.js loads.
import "./worker-ticks.mjs";

// Made by `npm run cf:build`. It also exports the queue that wrangler.jsonc binds.
import site from "../../.open-next/worker.js";
import { makePage, pageMaker } from "./page-maker.mjs";
import { servePage } from "./page-store.mjs";
export * from "../../.open-next/worker.js";

/** Bound as PAGE_MAKER in wrangler.jsonc. */
export const PageMaker = pageMaker(site);

const worker = {
  fetch(request, env, ctx) {
    // Pictures are only passed on, which is little work.
    if (new URL(request.url).pathname.startsWith("/_next/")) return site.fetch(request, env, ctx);
    return servePage(request, env, ctx, (asked) => makePage(asked, env, ctx, site));
  },
};
export default worker;
