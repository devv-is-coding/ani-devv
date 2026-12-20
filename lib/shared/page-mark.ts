/**
 * Keeps the page being made out of the page store (page-store.mjs). The store can't see
 * this by itself, because a page that fails halfway has already been sent as a success.
 *
 * - `failed`: something didn't load. An older page stays in the store.
 * - `missing`: there is no such title. An older page is taken out too.
 *
 * Does nothing outside Cloudflare, where there is no such store.
 */
export function leavePageOut(reason: "failed" | "missing"): void {
  const shared = globalThis as unknown as Record<symbol, unknown>;
  // Set by OpenNext for each request.
  const context = shared[Symbol.for("__cloudflare-context__")] as { ctx?: object } | undefined;
  const marks = shared[Symbol.for("anidevv.page-marks")] as WeakMap<object, string> | undefined;
  if (context?.ctx) marks?.set(context.ctx, reason);
}
