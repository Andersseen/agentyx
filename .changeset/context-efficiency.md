---
"@agentyx/core": minor
"@agentyx/adapters": minor
"@agentyx/cli": minor
---

Context efficiency, Skill quality and pre-1.0 hardening.

- `agentyx audit` now measures installed Skills separately from expected ones, per provider, so an edited, missing or unmanaged Skill is visible. New JSON fields: `installed`, `budget`, `skills.items[].references`, `overlaps[].removableBytes`. Existing fields keep their meaning.
- New optional `contextBudget` in `.agentyx.json`. `agentyx audit --check` exits 1 when a budget with `onExceeded: "fail"` is exceeded.
- New `agentyx optimize` (`--json`): read-only suggestions with evidence, an action and estimated static bytes.
- Skills can carry Markdown `references/`, installed and tracked beside `SKILL.md`. The lock format is unchanged.
- All 71 built-in Skills were reviewed and 66 rewritten or refined, with corrections in `query-performance`, `incident-response`, `web-vitals` and `ui-visual-design`. No Skill id or pack changed. The next `agentyx sync` updates installed copies; until then `--locked` and `--frozen` report the difference.
- Hooks now run `npx --no-install --offline --package=@agentyx/cli -- agentyx …`, so the unrelated npm package `agentyx` can never run. `@agentyx/cli` must be a project dependency; a global installation no longer serves hooks. Sessions started inside a nested package that has its own `package.json` but no `@agentyx/cli` record nothing.
- Descriptions containing `: ` and similar characters are quoted in generated `SKILL.md` frontmatter, which strict YAML parsers otherwise reject.
- The HTML report shows expected and installed Skills, the context budget, and Qwen Code's combined settings file, which it left out before.
- `uninstall` no longer leaves a lock behind when a provider settings file existed before Agentyx.
