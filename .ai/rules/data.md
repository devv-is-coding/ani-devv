# Data layer

Pages and components get anime data only from `@/lib/anime`. They never call AniList or import from `lib/anime/sources/`.

```
page → lib/anime/index.ts (caching) → AnimeSource (source.ts) → sources/anilist/
```

## Rules

- **Domain types stay provider-neutral.** AniList's response shapes live in `sources/anilist/schema.ts` and are converted in `map.ts`. The UI only sees `lib/anime/types.ts`.
- **Every export in `index.ts` that fetches is a `use cache` function** with a `cacheLife` from `profiles` and a `cacheTag` from `tags`, both in `cache.ts`. Don't write tag strings by hand.
- **Keep `AnimeSource` small.** Try to express a new need through `search` before adding a method.
- **Request only fields the UI shows.** `SUMMARY_FIELDS` is for lists; extra fields go in `DETAIL_QUERY`.
- **Throw `SourceError`** with the right `kind`. Errors lose their type when they cross `use cache`, so return `null` for a missing title. Pages load titles through `loadAnime` in `load.ts`, which turns that into a 404.

## Streaming

- `lib/streaming/` separates episodes, streams and subtitles behind interfaces. Pages use only `@/lib/streaming`. Providers are connected in `registry.ts`.
- A failing or slow provider is reported and skipped. It must never take the page down.
- An embed only shows when its host is in `hosts.ts`, which also feeds the Content-Security-Policy. That list is empty in production.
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

## AniList limits and quirks

- The observed limit is 30 requests a minute, so the client sends at most 10 at once and 20 more over the minute (`rate-limit.ts`). Every request goes through `anilistQuery`, which handles the budget, the queue, retries, cancelling and duplicate requests. Never call `fetch` on the endpoint directly.
- Leave out empty filters. Sending `season: null` matches nothing instead of being ignored.
- On Cloudflare Workers a promise can only settle in the request that made it. Anything that shares a queue, a timer or a pending answer between requests must check `REQUESTS_ARE_ISOLATED` (`lib/shared/runtime.ts`).
- An API route that a visitor can trigger calls `refuseIfBusy` first (`lib/shared/limits.ts`) and passes `request.signal` on.
- When AniList says to wait longer than a few seconds, the request fails and the page offers a retry. Don't make a visitor wait out the limit.
- Keep the build under about 15 AniList requests. Anything heavier waits for a visitor with `connection()`, as the schedule does.
- A page holds at most 50 items.
- `pageInfo.total` is capped at 5000, so never show it as a result count.
- "Not found" can arrive as a 200 with an `errors` array.
- Most fields can be null. Handle that in `map.ts`, not in components.
