# anidevv

Find anime, see when the next episode airs, watch from official sources, and keep your place.

- **Discover:** home page, search with suggestions, filters, genres, and a schedule in your time zone
- **Watch:** a player for streams you have the rights to, official YouTube playlists, and links to
  licensed services for everything else
- **Keep track:** statuses, favorites, collections, history and continue watching. Works without an
  account, and moves into one when you register

Built with Next.js 16, React 19, TypeScript, Tailwind CSS v4 and Supabase. Anime data comes from
[AniList](https://anilist.co).

## Run it

Needs Node 22.18 or newer.

```bash
npm install
git config core.hooksPath .githooks
npm run dev
```

Open <http://localhost:3000>. Everything except accounts works without any settings.

## Turn on accounts

1. Create a project at [supabase.com](https://supabase.com).
2. Open its SQL editor, paste all of `supabase/migrations/20261219000000_init.sql`, and run it once.
3. Under **Authentication → URL Configuration**, set the site URL, and add
   `http://localhost:3000/**` and `https://<your-domain>/**` to the redirect URLs.
4. Put two values in `.env` and restart:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key>
```

Both are meant to be public. The site never needs the secret key or the database password, so don't add them.

## Settings

| Variable | What it does |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Accounts and your own streams |
| `STREAM_YOUTUBE=on` | Plays official YouTube playlists on the site |
| `STREAM_SAMPLES=on` | Adds sample films for testing the player. Ignored in production |
| `NEXT_PUBLIC_ADS_ENABLED=true` | Shows the ad slots. No ad network is connected |

## Check it

```bash
npm run lint
npm test             # unit tests
npx next typegen && npx tsc --noEmit
npm run build        # needs a network connection
```

## More

- [Connecting a streaming provider](docs/streaming-providers.md)
- [Anivexa API research](docs/research/anivexa.md)
- Project rules: `.ai/rules/`
