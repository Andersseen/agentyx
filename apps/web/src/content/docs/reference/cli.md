---
title: CLI reference
description: Every agentyx command, what it reads, what it writes, and how it exits.
group: Reference
order: 23
---

Run any command through `npx @agentyx/cli <command>` or `pnpm dlx @agentyx/cli <command>`, or install `@agentyx/cli` as a dev
dependency and use `agentyx <command>`. Every command accepts `--help`.

Agentyx writes UTF-8 files inside the directory or project config file a target owns, plus
`.agentyx.lock.json` at the project root, and nothing else — no shell commands, no network, no
`$HOME`.

## Reading commands

These never write anything.

| Command | Purpose |
| --- | --- |
| `resolve [packs...]` | Resolve the pack and capability composition for this project. |
| `recommend` | Suggest packs and optional capabilities from this project's own files. |
| `doctor` | Inspect configuration, resolution, targets, installability and observed activity. |
| `audit` | Show the static context footprint, expected and installed, and check a budget. |
| `optimize` | Suggest ways to reduce static context, with evidence for each. |
| `graph` | Show this project's declared architectural relationships. |
| `pack list` / `pack show <name>` | Inspect capability packs. |
| `skill list` / `skill show <name>` | Inspect the Skills Agentyx ships with. |
| `mcp list` / `mcp show <name>` | Inspect MCP servers Agentyx ships with. |
| `target list` / `target show <id>` | Inspect the agents Agentyx can install into. |
| `source inspect <name>` | Validate a pinned local checkout of a trusted external source. |

`resolve --explain` adds the reason each capability is present. `--json` on any of these prints JSON
and nothing else.

`resolve` prints identifiers only, never Skill contents.

`audit` and `optimize` call no model and start no process. See [Context audit](/docs/guides/context-audit).

## Serving Skills

`mcp serve --pack <name>` offers the Skills of the named packs to an MCP client over stdio, for one session
and without writing anything. `--tools` replaces the MCP Skills extension with two tools. It is
experimental: see [Skills for one session](/docs/guides/skills-over-mcp).

## Writing commands

| Command | Purpose |
| --- | --- |
| `init` | Create `.agentyx.json` for this project. |
| `configure` | Edit an existing desired configuration. |
| `sync` | Make installed provider state match `.agentyx.json`. |
| `install [packs...]` | Install resolved Skills, agents, MCP servers and hooks into each target. |
| `uninstall` | Remove what Agentyx installed into this project. |
| `report` | Write a self-contained HTML report of this project's harness. |

`init` without `--install` only writes `.agentyx.json` and tells you the install command to run.
`configure --sync` applies the change afterwards and keeps the new `.agentyx.json` whatever happens
to the sync.

Useful flags:

```text
--dry-run          report the planned changes without writing anything
--json             print machine-readable JSON only
--force            overwrite unmanaged or drifted destinations
--prune            remove managed files that are no longer wanted
--target <id>      install into this target instead of the configured ones; repeatable
--enable <id>      enable an optional capability for this run; repeatable
--frozen           restore only what the reviewed lock already owns
--locked           compare against the lock's recorded resolution snapshot
--check            doctor: exit 1 on warnings or errors
                   audit: exit 1 when a contextBudget set to "fail" is exceeded
```

`sync` prunes by default; `install` does not unless `--prune` is given.

## The hidden observer

`agentyx hook observe --provider <id>` is what the generated hooks run. It reads the provider's hook
JSON on stdin, keeps a few metadata fields, appends them to `<git dir>/agentyx/usage-v2.jsonl` and
prints nothing. It exits 0 whatever happens, so it can never break a session, and it records nothing
outside a Git checkout.

It never stores prompts, tool arguments or output, commands, file names or secrets.

## Exit behavior

| Exit | Meaning |
| --- | --- |
| 0 | The command did what was asked. |
| 1 | A check ran and does not hold. Only `doctor` and `audit --check` return it. |
| 2 | The command could not do what was asked: bad usage, invalid configuration, or a refusal. |

| Situation | Exit |
| --- | --- |
| Successful command; healthy `doctor`; `doctor` with warnings | 0 |
| `doctor` with errors; `doctor --locked` with a mismatch | 1 |
| `doctor --check` with warnings or errors | 1 |
| `audit`, whatever it finds; `optimize`, whatever it suggests | 0 |
| `audit --check` with `contextBudget` exceeded and `onExceeded: "fail"` | 1 |
| `audit --check` with no budget, `onExceeded: "warn"`, or an unknown result | 0 |
| Unknown command, flag, target or capability; missing or invalid `.agentyx.json` | 2 |
| `sync` / `install` conflict on an unmanaged or edited destination | 2, nothing written |
| `stale_install_plan` — a destination changed after planning | 2, nothing at those paths written |
| `incomplete_install` — a write failed after earlier changes | 2, earlier changes stay, lock not committed |

Every refusal prints a readable message on **stderr**. A stack trace means a bug worth reporting.

## JSON output

`--json` prints one object with a `schemaVersion` on stdout and nothing else. When the command fails,
stdout stays empty and stderr carries one error document:

```json
{
  "schemaVersion": 1,
  "error": { "code": "unknown_pack", "message": "Unknown pack \"nope\". Known packs: …" }
}
```

New fields can appear in a minor release, so ignore what you do not know. The full promise is in
[`docs/stability.md`](https://github.com/Andersseen/agentyx/blob/main/docs/stability.md).

## Error codes

`error.code` is stable; the message is not. `usage_error` is a command line Agentyx could not parse, and
`internal_error` is a bug.

| Area | Codes |
| --- | --- |
| Command line | `config_mutation_capability_unavailable`, `config_mutation_contradictory_exclusion`, `configure_cancelled`, `configure_config_not_found`, `configure_confirmation_required`, `configure_sync_failed`, `doctor_hook_locked_conflict`, `doctor_quiet_conflict`, `init_cancelled`, `init_install_failed`, `init_pack_required`, `init_targets_required`, `install_cancelled`, `install_scope_conflict`, `internal_error`, `invalid_capability_selector`, `manual_install_empty`, `manual_install_with_packs`, `project_graph_not_configured`, `project_graph_output_error`, `report_output_exists`, `report_output_path_invalid`, `report_write_failed`, `usage_error` |
| Configuration and selection | `agentyx_config_exists`, `agentyx_config_invalid`, `agentyx_config_not_found`, `agentyx_config_parse_error`, `circular_pack_dependency`, `contradictory_capability_selection`, `duplicate_adapter`, `duplicate_agent`, `duplicate_hook`, `duplicate_mcp_server`, `duplicate_pack`, `duplicate_skill`, `duplicate_tool`, `duplicate_trusted_source`, `invalid_adapter_configuration`, `invalid_agent`, `invalid_hook`, `invalid_mcp_server`, `invalid_skill`, `invalid_tool`, `local_skill_directory_error`, `missing_install_targets`, `project_context_path_error`, `trusted_source_load_error`, `unknown_adapter`, `unknown_agent`, `unknown_enabled_capability`, `unknown_excluded_capability`, `unknown_hook`, `unknown_mcp_server`, `unknown_pack`, `unknown_skill`, `unknown_tool`, `unknown_trusted_source` |
| Lock and frozen mode | `agentyx_manifest_invalid`, `agentyx_manifest_parse_error`, `frozen_installation_change_required`, `frozen_lock_legacy`, `frozen_lock_missing`, `frozen_mode_conflict`, `frozen_project_unavailable`, `frozen_resolution_mismatch`, `frozen_resolution_missing`, `frozen_restore_not_owned`, `frozen_stale_ownership`, `legacy_lock_missing`, `legacy_lock_requires_migration`, `lock_migration_not_needed`, `lock_migration_requires_full_project` |
| Planning and installation | `incomplete_install`, `install_conflict`, `install_path_escape`, `nothing_installed`, `provider_config_parse_error`, `shared_install_conflict`, `stale_install_plan`, `target_not_installed`, `unsupported_mcp_env_reference`, `unsupported_mcp_transport` |

Diagnostics inside a `doctor`, `audit` or `optimize` result have codes of their own, such as
`hook_runtime_unavailable`. They are findings, not failures.
