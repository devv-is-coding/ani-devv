# ani-devv

**An open-source anime discovery and tracking project built for personal enjoyment and learning.**

Discover anime, check upcoming episodes, explore available streaming sources, and keep track of what you're watching.

> **Disclaimer:** ani-devv is an independent hobby project. It is not affiliated with, endorsed by, or officially connected to any anime studio, publisher, distributor, streaming platform, or third-party API provider.

## About the Project

ani-devv is an open-source project created out of personal interest in anime and web development. Its purpose is to provide a convenient way to discover anime, explore available streaming sources, check episode schedules, and manage a personal watchlist.

This project is developed and maintained for **educational and non-commercial hobby purposes**. It is not intended to replace official streaming platforms or redistribute content without authorization.

### What You Can Do

- **Discover:** Browse anime, search with suggestions, explore genres, apply filters, and view upcoming schedules in your local time zone.
- **Watch:** Explore available streaming sources and access official licensed services where available.
- **Keep Track:** Manage watching statuses, favorites, collections, history, and continue watching. My List requires an account.

## Open Source & Content Ownership

The source code of ani-devv is open source. Anyone interested in learning from, improving, or contributing to the project is welcome to explore the repository.

However, **open-source software does not mean that all content displayed or accessed through it is open source or free to use.**

Anime titles, descriptions, artwork, posters, banners, episode information, video streams, and other third-party materials remain the property of their respective owners and rights holders.

We encourage everyone to:

- Respect the intellectual property rights of anime studios, publishers, distributors, licensors, and content creators.
- Support official streaming platforms and licensed distribution channels whenever possible.
- Follow the respective terms of service, API policies, and licensing requirements of every external provider.
- Never claim ownership of third-party content or materials.
- Avoid unauthorized redistribution, downloading, or commercial exploitation of copyrighted content.
- Give appropriate credit and attribution to the original sources whenever required.

The project itself does not claim ownership of any third-party anime content, artwork, metadata, or streaming material.

## Technology Stack

Built with:

- Next.js 16
- React 19
- TypeScript
- Tailwind CSS v4
- Supabase

## Data & Streaming Providers

ani-devv relies on several independent third-party projects, APIs, and services to provide anime information and streaming-related functionality.

These providers are independently maintained and are not owned or operated by ani-devv.

### Anime Data & Metadata Providers

| Provider | Purpose | Website / Repository |
|---|---|---|
| anime-offline-database | Anime titles, identifiers, studios, and scores | [GitHub](https://github.com/cedya77/anime-offline-database) |
| Kitsu | Anime descriptions, covers, banners, genres, followers, and watch links | [Kitsu](https://kitsu.app) |
| TVmaze | Episode information, airing schedules, and episode names | [TVmaze API](https://www.tvmaze.com/api) |
| Fribb/anime-lists | Anime identifier mappings | [GitHub](https://github.com/Fribb/anime-lists) |
| ARM | Additional anime identifier mappings | [GitHub](https://github.com/BeeeQueue/arm-server) |
| Jikan | Additional anime metadata and community recommendations (optional integration) | [GitHub](https://github.com/jikan-me/jikan-rest) |
| AniDB | Additional anime information (optional integration) | [AniDB](https://anidb.net) |

### Streaming Provider & API

| Provider | Purpose | Website / Repository |
|---|---|---|
| AniFlow | Streaming source integration and anime-related API functionality | [AniFlow API](https://github.com/realmichaelstetson/AniFlow-API) |

**AniFlow dependency notice:**

ani-devv heavily relies on AniFlow as an upstream API dependency, particularly for its streaming-related functionality.

AniFlow is an independent project and is not developed or maintained by ani-devv. Its availability, API responses, supported sources, and functionality are subject to changes made by its respective maintainers and upstream providers.

We do not claim ownership of AniFlow, its source code, or any content accessible through its services.

Please refer to AniFlow's repository and the respective upstream providers for their documentation, licensing information, and applicable terms.

### Third-Party Licensing & Attribution

Each provider has its own licensing requirements and terms of service.

| Source | License / Terms |
|---|---|
| anime-offline-database | ODbL 1.0; contents under DbCL 1.0 |
| Kitsu | Subject to its terms; no open content license specified here |
| TVmaze | CC BY-SA 4.0 |
| Fribb/anime-lists | No license specified in the referenced repository |
| ARM | Refer to its repository |
| Jikan | Refer to its repository and API terms |
| AniDB | Refer to its terms and API documentation |
| AniFlow | Refer to its repository and applicable upstream provider terms |

The anime-offline-database requires source attribution, and databases derived from it must follow its applicable licensing requirements.

Anime artwork, images, posters, banners, descriptions, and streaming content remain subject to their respective owners' rights. Listing a provider here does not imply ownership, endorsement, or permission to redistribute its content.

This information is provided for transparency and attribution purposes, not as legal advice.

## Run Locally

### Requirements

- Node.js 22.18 or newer
- npm

### Installation

```bash
npm install
git config core.hooksPath .githooks
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Without additional configuration, anime lists use Kitsu and are limited to the data it provides. Accounts, My List, and the full catalog require Supabase.

## Turn On Accounts

1. Create a project at [Supabase](https://supabase.com).
2. Open its SQL editor and run every file in `supabase/migrations/` once, in order of their names:
   - `20261219000000_init.sql`
   - `20261220000000_sync.sql`
   - `20261221000000_catalog.sql`
   - `20261222000000_catalog_speed.sql`
   - `20261223000000_catalog_covers.sql`
3. Under **Authentication → URL Configuration**, configure the site URL and redirect URLs.
4. Under **Authentication → Email Templates**, configure the templates from `supabase/templates/`:
   - `confirm-signup.html`
   - `reset-password.html`
   - `change-email.html`
5. Configure your own SMTP provider under **Authentication → SMTP Settings** for production use.
6. Copy `.env.example` to `.env` and configure:

```env
NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key>
```

Both values are intended to be public. Never expose your Supabase secret key or database password in client-side code.

### Keep bots out

The forms for signing in, signing up and asking for a new password show a [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) check. Supabase does the checking, so its secret key is kept there.

1. In Cloudflare, add every address of the site to the widget's hostnames, and `localhost` for development.
2. Publish the site with the widget **first**. Without it nobody could sign in after the next step.
3. In Supabase, open the bot protection settings under **Authentication**, turn on CAPTCHA protection, choose Turnstile, and paste the widget's secret key.

## Fill the Catalog

The GitHub Actions workflow collects anime information every 10 minutes.

See `.github/workflows/catalog-sync.yml` for the synchronization configuration.

To configure it:

1. Run the required catalog migrations in Supabase.
2. Open GitHub → **Settings → Secrets and variables → Actions**.
3. Add the following repository secrets:
   - `SUPABASE_URL`
   - `SUPABASE_SECRET_KEY`
4. Open **Actions → Catalog sync → Run workflow** to trigger the initial synchronization.

The catalog synchronization process uses multiple providers to collect and organize anime information.

| Task | Purpose | Provider |
|---|---|---|
| `offline` | Anime titles and identifiers | anime-offline-database |
| `links` | TVmaze show mappings | Fribb/anime-lists |
| `airing` | Upcoming episode schedules | TVmaze |
| `status` | Anime airing status | Internal processing |
| `trending` | Trending anime rankings | Kitsu follower data |
| `season`, `upcoming`, `popular` | Anime discovery lists | Kitsu |
| `discovery` | Newly added titles | Kitsu |
| `saved` | Saved anime information | ARM, Kitsu |
| `details` | Descriptions and related titles | Kitsu |
| `similar` | Anime recommendations | Internal processing |
| `artwork` | Missing anime artwork | anime-offline-database, TVmaze, Jikan, AniDB |
| `episodes` | Episode names | Kitsu |
| `colors` | Artwork color information | Internal processing |
| `jikan` | Additional metadata and recommendations | Jikan |

## Settings

Configuration values are documented in `.env.example`.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Site key of your own Turnstile widget. Empty turns the check off |
| `NEXT_PUBLIC_SITE_URL` | Public site URL |
| `NEXT_PUBLIC_CONTACT_EMAIL` | Address for bug reports, shown to visitors in the footer and on the error page. Set it before the build |
| `KV_REST_API_URL` | Redis REST API URL |
| `KV_REST_API_TOKEN` | Redis authentication token |
| `CACHE_DIR` | Local anime data cache directory |
| `TRUSTED_PROXY_HOPS` | Trusted proxy configuration |
| `NEXT_PUBLIC_LIVE_SECONDS` | Live update polling interval |
| `KITSU_BASE_URL` | Alternative Kitsu API endpoint |
| `JIKAN_BASE_URL` | Jikan API endpoint |
| `ERROR_WEBHOOK_URL` | Error notification webhook |
| `METRICS_TOKEN` | API metrics authentication |
| `STREAM_SAMPLES` | Sample streaming content for testing |
| `NEXT_PUBLIC_ADS_ENABLED` | `true` shows the Adsterra banner in the footer and asks visitors for their choice. Without it there are no ads at all. Set it before the build |

Never expose private environment variables or authentication tokens in public repositories.

## Play Your Own Videos

The player supports manually configured streaming sources through the `stream_sources` table.

Only add videos that you own or have explicit permission to distribute.

Example:

```sql
insert into public.stream_sources
(anime_id, anime_title, episode, label, kind, audio, url, license_basis)
values (
  12345,
  'Title',
  1,
  'Our video',
  'hls',
  'sub',
  'https://media.example.com/1.m3u8',
  'Where the permission is documented'
);
```

The `license_basis` field records the basis for the permission to use the content.

## Keep It Running

- **Health:** `/api/health` provides application health information.
- **Errors:** Application errors are recorded in server logs.
- **Synchronization:** `/api/sync` provides catalog synchronization information.
- **Fallback:** When Supabase is unavailable, previously cached information may remain accessible.

## Check It

Run the following commands to verify the project:

```bash
npm run lint
npm test
npm run test:db
npx next typegen && npx tsc --noEmit
npm run build
```

## Project Purpose & Disclaimer

ani-devv is a personal, open-source hobby project developed for educational purposes and personal enjoyment.

It is not a commercial streaming service, does not represent any official anime distributor, and does not claim ownership of third-party content.

The project relies on independent APIs and external providers, including AniFlow, for certain features. These services may change, become unavailable, or impose their own restrictions at any time.

**Please support the original creators and official distribution platforms. Respect the rights of the people and organizations responsible for the content you enjoy.**

Thank you to all the open-source developers, API maintainers, and communities whose work makes projects like this possible.

## License

The project source code is licensed under the [MIT License](./LICENSE).
Third-party anime content and materials remain subject to their respective
owners' rights and licenses.

The MIT License permits commercial use and selling copies of the source code.
Selling this project is not recommended; ani-devv is intended to remain a
non-commercial hobby project.
