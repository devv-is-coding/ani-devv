@AGENTS.md

# anidevv

A Next.js 16 app for finding, watching and tracking anime. A scheduled job collects the data from several free providers into Supabase, which also holds the accounts.

## Commands

```bash
npm run dev          # local server on http://localhost:3000
npm run lint         # ESLint
npx next typegen     # generate route types such as PageProps
npx tsc --noEmit     # type check
npm test             # unit and integration tests, without a network or browser
npm run sync         # bring the catalog up to date; needs the secret key, see README.md
npm run test:db      # migrations, access rules and database functions in a real Postgres
npm run build        # production build; finishes without anime data, with emptier pages
```

Nothing tests the pages automatically, so check them in a browser.

## Rules

The project's rules are in `.ai/rules/` and always apply. Change a rule there, not here.

@.ai/rules/architecture.md
@.ai/rules/nextjs.md
@.ai/rules/data.md
@.ai/rules/ui.md
@.ai/rules/github.md

## Skills

Each skill has one job. Their descriptions overlap, so choose by this table:

| Job | Skill | Notes |
|---|---|---|
| **Planning**: any new feature or multi-step change | `superpowers` | The main planner: `brainstorming`, then `writing-plans`. It is a Claude Code plugin, not a project skill |
| **Asking the user**: settling open decisions during planning | `grilling` | Ask in rounds, with a recommended answer for each question. `/grill-with-docs` also records terms and decisions, through `domain-modeling` |
| **Scanning files**: how the codebase fits together, tracing a flow across many files | `graphify` | For one symbol or file, search directly. If `graphify-out/` exists, query it first |
| **Critiques**: reviewing existing UI, accessibility and UX audits, a final polish | `impeccable` | Usually `critique` or `audit`. Report the findings before changing code |
| **Design**: new pages or sections, redesigns | `design-taste-frontend` | Then use `impeccable` to critique the result |
| **Accounts and database**: Supabase sign-in, migrations, access rules, queries | `supabase` | Add `supabase-postgres-best-practices` when writing SQL. `.ai/rules/data.md` wins when they conflict |

- `.ai/rules/ui.md` wins when a skill's taste conflicts with the existing look.
- While planning, superpowers decides the steps and `grilling` decides how questions are asked.
- The user's request wins over this table: if they name a skill, use that one.
- Don't edit the files inside a skill. Sources, versions and update steps are in `.claude/skills/README.md`.
