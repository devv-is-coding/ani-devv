# anidevv

Find anime, see when the next episode airs, watch from official sources, and keep your place.

- **Discover:** home page, search with suggestions, filters, genres, and a schedule in your time zone
- **Watch:** a player for streams you have the rights to, and links to licensed services for
  everything else
- **Keep track:** statuses, favorites, collections, history and continue watching. My List needs an
  account. What you saved before signing in can be added to it

Built with Next.js 16, React 19, TypeScript, Tailwind CSS v4 and Supabase. Anime data comes from
[AniList](https://anilist.co).

## Run it

Needs Node 22.18 or newer.

```bash
npm install
git config core.hooksPath .githooks
npm run dev
```

Open <http://localhost:3000>. Everything except accounts and My List works without any settings.

## Turn on accounts

1. Create a project at [supabase.com](https://supabase.com).
2. Open its SQL editor and run every file in `supabase/migrations/` once, in order of their names:
   `20261219000000_init.sql`, then `20261220000000_sync.sql`. On a site that is already live, run the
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

To check it: register, open the emailed link on another device, reset the password, and change the same title
on two devices. `npm run test:db` runs the migrations and the access rules in a real Postgres, without Supabase.

## Settings

All of them are in `.env.example`, ready to copy to `.env`.

| Variable | What it does |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Accounts and your own streams |
| `NEXT_PUBLIC_SITE_URL` | The site's address, such as `https://example.com`, for the sitemap and links. Set it before you build. On Vercel it is found by itself |
| `NEXT_PUBLIC_OPERATOR_NAME`, `NEXT_PUBLIC_CONTACT_EMAIL` | Who runs the site, for the Privacy, Terms and Copyright pages. Both are shown to everyone |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Redis over HTTPS (Upstash, or Vercel's). Needed with more than one server. `UPSTASH_REDIS_REST_URL` and `_TOKEN` work too |
| `CACHE_DIR` | Folder for saved anime data without Redis. Default `.next/cache/anidevv`. `off` keeps it in memory |
| `TRUSTED_PROXY_HOPS` | Proxies in front of the server, default 1. A wrong number counts all visitors as one, or lets them dodge the limits |
| `ANILIST_RATE_LIMIT` | Requests a minute to AniList, default 30. Give each server a share when there are several without Redis |
| `ERROR_WEBHOOK_URL` | Gets a message when something fails, at most one a minute for each kind. Slack and Discord addresses work |
| `METRICS_TOKEN` | Adds counters to `/api/health` for whoever sends `Authorization: Bearer <token>` |
| `STREAM_SAMPLES=on` | Adds sample films for testing the player. Ignored in production |
| `STREAM_ANIFLOW=on` | Adds AniFlow's embedded player. Ignored in production |
| `NEXT_PUBLIC_ADS_ENABLED=true` | Shows the ad slots. No ad network is connected |

The secret ones are `KV_REST_API_TOKEN`, `ERROR_WEBHOOK_URL` and `METRICS_TOKEN`. Never start their names with
`NEXT_PUBLIC_`, and keep them out of Git.

## Keep it running

- **Health:** point an uptime monitor at `/api/health`. It says `degraded` when AniList, the streams or the
  database last failed. It never spends an AniList request.
- **Errors** are lines of JSON in the server log. Emails, tokens and search words are taken out.
- **AniList's limit** is 30 requests a minute for the whole site. Answers are saved on disk or in Redis and
  survive a restart. When the limit is reached, pages show an error with a retry button at once.
- **`transformAlgorithm is not a function`** in the log comes from Node, not from this code: its
  `TransformStream` fails this way when a visitor leaves while a page is still being sent. Plain Node 22.18
  does it too, without any of our code. It affects nobody else.

## Check it

```bash
npm run lint
npm test             # unit and integration tests
npm run test:db      # migrations and access rules, in a real Postgres
npx next typegen && npx tsc --noEmit
npm run build        # fills pages with live AniList data, and finishes without it
```

## More

- Project rules: `.ai/rules/`
