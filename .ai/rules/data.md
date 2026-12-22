# Data layer

Pages and components get anime data only from `@/lib/anime`. They never call a provider or import from `lib/anime/sources/`.

```
sync job → lib/catalog/ → Supabase (catalog_* tables)
page → lib/anime/index.ts (caching) → AnimeSource (source.ts) → sources/catalog.ts → Supabase
                                                              → sources/live.ts → Kitsu, while the catalog can't be read
```

## Rules

- **Domain types stay provider-neutral.** Each provider's response shapes stay in its file in `sources/`, which turns them into an `AnimeRecord` (`record.ts`). The UI only sees `lib/anime/types.ts`.
- **Every export in `index.ts` that fetches is a `use cache` function** with a `cacheLife` from `profiles` and a `cacheTag` from `tags`, both in `cache.ts`. Don't write tag strings by hand.
- **Keep `AnimeSource` small.** Try to express a new need through `search` before adding a method.
- **Request only fields the UI shows.** `card` in `catalog_anime` is for lists; everything else goes in `detail`.
- **Throw `SourceError`** with the right `kind`. Errors lose their type when they cross `use cache`, so return `null` for a missing title. Pages load titles through `loadAnime` in `load.ts`, which turns that into a 404.

## Streaming

- `lib/streaming/` separates episodes, streams and subtitles behind interfaces. Pages use only `@/lib/streaming`. Providers are connected in `registry.ts`.
- A failing or slow provider is reported and skipped. It must never take the page down.
- The browser only shows an embed when its host is in `hosts.ts`, which feeds the Content-Security-Policy. `getWatchOptions` doesn't check it, so add the host there when connecting a provider.
- The player gets its sources through `forPlayer` (`lib/streaming/for-player.ts`), which numbers them and takes the providers' names out. A provider's `notice` is shown as it is, so write it for visitors and without a name.
- `airedCount(anime, now)` and `episodeState` decide what is out. Null or "unknown" means nobody knows: never show it as "not out yet".

## Personal library

- `lib/library/logic.ts` holds every rule as a pure function, with tests. `store.ts` holds the state and saves it: browser storage for guests, Supabase for members.
- Change the library only through `updateLibrary`. It saves the difference, so untouched records must keep their identity.
- Members save through `save_library` in the database. Each record has a version, and a save based on an older one is refused and combined by the rules in `sync.ts`. Don't write the library tables directly.
- Unsaved changes stay in browser storage until the account has them. Never drop them on a failed save.
- My List opens only for members (`MemberGate`). Guests can still save titles: those stay in the browser and are offered to the account after signing in.
- A guest's list is never added to an account without asking.
- Newer titles, covers and episode counts come from `/api/refresh` and are laid over the saved records (`details.ts`). Saving them to the database isn't needed.
- `lib/supabase/types.ts` mirrors `supabase/migrations/`. Change them together, and add a new migration file once one has been run.
- Every table has row level security. The site uses only the publishable key, never the secret key or the database password.

## The catalog and its sync

- **AniList is never asked for anything.** It blocked this site on purpose, so don't connect it again or work around the block. Its numbers remain as the site's own title ids (`ids.ts`). Titles without one get a number in another range, and an id never changes once it is given out.
- Only the sync job writes to the catalog, with the secret key. The site reads it through the `catalog_*` functions with the publishable key. A new function must be closed to `anon` and `authenticated` unless visitors need it; `tests/db/catalog.test.mjs` lists the open ones.
- A title is the same title only when two providers name the same id. Never match on similar names alone: what can't be matched is left out and noted in the sync status.
- `PRIORITY` in `record.ts` says which provider wins for each field, and `provenance` in the database records who supplied it. Don't decide this anywhere else.
- Nothing is made up. A missing value stays null, a show without a known airing time isn't in the schedule, and rankings worked out here are called that.
- A task in `tasks.ts` must be able to stop when time runs out and go on in the next run. Each has an interval, `SYNC_<NAME>_MINUTES`.
- A deleted page (`isDeletedPage` in `kitsu.ts`) takes its title out, unless another provider knows the title under a real name. A missing cover, a failed request or an incomplete answer never counts as deleted. `catalog_hidden` remembers it, and only `saveRecords` and `catalog_gone` decide this.
- Covers may only come from the hosts in `lib/anime/artwork.ts`, which `next.config.ts` uses too. Pass every address through `artwork()`: Kitsu gives new pictures an address that stops working after 15 minutes. A missing cover is looked for by id (`artwork` task), and a server that is down never takes one away.
- Show a cover with `<Cover>` and other artwork with `<Artwork>` (`components/anime/`). Pass every address the title has, with `coversOf` or `refCovers`: `useArtwork` goes through them until one loads. Don't write another fallback in a page.
- `card.covers` in the catalog keeps the cover of every provider, in the order of `PRIORITY`. When the sync refuses the one shown, the next takes its place.
- On Vercel pictures aren't resized (`next.config.ts`): its monthly allowance ran out, and then every picture failed at once.
- `versions.ts` says which tasks each section depends on. The cache key and the live updates both use it, so add a new section there.
- The choice between the catalog and live answers (`ask` in `index.ts`) stays outside `use cache`. Otherwise an outage would be cached.

## Provider limits and quirks

- Every request to a provider goes through a client from `http.ts`, which handles its limit, queue, retries, waiting times and cancelling. Never call `fetch` on a provider directly.
- **Kitsu:** 20 titles a page at most. An unknown category is ignored and returns everything. `updatedAt` can't be used to ask for changes. A date such as 31 December can be a placeholder.
- **TVmaze:** keeps its answers for an hour, so asking more often gives nothing new. Its data is CC BY-SA 4.0.
- **anime-offline-database:** new once a week, under the ODbL. Keep the notice on the Copyright page.
- **Jikan and AniDB** are off until their settings are filled in. Their code is tested with made-up answers only.
- When a provider says to wait longer than a few seconds, the request fails and the page offers a retry. Don't make a visitor wait out the limit.
- On Cloudflare Workers a promise can only settle in the request that made it. Anything that shares a queue, a timer or a pending answer between requests must check `REQUESTS_ARE_ISOLATED` (`lib/shared/runtime.ts`).
- An API route that a visitor can trigger calls `refuseIfBusy` first (`lib/shared/limits.ts`) and passes `request.signal` on.
- A page holds at most 50 items, and no result count is shown.
- Most fields can be null. Handle that in the provider's file or `catalog.ts`, not in components.
