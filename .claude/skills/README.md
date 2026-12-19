# Project skills

Copied from upstream, so updates are manual. Don't edit the files inside a skill: an update would overwrite the change. Project-specific guidance belongs in `.ai/rules/`.

| Skill | Use it for | Source | Version |
|---|---|---|---|
| `graphify` | Scanning files: how the codebase fits together | [Graphify-Labs/graphify](https://github.com/Graphify-Labs/graphify) | 0.9.131 (`05849b4`), Windows variant |
| `impeccable` | Critiques: UX review, audit, polish | [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | 4.13.16 (`28f5b64`) |
| `design-taste-frontend` | Design: new pages, sections and redesigns | [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | 2.6.0 (`bada7b7`), compact build |
| `grilling` | Asking the user about open decisions, in rounds | [mattpocock/skills](https://github.com/mattpocock/skills) | `349eb10` |
| `domain-modeling` | Recording terms and decisions as docs | same | `349eb10` |
| `grill-with-docs` | `/grill-with-docs`: runs the two above together | same | `349eb10` |
| `supabase` | Accounts, sign-in, access rules and anything else in Supabase | [supabase/agent-skills](https://github.com/supabase/agent-skills) | 0.1.2 (`c9be0e9`) |
| `supabase-postgres-best-practices` | Writing migrations, policies and queries | same | `c9be0e9` |

## What each one needs

- **graphify**: Python 3.11.5 to 3.14 and the `graphifyy` package. On first use the skill installs the package if it is missing. Output goes to `graphify-out/` (gitignored).
- **impeccable**: on first use its launcher downloads an engine from the project's GitHub releases into `~/.impeccable/` and checks its SHA-256. Its optional edit and stop hooks and its separate agents are not installed. Output goes to `.impeccable/` (gitignored).
- **design-taste-frontend**: Node 22+, and Chrome or Edge for its browser check. Output goes to `.taste-skill/` (gitignored).

## Updating

- `graphify`: copy `graphify/skill-windows.md` to `SKILL.md`, and `graphify/skills/windows/references/` to `references/`.
- `impeccable`: copy `.claude/skills/impeccable/`.
- `design-taste-frontend`: run `node tools/pack.mjs` in a clone and unzip the result. The full repository is about 120 MB and adds a Stop hook.

- `grilling`, `domain-modeling`, `grill-with-docs`: copy each folder from `skills/productivity/` or `skills/engineering/`, plus the repository's `LICENSE`.
- `supabase`, `supabase-postgres-best-practices`: run `npx skills add supabase/agent-skills --skill '*' --agent claude-code --copy -y`, then copy the repository's `LICENSE` into both folders. The command records what it installed in `skills-lock.json`.

Keep each skill's license files, and update the version in the table above.
