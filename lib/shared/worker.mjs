/** Where the site starts on Cloudflare Workers, set as "main" in wrangler.jsonc. */

// First: it has to be in place before any of Next.js loads.
import "./worker-ticks.mjs";

// Made by `npm run cf:build`. It also exports the queue that wrangler.jsonc binds.
export * from "../../.open-next/worker.js";
export { default } from "../../.open-next/worker.js";
