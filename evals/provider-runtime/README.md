# Provider runtime evidence

This harness answers one question per provider: **what does the current CLI actually do with what
Agentyx writes?** It is manual evidence collection. It never runs in CI: it needs signed-in provider
CLIs and spends their quota. Its parsers and classifier are pure functions with deterministic
tests in [`test/`](test), and those tests do run in CI.

It is not a behavioral benchmark and says nothing about whether agents produce better work. See
[the 1.0 value decision](../../docs/roadmap/decision-1.0-value-proposition.md).

## Evidence ladder

Each level is recorded separately and never inferred from another:

1. **Definition** — Agentyx has an adapter definition for the capability.
2. **Generated** — `agentyx sync` wrote the provider file.
3. **Valid** — the file parses (JSON, TOML, `SKILL.md` frontmatter) and has the expected shape.
4. **Discovered** — the provider lists the capability in a fresh session. A structured list in the
   provider's own init event counts. A name the model types in an answer is weaker and is labelled
   as such.
5. **Activated** — the provider opened a Skill body (its Skill tool, or a read of that `SKILL.md`),
   connected an MCP server, or loaded a hook.
6. **Used** — a tool call returned, a configured command ran, or a hook recorded an event.

A generated `SKILL.md` proves level 2 only. A model "following" an instruction proves no level
unless the tool stream shows that the Skill was opened. Style is never evidence.

## Fixtures and probes

Two fixtures are created fresh in a scratch directory outside the checkout for **every** probe.
Each fixture is a new Git repository. The packed Agentyx candidate is linked in as `node_modules`,
so the hook command, which requires the project-local `@agentyx/cli`, resolves exactly the build under test.

- **ledger**: a small Node project with a refund bug whose root cause is a generated table. The
  repository itself (no AGENTS.md, no header comment) does not state the constraint ("never
  hand-edit `src/generated/`; change `data/kinds.json` and run `npm run codegen`") or the project
  command (`npm run verify:ledger`). Only the Agentyx project-context Skill states them. Packs are
  `agentic` and `efficiency`, with the `agentyx-reviewer` agent enabled.
- **docs**: an empty project with `angular`, `testing` and `efficiency` and `playwright` enabled.
  It provides `context7` over HTTP and `playwright` over stdio.

| Probe | What it shows | Prompt names the capability? |
| --- | --- | --- |
| `discovery` | Skills and agents the provider lists | asks for a list; names nothing |
| `relevant-task` | Skill body opened; project command run; constraint respected; tests pass | no |
| `negative-control` | no Skill opened on an irrelevant question | no |
| `negative-control-baseline` | same question without Agentyx, for provider-reported context | no |
| `agent-explicit` | agent invocation on explicit request | yes (explicit invocation) |
| `hook-fail-open` | session completes when the observation store cannot be written | no |
| `mcp-http`, `mcp-stdio` | server listed, connected, one benign tool call | yes (explicit tool use) |

If an MCP probe has no successful call under the provider's normal behavior, it is repeated once
with a **per-invocation** approval. That approval is a command-line flag that is not persisted:
Claude `--settings` with `enabledMcpjsonServers` plus `--allowedTools`; Codex a `-c` project trust
override; Qwen `--allowed-tools`. Both attempts are recorded, and the cell names the trust mode the
call needed. The harness never uses `codex exec --trust` (persists), `--dangerously-*`, YOLO or
bypass modes. It hashes the user's provider config files before and after a run and records any
change (`userConfigChanged`).

## What is recorded

Only sanitized, derived values: provider and version, exit status, the model id the provider
reports, which **Agentyx-owned** names appeared in a structured list or answer, which Agentyx Skills
were opened, whether the configured command ran, whether the protected file was hand-edited,
whether the fixture's tests pass, MCP call counts and whether the answer matched, observation
record counts, and numeric provider-reported token fields. No prompt, response text, tool argument,
file content, home path or credential is written. Provider errors are reduced to a class
(`model-access-denied`, `quota-or-usage-limit`, `authentication`).

`--raw-dir` keeps raw streams for debugging. It must point outside the checkout, and raw streams
are never committed.

## Running

```sh
pnpm build
C=$(mktemp -d) && for p in core adapters cli; do (cd packages/$p && pnpm pack --pack-destination "$C/tgz"); done
(cd "$C" && echo '{"private":true}' > package.json && npm install ./tgz/*.tgz)
node evals/provider-runtime/run.mjs --provider claude --candidate "$C" --work "$(mktemp -d)" \
  --out evals/provider-runtime/<date>
# provider-reported context, repeated with alternating order:
node evals/provider-runtime/run.mjs --provider claude --candidate "$C" --work "$(mktemp -d)" \
  --out evals/provider-runtime/<date> --probes negative-control,negative-control-baseline \
  --repeat 4 --label context
node evals/provider-runtime/matrix.mjs --dir evals/provider-runtime/<date>
```

`metadata.json` in the result directory records versions, authentication class, blockers and any
classification context. One example is a provider whose hooks require persisted review, which the
harness does not grant. `matrix.mjs --check` fails if `matrix.md` was edited by hand.

## Results

- [2026-12-10](2026-12-10/matrix.md): Agentyx 0.28.1.
