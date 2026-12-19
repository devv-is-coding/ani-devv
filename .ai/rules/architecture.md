# Architecture

anidevv helps people find anime and shows which services legally stream each title. Next.js 16 App Router, React 19, TypeScript (strict), Tailwind CSS v4. Supabase stores accounts and members' libraries. Without it the site works for guests only, and My List stays locked.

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
| `lib/library/` | The visitor's list: rules, state, saving, combining devices |
| `lib/supabase/` | Supabase clients and table types |
| `lib/ads/` | Ad placements and consent |
| `lib/auth/` | Emailed links, messages, where to go after signing in |
| `lib/shared/` | What servers share: cache, request limits, Redis |
| `lib/monitoring/` | Error reports and counters |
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
- Ask before adding a dependency. The runtime ones are `next`, `react`, `react-dom`, `@supabase/supabase-js`, `@supabase/ssr` and `hls.js`.

## Product boundaries

- Adult titles don't exist on this site: `isAdult: false` in the AniList queries, and `map.ts` drops them, so a direct link is a 404.
- The Privacy page describes what the code does. Change it together with anything that stores or sends visitor data.
- Ads appear only through `<AdSlot>`, which reserves its space so the layout never shifts. No ad or analytics script loads before consent is explicitly granted (`lib/ads/consent.ts`).
