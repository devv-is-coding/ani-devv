# Research: Anivexa API

Read from the source of `walterwhite-69/Anivexa-API` and the `Anikage-Group/Anime-API` copy at commit
`49c8fa3` (version 2.3). The code was read, not run, and none of its providers were contacted.

**Result: not connected.** It doesn't hold or license any video. It collects episodes from 14 other sites,
and those are sites that stream anime without permission from the rights holders. See *Why it isn't
connected* for what that rules out here.

## Architecture

```
server.js → index.js (routes) → core/mapper.js            AniList id → ids on other databases
                              → core/episode-strategy.js  asks each provider for its episodes
                              → providers/*               one file per site
                              → extractors/*              reads video hosts
                              → core/smartcache.js        memory → disk → Upstash Redis
```

It's a plain Node server without a build step. The AniList id identifies a title everywhere.

## Endpoints that carry information about anime

| Endpoint | Returns |
|---|---|
| `GET /map/:anilistId` | The title's ids on other databases |
| `GET /episodes/…` | Episodes per provider. `?map=false` leaves out the ids on the filtered form |

`/map` responds with `{ mappings: { id, title, type, format, episodes, synonyms, franchise[], … } }` and ids for
MyAnimeList, AniDB, Anime-Planet, Kitsu, aniSearch, Simkl, IMDb, TMDB, TheTVDB, LiveChart and Anime News
Network. Several of them are always null.

`/episodes` responds with:

```
{
  page: 1,
  type: "all" | "filtered",
  mappings: { … },
  <provider>: { meta, episodes: { sub: [], dub: [] } }   when it worked
  <provider>: { error, stack }                           when it didn't
  _unknownProviders: []
}
```

An episode has `id`, `number`, `title`, `duration` (seconds), `filler`, `uncensored`, `description`, `image`,
`airDate` and `audio`.

## How it behaves

- **Matching a title:** by word similarity between names, with extra checks for season and part numbers. It
  subtracts the length of prequels when a site numbers episodes continuously. Wrong matches are possible.
- **Errors:** 400 for bad input, 404 for nothing found, 500 for a failure. An unknown path returns 200 with a
  description of the API, so a 200 alone doesn't prove success.
- **Caching:** ids for 30 days, or 12 hours when incomplete. Episodes for 7 days when finished, 2 hours while
  airing, 6 hours on hiatus and 30 minutes before release. **Off by default** (`CACHE_ENABLED`).
- **Settings:** `PORT` (4000), `BASE_PATH`, `CORS_ENABLED`, `CORS_ORIGIN`, `PROXY_URL`, `UPSTASH_*`,
  `DEFAULT_REDIS_TTL`. Its README advises against hosting it on Vercel.
- **Weak spots:** error responses include stack traces. A failure on a finished show can stay cached for up to 30
  days. It depends on the HTML of 14 sites, so any redesign breaks it.

## Why it isn't connected

- **Policy:** this project streams only what it has the rights to. Every Anivexa video comes from a site that
  doesn't have them, so connecting it would make this site distribute them too.
- **Left out of this document for that reason:** the formats of the watch and stream endpoints, the
  extractors, and how the code gets around the sites' protections.
- **Technical:** even apart from rights, streams found this way expire, need special request headers, and break
  without notice.

## What this project took from it

The useful ideas don't need its video sources, and are already here:

| Idea | Here |
|---|---|
| One shared id for a title | AniList id, with the MyAnimeList id beside it |
| Providers behind one interface, where one failure doesn't stop the rest | `lib/streaming/index.ts` |
| Merging several episode lists | `lib/streaming/episodes.ts` |
| Cache times that follow how fast data changes | `lib/anime/cache.ts` |

If a licensed provider ever needs ids from other databases, two open services answer the same question as
`/map`: `https://arm.haglund.dev/api/v2/ids?source=anilist&id=<id>` and
`https://api.ani.zip/mappings?anilist_id=<id>`. Both answered when tried. Nothing here uses them yet.
