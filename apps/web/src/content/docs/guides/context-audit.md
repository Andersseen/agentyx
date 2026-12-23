---
title: Context audit
description: What agentyx audit shows about resident, discoverable and lazy context, per provider, and what it cannot measure.
group: Guides
order: 30
---

`doctor` answers whether the harness is healthy. `audit` shows how much static context the harness
carries and whether it is structured sensibly. It measures files in bytes; it does not measure
tokens, and it is not evidence that a configuration saves any.

```sh
agentyx audit          # readable summary
agentyx audit --json   # versioned report (schemaVersion 1)
agentyx audit --check  # exit 1 when a budget with onExceeded "fail" is exceeded
```

The command is read-only and offline. It calls no model, starts no process, needs no provider CLI or
API key, and opens no file under `$HOME`. It works without `.agentyx.json` (instructions only) and
reports a damaged lock as `unreadable-lock` without drawing conclusions from it. An invalid
`.agentyx.json` is an error.

`agentyx report` includes the same data under **Context efficiency**.

## Resident, discoverable, lazy

- **Resident:** project instruction files a provider documents it loads at session start.
- **Discoverable:** Skill names and descriptions a provider keeps in its catalog.
- **Lazy:** Skill bodies, where the provider loads them only when used.

These are provider facts, not guarantees:

| Provider | Root instructions | Skill catalog | Skill bodies | MCP definitions | Context visibility |
| --- | --- | --- | --- | --- | --- |
| Codex | `AGENTS.override.md` or `AGENTS.md`, resident (32 KiB documented cap) | bounded | on demand | unknown | structured run output |
| Claude Code | `CLAUDE.md` family and imports, resident; `AGENTS.md` only without them | bounded | on demand | deferred | hook value, `/context` |
| Kimi Code | `AGENTS.md`, loading unknown | unknown | unknown | provider-managed | unknown |
| Qwen Code | `QWEN.md`, `.qwen/QWEN.local.md`, `AGENTS.md`, resident | metadata resident | on demand | deferred | `/context` |

References and limitations per provider are in the JSON report (`providers[].loading`), reviewed on
2026-12-04. Anything undocumented stays `unknown`.

Nested instruction files are looked for only in directories `.agentyx.json` already names
(`context.areas` and command `cwd`s). The repository is not walked, so other nested files are missed.

## Evidence

| Class | Meaning |
| --- | --- |
| `exact-static` | counted from local files: bytes, characters, lines, items |
| `provider-reported` | a number the provider itself sent |
| `measured` | counted from local Agentyx observations |
| `unavailable` | not obtained; never shown as zero |
| `unknown` | not documented |
| `estimated` | reserved; Agentyx produces no estimates |

**Static bytes are not tokens.** Agentyx converts nothing.

The only provider-reported context value is the one Claude Code sends to `SessionStart` for a resumed
or forked session: the tokens its first request re-sends. It may include provider-owned context and
is not Agentyx's cost. Fresh-session ("cold-start") context is `unavailable`: there is no opt-in
probe in this release, because the reviewed documentation does not settle the usage fields and their
cache semantics for headless runs well enough to publish a number.

## Expected and installed

`audit` measures Skills twice, because they can differ:

- **Expected** is what `.agentyx.json` resolves to with this Agentyx version. It is the `skills` section
  and has the same meaning as in earlier releases.
- **Installed** is what is on disk now, in the `installed` section. If someone adds 10 KB to
  `.claude/skills/planning/SKILL.md`, only this section changes.

Each installed Skill has a status:

| Status | Meaning |
| --- | --- |
| `matching` | same content as expected |
| `modified` | edited since Agentyx wrote it |
| `outdated` | as Agentyx wrote it, but the expected content has changed; run `agentyx sync` |
| `differs` | different from expected, and nothing records who wrote it |
| `missing` | the lock says it was installed, but the file is gone |
| `not-installed` | expected and never installed |
| `stale` | managed, but no longer part of the configuration |
| `extra` | a Skill in the provider's directory that Agentyx does not own |
| `unreadable` | present but could not be read; its size is unknown, never zero |

Three totals answer three questions. Do not add them together:

- **On disk** counts each path once, even when two providers share it. Codex and Kimi Code both use
  `.agents/skills`.
- **Distinct content** counts identical copies once.
- **Per provider** is what that provider can find in its own directory, including Skills Agentyx does
  not own.

How much of this reaches a model is reported as unknown.

## Context budget

A budget is your own limit, in bytes, on static context. It is optional:

```json
{
  "packs": ["technical", "typescript"],
  "targets": ["claude", "codex"],
  "contextBudget": {
    "catalogBytes": 2000,
    "skillBodyBytes": 4000,
    "totalSkillBodyBytes": 20000,
    "residentInstructionBytes": 8192,
    "onExceeded": "fail"
  }
}
```

| Field | What it limits |
| --- | --- |
| `catalogBytes` | names and descriptions of all Skills together |
| `skillBodyBytes` | the body of any one Skill |
| `totalSkillBodyBytes` | all Skill bodies together |
| `residentInstructionBytes` | project instruction files the provider documents it loads at session start |
| `onExceeded` | `"warn"` (default) or `"fail"` |

Set at least one limit. Limits are whole numbers above zero, and a value equal to the limit is within
it. Skill limits are checked against the expected Skills once and against the installed ones for each
provider. Reference files are reported but do not count toward a body limit.

`agentyx audit` shows the result and always exits 0. `agentyx audit --check` is for CI:

| Result | `onExceeded: "warn"` | `onExceeded: "fail"` |
| --- | --- | --- |
| no budget, or within it | 0 | 0 |
| exceeded | 0 | **1** |
| unknown: a file could not be measured | 0 | 0, reported as unknown |

If what could be measured is already over the limit, the result is exceeded even when something else is
unknown. With `--json`, stdout is only the report, whatever the exit code. An invalid
`.agentyx.json` exits 2.

Agentyx suggests no default. Run `agentyx audit`, decide what is reasonable for the project and set the
limits slightly above it. The budget is not part of the lock, so changing it does not make a lock stale.

## Suggestions

```sh
agentyx optimize
agentyx optimize --json   # versioned report (schemaVersion 1)
```

`optimize` turns the same measurements into suggestions. It is read-only and offline, and it always exits
0 when the configuration is valid. Each suggestion has a stable `id` and `code`, the affected Skill, file
or pack, the evidence, a reason, an action and a confidence. `estimatedReduction` is static bytes and is
null when it cannot be calculated. Two suggestions can cover the same bytes, so do not add them up.

Besides the audit codes, it reports `context_budget_exceeded`, `repeated_section`,
`duplicate_verification_workflow`, `long_skill_description` (over 400 characters),
`progressive_disclosure_candidate` and `large_skill_body` (over 8 KiB), `redundant_pack`,
`stale_installed_skill` and `installed_skill_larger_than_expected`. The numeric thresholds are Agentyx
review prompts, not provider limits.

It never suggests removing a Skill because no use was observed on a provider that cannot show it, and it
says what it did not evaluate. Shared vocabulary is not overlap: only literally repeated text or the
same list of commands counts.

## Reference files

A Skill can keep detail that is needed only sometimes in Markdown files under `references/`, linked from
its `SKILL.md`. Agentyx installs them beside it, records each one in the lock and treats edits, drift
and removal as it does for `SKILL.md`. Two built-in Skills use them: `aria-patterns` and
`schema-migrations`.

All four providers document supporting files next to `SKILL.md`. Only Claude Code states plainly that they
load on demand, so whether an agent opens one stays unknown. A Skill must therefore be usable without its
references. Only regular `references/*.md` files are installed: no scripts, no other
types, no subdirectories and no symbolic links.

## JSON contract

Top level: `schemaVersion`, `agentyxVersion`, `project`, `providers`, `instructions`, `harness`,
`skills`, `installed`, `budget`, `mcp`, `overlaps`, `observations`, `measurements`,
`recommendations`. `installed`, `budget`, `skills.items[].references` and `overlaps[].removableBytes`
are new in 0.29; nothing older changed. `budget` is null when none is configured. Each recommendation
has a stable `code`, a `message` and `evidence` (`class`, `details`). Paths are project-relative.
Instruction text and Skill bodies are never included.

Codes: `large_resident_instructions`, `instructions_exceed_provider_limit`,
`skill_catalog_over_documented_budget`, `skill_description_over_provider_limit`,
`shared_instructions_not_loaded`, `repeated_instruction_block`, `substantial_text_overlap`,
`dormant_skill_candidate`, `dormant_mcp_candidate`, `packs_beyond_detection`.

The 8 KiB threshold behind `large_resident_instructions` is an Agentyx review prompt, not a provider
limit. Overlap findings are literal repeated text, never a claim about meaning.

## Deciding where guidance belongs

- A permanent repository invariant belongs in resident instructions.
- A specialized, conditional workflow is a good lazy Skill.
- More Skills are not automatically better, and neither are fewer.
- **No observed use is not the same as unused.** A dormant candidate needs a provider that can
  observe that use, installed observer hooks, a matching harness baseline and at least ten eligible
  sessions. Codex, Kimi Code and Qwen Code cannot show Skill use, so Agentyx never calls their Skills
  dormant.
- A pack detection did not recommend is not wrong.

Agentyx never rewrites `AGENTS.md`, `CLAUDE.md` or `QWEN.md`.

## Privacy

Nothing is uploaded or stored by `audit`. It reads the observation store (metadata only) and never
records prompts, responses, source, tool arguments or output, commands, MCP payloads, tokens or
provider session ids.
