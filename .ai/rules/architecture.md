# Architecture

anidevv helps people find anime and shows which services legally stream each title. Next.js 16 App Router, React 19, TypeScript (strict), Tailwind CSS v4. No database and no accounts.

## Where things go

| Path | Holds |
|---|---|
| `app/` | Routes only: `/`, `/search`, `/anime/[id]`, plus the error and not-found pages |
| `components/anime/` | Anime UI: cards, grids, rails, watch links |
| `components/ui/` | Generic pieces with no anime knowledge |
| `components/ads/` | Ad slots |
| `lib/anime/` | Data layer, see `data.md` |
| `lib/ads/` | Ad placements and consent |
| `lib/format.ts` | Pure display helpers: titles, scores, labels, dates |

## Rules

- Import with the `@/` alias across folders.
- Components are Server Components by default. Add `"use client"` only for state, effects or browser APIs, on the smallest component that needs it.
- Turn raw values into display text in `lib/format.ts`, not inline in components.
- Comments explain why, not what. Keep the existing ones that record a verified API quirk or a constraint.
- Ask before adding a dependency. The runtime ones are only `next`, `react` and `react-dom`.

## Product boundaries

- **Link out to licensed services. Never host, proxy, scrape or embed episode playback**, and never add a source that does. `StreamingLink` and `WatchLinks` exist for this.
- Adult titles stay out of search results (`isAdult: false` in the AniList query).
- Ads appear only through `<AdSlot>`, which reserves its space so the layout never shifts. No ad or analytics script loads before consent is explicitly granted (`lib/ads/consent.ts`).
