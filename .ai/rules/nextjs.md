# Next.js 16

Read the matching guide in `node_modules/next/dist/docs/` before writing Next.js code. It is the reference for the installed version; memory and older examples are not.

## Rendering and caching

- `cacheComponents` is on. Keep the page frame static and wrap anything that reads request data or slow data in `<Suspense>`, with a skeleton that matches the loaded layout.
- `params` and `searchParams` are promises. Type pages with the global `PageProps<"/route">` helper.
- Don't call `useSearchParams` in anything the root layout renders: it would put every page's static shell behind a fallback.
- `use cache` functions can't read `cookies()`, `headers()` or `searchParams`. Read them outside and pass the values in.
- Keep the `unstable_instant` export on routes that have it. If a change breaks its validation, fix the Suspense boundaries; don't remove the export.
- Don't read the clock while rendering. Pass `now` in, and leave it out in long-cached sections so a countdown never shows a stale time.

## Changed from older versions

- `middleware.ts` is now `proxy.ts`.
- `next/image`: `priority` is deprecated; use `preload` in new code. A new remote image host needs an entry in `next.config.ts`.
- `next lint` is gone; `npm run lint` runs ESLint directly.

## Input

- Treat `params` and `searchParams` as untrusted. Narrow them to the domain types, as `parseQuery` and `parseId` do. An invalid id gives a 404, and an invalid filter is ignored.
