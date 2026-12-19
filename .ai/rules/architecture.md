# Architecture

anidevv helps people find anime and shows which services legally stream each title. Next.js 16 App Router, React 19, TypeScript (strict), Tailwind CSS v4. Supabase stores accounts and members' libraries. Without it the site works for guests only.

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
| `lib/anime/` | Data layer, see `data.md` |
| `lib/streaming/` | Episodes and stream sources, see `data.md` |
| `lib/library/` | The visitor's list: rules, state, saving |
| `lib/supabase/` | Supabase clients and table types |
| `lib/ads/` | Ad placements and consent |
| `supabase/migrations/` | Database schema |
| `tests/` | Unit tests for pure modules |
| `lib/format.ts` | Pure display helpers: titles, scores, labels, dates |

## Rules

- Import with the `@/` alias across folders.
- Components are Server Components by default. Add `"use client"` only for state, effects or browser APIs, on the smallest component that needs it.
- Turn raw values into display text in `lib/format.ts`, not inline in components.
- Comments explain why, not what. Keep the existing ones that record a verified API quirk or a constraint.
- Ask before adding a dependency. The runtime ones are `next`, `react`, `react-dom`, `@supabase/supabase-js`, `@supabase/ssr` and `hls.js`.

## Product boundaries

- **Play only what this site may show**: streams the owner has the rights to, and rights holders' official players. Never scrape or proxy episodes, and never add a source that does. Everything else links to licensed services through `WatchLinks`.
- Adult titles stay out of search results (`isAdult: false` in the AniList query).
- Ads appear only through `<AdSlot>`, which reserves its space so the layout never shifts. No ad or analytics script loads before consent is explicitly granted (`lib/ads/consent.ts`).
