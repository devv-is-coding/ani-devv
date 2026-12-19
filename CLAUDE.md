@AGENTS.md

# anidevv

A Next.js 16 app for finding anime and the services that legally stream each title. Data comes from AniList.

## Commands

```bash
npm run dev          # local server on http://localhost:3000
npm run lint         # ESLint
npx next typegen     # generate route types such as PageProps
npx tsc --noEmit     # type check
npm run build        # production build; needs a network connection
```

There is no test suite.

## Rules

The project's rules are in `.ai/rules/` and always apply. Change a rule there, not here.

@.ai/rules/architecture.md
@.ai/rules/nextjs.md
@.ai/rules/data.md
@.ai/rules/ui.md
@.ai/rules/github.md

## Skills

Each project skill in `.claude/skills/` has one job. Their descriptions overlap, so choose by this table:

| Job | Skill | Notes |
|---|---|---|
| **Scanning files**: how the codebase fits together, tracing a flow across many files | `graphify` | For one symbol or file, search directly. If `graphify-out/` exists, query it first |
| **Critiques**: reviewing existing UI, accessibility and UX audits, a final polish | `impeccable` | Usually `critique` or `audit`. Report the findings before changing code |
| **Design**: new pages or sections, redesigns | `design-taste-frontend` | Then use `impeccable` to critique the result |

- `.ai/rules/ui.md` wins when a skill's taste conflicts with the existing look.
- The user's request wins over this table: if they name a skill, use that one.
- Don't edit the files inside a skill. Sources, versions and update steps are in `.claude/skills/README.md`.
