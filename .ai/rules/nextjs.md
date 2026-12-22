# Next.js 16

Read the matching guide in `node_modules/next/dist/docs/` before writing Next.js code. It is the reference for the installed version; memory and older examples are not.

## Rendering and caching

- `cacheComponents` is on. Keep the page frame static and wrap anything that reads request data or slow data in `<Suspense>`, with a skeleton that matches the loaded layout.
- `params` and `searchParams` are promises. Type pages with the global `PageProps<"/route">` helper.
- Don't call `useSearchParams` in anything the root layout renders: it would put every page's static shell behind a fallback.
- `use cache` functions can't read `cookies()`, `headers()` or `searchParams`. Read them outside and pass the values in.
- Keep the `instant` export (`unstable_instant` before 16.5) on routes that have it. If a change breaks its validation, fix the Suspense boundaries; don't remove the export.
- With `cacheComponents` a page that was left stays in the document, hidden. Anything that plays or runs in it must be stopped with `useOnLeave` (`lib/hooks/use-on-leave.ts`).
- Don't read the clock while rendering. Pass `now` in (`requestTime()` on the server, `useNow` in the browser), and leave it out in long-cached sections so a countdown never shows a stale time.

- `use cache` data goes through `lib/shared/cache-handler.mjs`, except on Cloudflare, where OpenNext keeps it in R2 (`open-next.config.ts`). It is plain JavaScript because Next.js loads it outside the bundle.
- On Cloudflare the site starts in `lib/shared/worker.mjs`, not in `.open-next/worker.js`. It loads `worker-ticks.mjs` first, without which a prerendered page is never refreshed after the deploy. After upgrading Next.js or OpenNext, check that `/` is still refreshed there.
- `npm run cf:build` ends with `scripts/patch-worker.mjs`, which stops Next.js from letting one request wait for another. Without it a request that is cut off breaks every title after it. It stops the build when Next.js has changed that code.
- On Cloudflare `page-store.mjs` sends finished pages to every visitor without starting Next.js. So a page it lists must never depend on cookies or on who is asking. Call `leavePageOut` (`page-mark.ts`) when a page is shown without something that failed, was refused or doesn't exist.
- On Cloudflare Next.js runs in a Durable Object (`page-maker.mjs`), because a Worker on the free plan may only process for 10 ms. Don't add work to `worker.mjs` that runs for every request.
- Wrap a section that needs anime data at build time in `orWhenVisited` (`lib/anime/build.ts`), so an outage can't fail the build.
- A route handler that reads no request data is prerendered. Call `await connection()` when its answer must be fresh, as `/api/health` does.
- `partialPrefetching` is off on purpose: turning it on changes what every link loads. Read its guide first.

## Changed from older versions

- `middleware.ts` is now `proxy.ts`.
- `next/image`: `priority` is deprecated; use `preload` in new code. A new remote image host needs an entry in `next.config.ts`.
- `next lint` is gone; `npm run lint` runs ESLint directly.

## Input

- Treat `params` and `searchParams` as untrusted. Narrow them to the domain types, as `parseQuery` and `parseId` do. An invalid id gives a 404, and an invalid filter is ignored.
