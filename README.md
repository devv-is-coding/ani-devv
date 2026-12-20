# anidevv

Find anime, see when the next episode airs, watch from official sources, and keep your place.

- **Discover:** home page, search with suggestions, filters, genres, and a schedule in your time zone
- **Watch:** a player for streams you have the rights to, and links to licensed services for
  everything else
- **Keep track:** statuses, favorites, collections, history and continue watching. My List needs an
  account. What you saved before signing in can be added to it

Built with Next.js 16, React 19, TypeScript, Tailwind CSS v4 and Supabase. Anime data comes from several
free sources, see [Where the data comes from](#where-the-data-comes-from).

## Run it

Needs Node 22.18 or newer.

```bash
npm install
git config core.hooksPath .githooks
npm run dev
```

Open <http://localhost:3000>. Without any settings, lists come straight from Kitsu and are limited to what it
offers. Accounts and My List need Supabase, and so does the full catalog.

## Turn on accounts

1. Create a project at [supabase.com](https://supabase.com).
2. Open its SQL editor and run every file in `supabase/migrations/` once, in order of their names:
   `20261219000000_init.sql`, `20261220000000_sync.sql`, `20261221000000_catalog.sql`, then
   `20261222000000_catalog_speed.sql`. On a site that is already live, run the
   second one right before you put this version online: the old version can't read collections after it.
3. Under **Authentication → URL Configuration**, set the site URL, and add
   `http://localhost:3000/**` and `https://<your-domain>/**` to the redirect URLs.
4. Under **Authentication → Email Templates**, paste the files from `supabase/templates/`:

   | Template in Supabase | File |
   |---|---|
   | Confirm signup | `confirm-signup.html` |
   | Reset password | `reset-password.html` |
   | Change email address | `change-email.html` |

   With Supabase's own templates a link only works in the browser that asked for it, and a mail program
   that opens links to check them uses it up. These lead to a page with a button instead.
5. Supabase's built-in email sender is for testing and allows a few messages an hour. Set up your own under
   **Authentication → SMTP Settings** before real people register.
6. Copy `.env.example` to `.env` if you don't have one yet, fill in these two values and restart:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key>
```

Both are meant to be public. The site never needs the secret key or the database password, so don't add them.
Only the sync job below uses the secret key, and it doesn't run on the site's server.

To check it: register, open the emailed link on another device, reset the password, and change the same title
on two devices. `npm run test:db` runs the migrations and the access rules in a real Postgres, without Supabase.

## Fill the catalog

A job on GitHub collects the anime data every 10 minutes (`.github/workflows/catalog-sync.yml`). It is free for a
public repository. The site only reads the result.

1. Run `20261221000000_catalog.sql` in Supabase, as above.
2. On GitHub, under **Settings → Secrets and variables → Actions**, add two repository **secrets**:
   - `SUPABASE_URL`: the project's address, the same as `NEXT_PUBLIC_SUPABASE_URL`
   - `SUPABASE_SECRET_KEY`: the secret key from Supabase's API settings. It can read and change everything in
     the database, so it belongs here and nowhere else
3. Once the workflow is on `main`, open **Actions → Catalog sync → Run workflow**, set the minutes to 40 and start
   it. Later runs start by themselves.

GitHub can start a run some minutes late, and pauses the schedule after 60 days without activity in the
repository. `/api/sync` shows when the last run was.

To run it from your own computer instead, put both values in the terminal, not in a file, and run `npm run sync`.
Name tasks to run only those: `npm run sync -- airing trending`.

| Task | Brings | From | Usually every |
|---|---|---|---|
| `offline` | all titles and their ids | anime-offline-database | week; looks every 6 hours |
| `links` | which TVmaze show is which title | Fribb/anime-lists | day |
| `airing` | episode times for the coming days | TVmaze | hour |
| `status` | what started, ended or was delayed | worked out here | 10 minutes |
| `trending` | the trending ranking | worked out here, from followers on Kitsu | 30 minutes |
| `season`, `upcoming`, `popular` | these lists | Kitsu | 6, 12 and 3 hours |
| `discovery` | newly added titles | Kitsu | 6 hours |
| `saved` | titles on people's lists | ARM, Kitsu | day |
| `details` | descriptions, links, related titles | Kitsu | 12 hours while airing, else as time allows |
| `similar` | suggestions | worked out here | week |
| `artwork` | covers for titles that Kitsu has none for, by id | anime-offline-database, TVmaze, Jikan and AniDB where set up | day; each title once a week |
| `episodes` | episode names | Kitsu | as time allows |
| `colors` | looks at each new cover once: its color, and whether there is a picture at all | worked out here | as time allows |
| `jikan` | more details, people's own suggestions | Jikan, only with `JIKAN_BASE_URL` | 12 hours |

Change an interval with a repository **variable** named `SYNC_<TASK>_MINUTES`, such as `SYNC_TRENDING_MINUTES`.
Asking more often than this rarely gives newer data: TVmaze, for one, keeps its answers for an hour.

**Deleted titles.** Kitsu's moderators rename a page that was a mistake to "Delete" or "deleted". The sync takes
such a title out and remembers its id, so it isn't found again. It stays if another provider knows it under a real
name, and comes back by itself when a provider has a real answer. People's lists and history are never touched.

**Covers.** A cover that is gone, or that only says "Image Missing!", is taken off, and the next provider's is used.
When none has one, the page says "No artwork".

Two more providers are built in and off. Their code has only been tested with made-up answers:

- **Jikan** (MyAnimeList): set the variable `JIKAN_BASE_URL` to your own copy of
  [Jikan](https://github.com/jikan-me/jikan-rest), or to the public one after reading its rules.
- **AniDB**: register a client with AniDB, then set `ANIDB_CLIENT` and `ANIDB_CLIENT_VERSION`.

## Where the data comes from

| Source | Used for | Licence or terms |
|---|---|---|
| [anime-offline-database](https://github.com/cedya77/anime-offline-database), a continuation of [manami-project's](https://github.com/manami-project/anime-offline-database) | titles, ids, studios, scores | ODbL 1.0, contents DbCL 1.0 |
| [Kitsu](https://kitsu.app) | descriptions, covers, banners, genres, followers, watch links | its terms; no open licence |
| [TVmaze](https://www.tvmaze.com/api) | airing times, episode names | CC BY-SA 4.0 |
| [Fribb/anime-lists](https://github.com/Fribb/anime-lists) | ids only | no licence given |
| [ARM](https://github.com/BeeeQueue/arm-server) | ids only | see its repository |

The first one asks that its source is named and that a database made from it stays under the same licence if it
is shared. The Copyright page names the sources. This is a summary, not legal advice. Covers belong to their owners.

AniList isn't asked for anything. Its numbers are still used as ids, so old addresses and saved lists keep working.

## Settings

All of them are in `.env.example`, ready to copy to `.env`.

| Variable | What it does |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Accounts and your own streams |
| `NEXT_PUBLIC_SITE_URL` | The site's address, such as `https://example.com`, for the sitemap and links. Set it before you build. On Vercel it is found by itself |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Redis over HTTPS (Upstash, or Vercel's). Needed with more than one server. `UPSTASH_REDIS_REST_URL` and `_TOKEN` work too |
| `CACHE_DIR` | Folder for saved anime data without Redis. Default `.next/cache/anidevv`. `off` keeps it in memory |
| `TRUSTED_PROXY_HOPS` | Proxies in front of the server, default 1. A wrong number counts all visitors as one, or lets them dodge the limits |
| `NEXT_PUBLIC_LIVE_SECONDS` | How often an open page asks whether something is new, default 120. `0` turns it off |
| `KITSU_BASE_URL`, `JIKAN_BASE_URL` | Another address for Kitsu, or your own copy of Jikan, for while the catalog can't be read |
| `ERROR_WEBHOOK_URL` | Gets a message when something fails, at most one a minute for each kind. Slack and Discord addresses work |
| `METRICS_TOKEN` | Opens `/api/sync` and adds counters to `/api/health` for whoever sends `Authorization: Bearer <token>` |
| `STREAM_SAMPLES=on` | Adds sample films for testing the player. Ignored in production |
| `NEXT_PUBLIC_ADS_ENABLED=true` | Shows the ad slots. No ad network is connected |

The secret ones are `KV_REST_API_TOKEN`, `ERROR_WEBHOOK_URL` and `METRICS_TOKEN`. Never start their names with
`NEXT_PUBLIC_`, and keep them out of Git.

## Put it on Cloudflare

The site runs on Cloudflare Workers through [OpenNext](https://opennext.js.org/cloudflare).
`wrangler.jsonc` and `open-next.config.ts` hold the setup, and the Worker starts in `lib/shared/worker.mjs`, which
fixes page refreshes before it loads what OpenNext built. OpenNext says that Next.js's Cache Components,
which this site uses, aren't fully supported there yet, so look at the logs after each deploy.

**Free plan:** the code fits (about 1.6 MB of 3 MB compressed), but a Worker may only process for 10 ms for each
request, and Next.js needs 30 to 330 ms for a page. So the work is split:

- `lib/shared/page-store.mjs` keeps finished pages in Cloudflare's cache and sends them without starting Next.js. The
  answer header `x-page-store` says `hit`, `stale` (sent while a new one is made) or `miss` (made by Next.js).
- `lib/shared/page-maker.mjs` makes the rest in a Durable Object (`PAGE_MAKER`), which has a larger limit of its own.
  Durable Objects have a daily allowance on the free plan, enough for about one that is busy all day, so there is
  only one. When it is used up, the Worker makes the pages itself again, the log shows `page-maker`, and some of them
  go over the limit. An address that is opened often then belongs in the list in `page-store.mjs`, or needs a longer
  `fresh` or `keep` there.
- The cache only works on your own domain. Cloudflare has none on a `workers.dev` address.
- Cloudflare can't roll back to a version from before a Durable Object was added. Undo such a change with a new deploy.

1. In the Cloudflare dashboard, turn on **R2** and create a bucket named `ani-devv-cache-eu`, with **Western Europe** as
   its location. The place can't be changed later. Pages are made there too, close to the database in Ireland. If yours
   is elsewhere, change the place in `lib/shared/page-maker.mjs` as well.
2. Under **Workers & Pages**, create a Worker from this GitHub repository. Name it `ani-devv`, the same as in
   `wrangler.jsonc`.
3. Set the build command to `npm run cf:build` and the deploy command to `npm run cf:deploy`.
   Not plain `wrangler deploy`: the pages have to be put in the cache too, or every page answers with error 500.
   Not plain `opennextjs-cloudflare build` either: `cf:build` also fixes the Worker, so that a request that is cut
   off can't break the next ones.
4. Add the **build** variables `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and
   `NEXT_PUBLIC_SITE_URL`. They become part of the pages, so a change needs a new build.
5. Add the Redis values `KV_REST_API_URL` and `KV_REST_API_TOKEN` as **runtime** variables, the token as a
   secret. Cloudflare runs many copies of the site, and only Redis lets them share what they saved and count requests together.
6. Fill the catalog, as above. It runs on GitHub, so Cloudflare needs no setting for it.
7. After the first deploy, set the site's address in Supabase, as in step 3 of "Turn on accounts".

To deploy from your own computer instead, use Node 22.19 or newer, put the build values in `.env.production`,
run `npx wrangler login`, and then `npm run cf:build` and `npm run cf:deploy`.

## Play your own videos

The player shows what is in the `stream_sources` table. Add only videos you have the right to show. Run this in
Supabase's SQL editor, with your own values:

```sql
insert into public.stream_sources (anime_id, anime_title, episode, label, kind, audio, url, license_basis)
values (
  12345,                                 -- the number in the address: /watch/12345/1
  'Title', 1, 'Our video',
  'hls',                                 -- 'hls' for .m3u8, 'mp4' for a video file
  'sub',                                 -- 'sub', 'dub' or null
  'https://media.example.com/1.m3u8',    -- its host must allow requests from your site (CORS)
  'Where the permission is written down' -- never shown to visitors
);
```

It shows on the site within a few minutes, without a new deploy. Set `enabled` to `false` to take it down.

## Keep it running

- **Health:** point an uptime monitor at `/api/health`. It says `degraded` when the anime data, the streams or the
  database last failed. It asks no provider anything.
- **Errors** are lines of JSON in the server log. Emails, tokens and search words are taken out.
- **The sync:** `/api/sync` shows, for each task, the last try and success, how much it changed, failed and
  refused requests, and the next run. It also counts titles without a cover and deleted ones. Send
  `Authorization: Bearer <METRICS_TOKEN>`.
- **When Supabase is down,** pages that were opened before keep working from saved answers, and the rest
  comes from Kitsu. A title that Kitsu can't match shows an error with a retry button.
- **`transformAlgorithm is not a function`** in the log comes from Node, not from this code: its
  `TransformStream` fails this way when a visitor leaves while a page is still being sent. Plain Node 22.18
  does it too, without any of our code. It affects nobody else.

## Check it

```bash
npm run lint
npm test             # unit and integration tests
npm run test:db      # migrations, access rules and the catalog, in a real Postgres
npx next typegen && npx tsc --noEmit
npm run build        # fills pages with live anime data, and finishes without it
```

## More

- Project rules: `.ai/rules/`
