# Compatibility contract for 1.0

What a project, a script or a CI job may rely on, and what it may not. Until 1.0 is published this is the
contract being frozen: a release can still change it, and says so in its changelog. From 1.0 on, an
incompatible change to anything under [Stable](#stable) needs a major version.

## Stable

| Contract | Where it is defined |
| --- | --- |
| `.agentyx.json` fields, defaults and meaning | [JSON Schema](../packages/core/schema/agentyx.schema.json) |
| `.agentyx.lock.json` format and migration | [reproducibility](reproducibility.md) |
| Command names, documented flags and what each command writes | [CLI reference](../apps/web/src/content/docs/reference/cli.md) |
| Exit codes | [below](#exit-codes) |
| `--json` documents, including the error document | [below](#json-output) |
| Error and diagnostic codes | [below](#codes) |
| The command lines generated hooks run | [below](#generated-hooks) |
| Built-in pack, Skill, MCP server, tool, hook and agent identifiers | `pack list`, `skill list`, … |
| Install locations per provider | [compatibility](compatibility.md) |

## Not stable

- **The JavaScript API of `@agentyx/core`, `@agentyx/adapters` and `@agentyx/cli`.** The three packages
  are published because the CLI is built from them. Their exports, including the `AgentAdapter`
  interface, can change in any release. Pin an exact version if you import them. The one exception is
  `@agentyx/core/schema/agentyx.schema.json`.
- Text output: wording, layout and order. Scripts should use `--json`, exit codes and codes.
- `agentyx mcp serve`, which is experimental and follows an MCP extension that is still in beta. Its exit
  codes for a refused start do follow the table below.
- The HTML report's markup, and the observation file inside the Git directory.
- What a provider does with the files. Agentyx controls what it writes, not how a model acts on it; see
  [the value decision](roadmap/decision-1.0-value-proposition.md).

## Exit codes

| Code | Meaning | Examples |
| --- | --- | --- |
| 0 | The command did what was asked | success; `doctor` with warnings; `audit` without `--check` |
| 1 | A check ran, and it does not hold | `doctor` with errors; `doctor --check` with warnings; `doctor --locked` mismatch; `audit --check` over a failing budget |
| 2 | The command could not do what was asked | unknown flag, pack or target; missing or invalid `.agentyx.json`; install conflict; refused `install --frozen` |

Only `doctor` and `audit --check` return 1. An invalid configuration is a *finding* for `doctor`, whose job
is to report it, and a *failure* for everything else.

Commands that providers run are the exception: see [generated hooks](#generated-hooks).

## JSON output

- A successful `--json` command prints one JSON object on stdout and nothing else.
- Every document has `schemaVersion`. Each command's document is versioned on its own; all are at 1.
- A failed `--json` command leaves stdout empty and prints one error document on stderr:

  ```json
  {
    "schemaVersion": 1,
    "error": { "code": "unknown_pack", "message": "Unknown pack \"nope\". Known packs: …" }
  }
  ```

  `code` is stable; `message` is for people. A package manager that wraps the command may add its own
  lines to stderr; call the binary directly when parsing it.
- A minor release may add fields, and new values where a list of codes or kinds is open. Consumers must
  ignore what they do not know. Removing a field, or changing its type or meaning, raises
  `schemaVersion` and needs a major version.

## Codes

Error codes come from failures (`error.code`). Diagnostic codes come from `doctor`, `audit` and `optimize`
results. Both are stable: one is never reused for another meaning, and removing one needs a major
version. New ones can appear in a minor. The [CLI reference](../apps/web/src/content/docs/reference/cli.md#error-codes)
lists every error code. Two are not domain failures: `usage_error` for a command line that cannot be
parsed, and `internal_error` for a bug.

## Generated hooks

`sync` writes these command lines into provider files, where they stay until the next `sync`:

```text
agentyx doctor --hook
agentyx hook observe --provider <id>
```

A newer CLI must keep accepting every line an earlier release wrote. They exit 0 even when they fail,
because a provider reads a hook's exit code and 2 can block what the user is doing. `hook observe` also
prints nothing and ignores arguments it does not know.

## Configuration

- Unknown fields are errors, so a configuration that uses a new field needs a CLI that knows it. Adding an
  optional field is a minor change. Removing one, or changing a default, needs a major version.
- `exclude` is typed by kind and `enable` is a flat list. That is safe because identifiers are unique
  across optional MCP servers, tools, hooks and agents, which a test enforces for the built-in ones.

## Lock

- The lock carries `version`. A CLI refuses a version it does not know instead of guessing.
- Entries are strict: adding a field or an entry kind needs a new lock version.
- Every CLI from 1.0 on reads versions 1 and 2. Writing over a version-1 lock requires the reviewed
  `install --migrate-lock`.

## Built-in content

Corrections to a Skill are patches. A new requirement in a Skill's workflow, or a new Skill in a pack, is a
minor. Removing or renaming an identifier needs a major version. Any content change shows up as a
difference under `--locked` and `--frozen` until the next reviewed `sync`.

## Not guaranteed

Installation is not crash-atomic, and concurrent runs in one project are not supported. What happens after
a partial failure, and how to recover, is in
[compatibility](compatibility.md#plan-freshness-partial-application-and-recovery).
