/** Where the site starts on Cloudflare Workers, set as "main" in wrangler.jsonc. */

// First: it has to be in place before any of Next.js loads.
import "./worker-ticks.mjs";

// Made by `npm run cf:build`. It also exports the queue that wrangler.jsonc binds.
import site from "../../.open-next/worker.js";
import { servePage } from "./page-store.mjs";
export * from "../../.open-next/worker.js";

const worker = {
  fetch: (request, env, ctx) => servePage(request, env, ctx, (asked) => site.fetch(asked, env, ctx)),
};
export default worker;
