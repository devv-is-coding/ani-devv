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
- **Throw `SourceError`** with the right `kind`. Use `isNotFound` to turn a missing title into a 404.

## AniList limits and quirks

- The observed limit is 30 requests a minute, so the client budgets 25. Every request goes through `anilistQuery`, which handles the budget, retries and duplicate requests. Never call `fetch` on the endpoint directly.
- Leave out empty filters. Sending `season: null` matches nothing instead of being ignored.
- A page holds at most 50 items.
- `pageInfo.total` is capped at 5000, so never show it as a result count.
- "Not found" can arrive as a 200 with an `errors` array.
- Most fields can be null. Handle that in `map.ts`, not in components.
