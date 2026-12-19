import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import doQueue from "@opennextjs/cloudflare/overrides/queue/do-queue";

/**
 * Only used on Cloudflare. Pages and `use cache` data are kept in R2, in place of
 * lib/shared/cache-handler.mjs, and the queue refreshes what is out of date.
 */
export default defineCloudflareConfig({ incrementalCache: r2IncrementalCache, queue: doQueue });
