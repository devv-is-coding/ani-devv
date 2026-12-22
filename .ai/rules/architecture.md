# Architecture

anidevv helps people find anime and shows which services legally stream each title. Next.js 16 App Router, React 19, TypeScript (strict), Tailwind CSS v4. Supabase stores the anime catalog, accounts and members' libraries. Without it the site works for guests only, My List stays locked, and lists come straight from Kitsu.

## Where things go

| Path | Holds |
|---|---|
| `app/` | Routes only: home, browse (`/search`), genres, schedule, anime, watch, the personal pages, sign-in, and `app/api/` |
| `components/anime/` | Anime UI: cards, grids, rails, watch links |
| `components/{home,browse,schedule}/` | Parts of one page |
| `components/player/` | The players and the watch flow |
| `components/library/` | Everything about the visitor's own list |
| `components/auth/` | Sign-in forms |
| `components/ui/` | Generic pieces with no anime knowledge |
| `components/ads/` | Ad slots |
| `components/legal/` | Frame of the Privacy, Terms and Copyright pages |
| `lib/anime/` | Data layer, see `data.md` |
| `lib/streaming/` | Episodes and stream sources, see `data.md` |
| `lib/catalog/` | The sync job: what it collects, matching titles between providers, saving. See `data.md` |
| `scripts/` | Starts the sync job (`npm run sync`), and changes the built Worker (`patch-worker.mjs`) |
| `lib/library/` | The visitor's list: rules, state, saving, combining devices |
| `lib/supabase/` | Supabase clients, table types, and `rpc.ts` for the catalog's functions |
| `lib/ads/` | Ad placements and consent |
| `lib/auth/` | Emailed links, messages, where to go after signing in |
| `lib/shared/` | What servers share: cache, request limits, Redis. Also where the site starts on Workers (`worker.mjs`), the pages kept there (`page-store.mjs`) and where they are made (`page-maker.mjs`) |
| `lib/monitoring/` | Error reports and counters, and what Vercel's visitor numbers may contain (`measure.ts`) |
| `open-next.config.ts`, `wrangler.jsonc` | The site on Cloudflare Workers |
| `instrumentation.ts` | Reports errors that Next.js catches |
| `supabase/migrations/` | Database schema |
| `supabase/templates/` | Emails, pasted into Supabase by hand |
| `tests/` | Unit and integration tests. `tests/db/` runs the migrations in Postgres |
| `lib/format.ts` | Pure display helpers: titles, scores, labels, dates |

## Rules

- Import with the `@/` alias across folders.
- Components are Server Components by default. Add `"use client"` only for state, effects or browser APIs, on the smallest component that needs it.
- Turn raw values into display text in `lib/format.ts`, not inline in components.
- Comments explain why, not what. Keep the existing ones that record a verified API quirk or a constraint.
- Ask before adding a dependency. The runtime ones are `next`, `react`, `react-dom`, `@supabase/supabase-js`, `@supabase/ssr`, `hls.js`, `@vercel/analytics` and `@vercel/speed-insights`.

## Product boundaries

- Adult titles don't exist on this site: the sync puts them in `catalog_hidden`, and live answers drop them, so a direct link is a 404.
- The Privacy page describes what the code does. Change it together with anything that stores or sends visitor data.
- Vercel's Web Analytics and Speed Insights run only on Vercel, and only through `<VisitMeasurements>`. Everything they send goes through `withoutPrivateParts`: search words and sign-in codes must never leave the site.
- Signing in, signing up and asking for a new password send a Turnstile token to Supabase, which checks it (`lib/auth/bot-check.ts`). A new form that calls Supabase Auth for someone who isn't signed in needs `<BotCheck>` too. The widget's secret key lives only in Supabase.
- Ads appear only through `<AdSlot>`. It renders nothing without `NEXT_PUBLIC_ADS_ENABLED=true` or a configured placement, and takes no space until an ad's frame has loaded, so there is never an empty box. Ad scripts stay blocked while the choice is unknown or rejected; an unknown choice is saved as granted after one minute without a choice (`lib/ads/consent.ts`).
