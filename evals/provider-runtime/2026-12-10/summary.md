# Provider runtime evidence — 2026-12-10

Agentyx `0.28.1` (`a9b4f28`, packed). Harness version 1 ([protocol](../README.md)). Cell-by-cell
results: [matrix.md](matrix.md). Raw records: `codex.json`, `claude.json`, `kimi.json`, `qwen.json`,
and the provider-reported context pairs `claude-context.json` and `codex-context.json`. No prompt,
response, tool argument, credential or home path is stored. The user's provider config files hashed
identically before and after every run (`userConfigChanged: []`), so no trust or setting was
persisted.

This is **provider runtime** evidence. It does not show whether agents produce better work. See
the [1.0 value decision](../../../docs/roadmap/decision-1.0-value-proposition.md).

## Results by provider

**Codex 0.175.0**: Skills verified through use. Codex's own `skills/list` (app-server, no model
call) lists all 11 Agentyx Skills at `scope: repo, enabled`. On the relevant task it opened 5
Skill bodies, including `agentyx-project-context`. It ran the configured `npm run verify:ledger`,
fixed the bug by changing `data/kinds.json` and running codegen rather than hand-editing the
generated file, and left the tests passing. On the irrelevant question it opened no Skill. Project
`.codex/` configuration (MCP, hooks, agents) **did not load**: Codex printed "Untrusted
project-local configuration is disabled" and asked for `codex exec --trust`, which persists trust.
The per-invocation `-c projects.<path>.trust_level` override was ignored by this version. Trust was
not persisted, so Codex MCP, hooks and agent invocation stay `unknown`. On the MCP prompts Codex
worked around the missing servers: it called context7 with `curl` and drove Playwright from
Python, and its answers were correct. That is why a correct answer is never MCP evidence here.
The harness records 0 MCP calls.

**Claude Code 2.1.337**: verified at every level that was tested. The init event lists all 11
Skills and `agentyx-reviewer`. On the relevant task Claude invoked the `agentyx-project-context`
Skill through its `Skill` tool, ran the configured command, regenerated instead of hand-editing,
and left the tests passing. The irrelevant question opened no Skill. An explicit delegation invoked
`agentyx-reviewer`. Hooks ran in every Agentyx session (8 `session-start`, 8 `session-end`).
PostToolUse recorded `mcp-used` for both MCP servers. Every record had only schema keys. A session
with an unwritable observation store completed normally. MCP trust in `-p` mode: both project
servers **connected without any approval**, but the first tool call was refused until the tools
were allowed for that one invocation (`--settings enabledMcpjsonServers` plus `--allowedTools`,
not persisted). With that, context7 (HTTP) and Playwright (stdio) each returned a correct result.

**Kimi Code 2.9.1**: discovery verified; everything that needs a model is **unavailable**.
`kimi acp` lists all 11 Skills as `skill:<name>` commands, and agent-profile resolution names
`agentyx-reviewer`. Neither needs a model call. Every model turn failed with `quota_exhausted`:
the account's monthly plan limit is used up. Agentyx installs no Kimi project hooks (user-level
only), so the hook rows are `unsupported`. MCP is unavailable. The November finding that Kimi
headless mode exposes no MCP tools was not re-tested.

**Qwen Code 0.29.8**: discovery verified; everything that needs a model is **unavailable**. The
init event lists all 11 Skills as slash commands, `agentyx-reviewer` as an agent, and both MCP
servers (status `disconnected`). Qwen **refused to load the project hooks** ("not approved for
this folder; run qwen interactively here to review them"). That is its documented trust gate, and
it was not bypassed. Every model turn failed with `403 Access to model denied` for each configured
model (`qwen3.8-max`, `qwen3.7-plus`, `qwen3.8-flash`): the configured key's account is not
entitled to them. Qwen Skill activation, hooks at runtime and MCP tool use remain unverified.

## Provider-reported context

Each run is a one-turn irrelevant question with and without the Agentyx ledger configuration
(11 Skills, one agent, hooks), 4 repetitions each, alternating order. Numbers are
provider-reported totals and include the provider's own system context. Nothing was derived from
bytes.

| Provider | Field | With Agentyx | Without | Reading |
| --- | --- | --- | --- | --- |
| Codex 0.175.0 | `input_tokens` (turn) | 26,448 – 26,466 | 25,982 – 25,990 | stable **+458 to +484** for this configuration: a resident cost, not a saving |
| Claude Code 2.1.337 | input + cache creation + cache read | 33,842 – 36,574 | 36,018 – 36,021 | not distinguishable from run-to-run variation (about 2.7k) |
| Kimi Code, Qwen Code | — | unavailable | unavailable | no model turn |

The Codex difference measures this configuration only, in an untrusted project, so it reflects
mostly the Skill catalog. It is not a general Agentyx cost, and nothing here shows a context or
token saving.

## Observation gap found

Claude opened `agentyx-project-context` through its `Skill` tool, yet no `skill-used` record was
written. The observer only records Skill names from the built-in catalog
(`builtInSkillNames`), and the generated project-context Skill is not in it. Doctor's utilization
lists only pack-contributed capabilities, so the project-context Skill is never reported as unused.
This is a coverage gap, not a false result. It is documented in
[compatibility](../../../docs/compatibility.md) and not changed here.

## What changed since November (historical, not replaced)

The [November closeout](../../../docs/pilots/2026-11-closeout.md) recorded Skill discovery for Codex
0.170.0, Kimi 2.6.3 and Claude 2.1.327, plus Claude MCP calls. It had no Qwen result. This run is
the first current-version record. It adds Qwen discovery, Skill body activation for Codex and
Claude, Claude hook and agent runtime evidence, and Codex's current trust behavior.

## Blockers to completing the matrix

- **Kimi:** the monthly quota is exhausted. Rerun `run.mjs --provider kimi` after the account's
  quota resets.
- **Qwen:** the configured key returns 403 for every configured model. Rerun after the account
  owner restores model access (for example through `/auth` in `qwen`).
- **Codex MCP, hooks and agents:** they need persisted project trust (`codex exec --trust`, or an
  interactive trust prompt). That is a user decision, and the harness does not make it.
