# GitHub

Applies to every commit, branch, push and pull request in this project. Follow every rule strictly unless the user explicitly overrides it for a specific case.

**Current setup:** the public repository is `devv-is-coding/ani-devv` and the default branch is `main`. GitHub Actions and the git hooks in `.githooks/` enforce part of this file, see *Rules and CI stay connected*.

## Never commit or push without the user's command

- Never commit or push automatically, at the end of a task, or because the task seems to need it. Finish the work, run the checks it needs, report, then wait.
- Commit only when the user's message explicitly says to commit. Push only when it explicitly says to push. A command to commit is not a command to push.
- A command covers only the work it names, at the time it is given. Ask again for later work.
- If the user says to wait or stop, stop before the next git step, even in the middle of a sequence.
- Adding a remote and changing the repository's settings or visibility also need an explicit command.

## Commit messages follow Conventional Commits

- Format `<type>(<scope>): <short description>`, e.g. `feat(search): add genre filter`, `fix(detail): hide empty studio line`.
- Types:
  - `feat`: new feature (route, section, component, filter)
  - `fix`: bug fix
  - `refactor`: restructuring, no behavior change
  - `style`: formatting, theme or UI-only changes with no logic change
  - `docs`: documentation, README, rule files
  - `test`: tests
  - `perf`: performance (caching, bundle size, image loading, request count)
  - `build`: dependencies and build setup: `package.json`/`package-lock.json`, `next.config.ts`, `postcss.config.mjs`, `tsconfig.json`
  - `ci`: GitHub Actions and other CI configuration
  - `chore`: general maintenance, linting setup, agent skills
  - `revert`: reverts an earlier commit
- Scope: a route (`home`, `search`, `detail`) or an area (`anime` for the data layer, `catalog`, `ads`, `ui`, `layout`, `theme`, `deps`, `rules`, `skills`). Use one when it makes the change clearer, never forced.
- Lowercase type, scope and description; imperative wording (`add`, `fix`, `remove`); preferably under 72 characters; never vague (`update`, `changes`, `misc`).
- Inspect the actual changes first and choose the type from them. Mark breaking changes with `!`, e.g. `refactor(anime)!: replace numeric ids with slugs`.
- More examples: `perf(home): cache trending for hours`, `fix(catalog): omit empty filters from search`, `build(deps): upgrade next to 16.3`, `style(ui): soften card hover glow`.

### Every commit has a detailed body

- Write it from the staged changes: read `git diff --staged` first, and describe only what that commit contains.
- Say **what** changed as a short bullet list: the routes, components, functions, packages or settings added, changed or removed.
- Say **why** when the reason isn't obvious from the change.
- Mention what a reviewer must know: breaking changes (also as a `BREAKING CHANGE: <what breaks>` line), new dependencies with versions, new environment variables, manual steps, and the checks that ran.
- Wrap lines at about 72 characters. Plain sentences and capitals are fine in the body.
- Never leave the body empty or pad it with generic text. A small commit still gets one specific line.
- Keep trailer lines (such as `Co-Authored-By`) last.

Example:

```
feat(search): add genre filter

- add a genre select to the search page, kept in the `genre` query
  parameter
- narrow the value to known genres in parseQuery, so a bad value is
  ignored instead of returning an empty page
- pass genres through SearchQuery to catalog_search

People could only filter by season and sort before.
Tested: npm run lint, npx tsc --noEmit, npm run build, and /search
in the browser at 390px and 1280px.
```

## Never push sensitive data

The repository is public: anyone can read and copy what is pushed, and deleting it later doesn't take it back.

- Never commit passwords, keys, tokens, `.env*` files (gitignored, except `.env.example`, which holds names and never real values), `.claude/settings.local.json`, or anyone's personal details.
- A `NEXT_PUBLIC_*` variable is built into the browser code, so never put a secret in one. Read other secrets only on the server.
- `.github/scripts/check-secrets.mjs` enforces this before every commit and every push, through the git hooks, and in CI. It checks each commit, so a secret removed by a later commit is still caught.
- The hooks must be on in every clone: `git config core.hooksPath .githooks`. Check it with `git config core.hooksPath` before the first commit of a session.
- Never bypass the check (`--no-verify`) or loosen it to let something through. Remove the data instead. If it is a false alarm, tell the user and fix the pattern. One exception exists: author emails in the license files of bundled skills, which must stay as published.
- Commits use the GitHub private address (`...@users.noreply.github.com`) as author and committer. Check `git config user.email` before the first commit of a session. If it is a personal address, tell the user and wait; don't change their git config yourself.
- The script only knows common patterns. Still read `git diff --staged` for private data before every commit.
- If sensitive data was pushed, tell the user at once. Revoke it and make a new one first; cleaning the history comes second.

## Checks for app code changes

Run these only when the work changes app code, and run only the ones the change needs.

**App code** is `app/`, `components/`, `lib/`, `tests/`, `public/`, `supabase/`, `scripts/`, `instrumentation.ts`, `.nvmrc`, `package.json`, `package-lock.json`, `next.config.ts`, `open-next.config.ts`, `wrangler.jsonc`, `postcss.config.mjs`, `eslint.config.mjs` and `tsconfig.json`. `.github/scripts/` and `.github/workflows/app-ci.yml` count too, since a change to them must be shown to work.

**Not app code**: `*.md`, `.ai/`, `.claude/`, `.githooks/`, `.gitignore`, `.gitattributes` and `conventions.yml`. Skip the checks below and verify those changes in the way that fits them.

| Check | Needed when |
|---|---|
| 1. `npm run lint` | Any app code changed |
| 2. `npx next typegen`, then `npx tsc --noEmit` | A `.ts` or `.tsx` file, `tsconfig.json` or a dependency changed |
| 3. `npm run build` | Routes, caching, Suspense boundaries, data fetching, fonts, styles, config or dependencies changed |
| 4. `npm test` | Any `.ts` file in `lib/` or anything in `tests/` or `scripts/` changed |
| 5. `npm run test:db` | Anything in `supabase/` or `tests/db/` changed. It adds PGlite to `node_modules` without touching `package.json` |
| 6. `npm run dev`, then open the changed pages | Anything visible or any runtime behavior changed |

- `bash .github/scripts/app-checks.sh` runs checks 1 to 5 as CI does. Add `lint`, `types`, `test`, `db` or `build` to run one.
- The build fills pages from the catalog, or from Kitsu without one. Without either the build still finishes, and those sections load for the first visitor.
- For check 6, look at 390px and 1280px wide, try the changed interaction, and check the browser console and the terminal for errors.
- The tests use Node's own test runner, with made-up answers for the providers and Supabase. They don't replace check 6.
- Never commit until every needed check passes. If a check already failed before the change, show that it did, tell the user, and let them decide.
- Report the result of each check that ran, which ones weren't needed, and any that couldn't run and why.

## What goes into a commit

- One commit per distinct piece of work. Never mix unrelated changes.
- Stage files by name after reading `git status`. Avoid `git add -A`: the working tree often holds the user's own unfinished changes.
- Commit `package.json` and `package-lock.json` together, in a `build(deps)` commit. This project uses npm, so never add another lockfile.
- Never commit build output or local tool state: `.next/`, `.open-next/`, `.wrangler/`, `node_modules/`, `next-env.d.ts`, `*.tsbuildinfo`, `graphify-out/`, `.impeccable/`, `.taste-skill/`. `.gitignore` covers these; don't force-add them.
- Commit the skills in `.claude/skills/` separately from app code, as `chore(skills)`. When first adding impeccable from Windows, keep its launcher executable: `git update-index --chmod=+x .claude/skills/impeccable/scripts/impeccable`.

## Branches

- **Never commit to or push to `main`**, even for a small change. Work reaches it only through a pull request. The first push, which created `main`, was the one exception.
- Name branches `<type>/<short-description>`, or `<type>/<issue-number>-<short-description>` for a GitHub issue: lowercase, hyphens, specific, e.g. `feature/genre-filter`, `fix/42-empty-studio-line`.
- Types: `feature/`, `fix/`, `hotfix/` (urgent production fixes), `refactor/`, `docs/`, `test/`, `chore/` (maintenance, dependencies, tooling), `style/`, `perf/`. Branch and commit prefixes differ: branch `feature/genre-filter`, commit `feat(search): add genre filter`.
- One branch per push: put all the work in hand on a single branch off `main`, with one commit per piece of work.
- Check the current branch and working tree before creating or switching branches. Never switch when that could overwrite uncommitted changes, and never discard changes or run a destructive git command without explicit approval.
- Don't add `develop` or another permanent branch, and don't rename existing branches.
- Cleanup, without asking: when creating a new branch, check `git branch --merged main` and delete the merged branches with `git branch -d`, except the most recently merged one, kept as a rollback point. Never use `-D`, and never delete `main`, the current branch or an unmerged branch.

## Pull requests

- The title uses the commit format, with the same types and scopes, e.g. `feat(search): add genre filter`. **No capital letters anywhere in it.** Keep it under about 72 characters and mark breaking changes with `!`.
- Don't keep the title GitHub makes from the branch name. CI renames a title that breaks these rules: to the commit's subject when there is only one commit, otherwise to one made from the branch name (`feature/genre-filter` becomes `feat: genre filter`). Keep branch names accurate for that reason.
- When giving the user a link to open a pull request, don't give the `pull/new/<branch>` link that `git push` prints. Give the compare link with the title filled in: `https://github.com/devv-is-coding/ani-devv/compare/main...<branch>?quick_pull=1&title=<url-encoded title>`.
- The description says what changed, why, and which checks ran. Add before and after screenshots for visual changes.
- Never merge a pull request without the user's command.

## Rules and CI stay connected

| Rule in this file | Script | Runs in |
|---|---|---|
| *Never push sensitive data* | `check-secrets.mjs` | `pre-commit` and `pre-push` hooks; `conventions.yml` (*Sensitive data*) |
| *Commit messages follow Conventional Commits* | `check-conventions.mjs commits <base> <head>` | `conventions.yml` (*Commit messages*), on pull requests |
| *Pull requests*, the title | `check-conventions.mjs title "<title>"` and `suggest-title` | `conventions.yml` (*PR title*) |
| *Checks for app code changes*, 1 to 5 | `app-checks.sh` | `app-ci.yml` |

`catalog-sync.yml` enforces nothing: it runs the sync job every 10 minutes. It only ever runs on a schedule or by hand, never for a pull request, because it holds the database's secret key.

- The scripts are in `.github/scripts/`. Before a push, run `node .github/scripts/check-conventions.mjs commits origin/main HEAD`.
- The allowed commit types are read from the *Types* list above. Keep its form (`` - `type`: description ``), one type per line.
- The `paths` list in `app-ci.yml` matches the *App code* list above. Change them together.
- When a rule that CI enforces changes, update its script or workflow in the same branch, and the other way round.
- Never weaken, skip or bypass a check to make it pass. Fix the commit, the title or the code.

## PROGRESS.md

`PROGRESS.md` at the project root is a local progress log. It is gitignored: never commit it or remove it from `.gitignore`.

- Update it **only** after the user has given the push command and before running `git push`. Create it then if it doesn't exist.
- Add a dated entry at the top of its *Log*: the branch, each commit's short hash and what it built, and the user's request in their words.
- Bring its *Last updated* line and *At a glance* row up to date: branch, number of commits, pushed or not, pull request or not yet.

## TODO.md and PLAN.md

`PLAN.md` (the plan) and `TODO.md` (the open work from it) at the project root are local files. They are gitignored: never commit them or remove them from `.gitignore`. Create them only when the user asks for a plan or a task list.

- **Both hold open work only.** Remove an item from both as soon as it is done, and remove a heading when its last item is done. Don't keep ticked items or a "done" section.
- `PLAN.md` keeps what still guides open work: the goal, decisions, constraints and remaining tasks.
- Add new open work to `PLAN.md` and as an item in `TODO.md`.
