---
"@agentyx/core": minor
"@agentyx/adapters": minor
"@agentyx/cli": minor
---

Contract hardening before 1.0. See `docs/stability.md` for what 1.0 will freeze.

- **Changed exit codes.** 1 now only means that a check failed (`doctor`, `audit --check`). Bad usage, invalid configuration and refusals such as an install conflict exit 2; they used to exit 1. Scripts that test for nonzero need no change. Scripts that compare with 1 do.
- **Changed `--json` failures.** stderr now carries one JSON document with a stable `error.code` instead of plain text. stdout stays empty, as before.
- Every `--json` document has a `schemaVersion`. Existing fields keep their meaning.
- `pack list`, `skill list`, `mcp list`, `target list` and `source list` accept `--json`, as the CLI reference already said.
- Commands run by generated hooks never return a failing exit code, and `hook observe` ignores arguments it does not know, so a hook written by another release cannot disturb a session.
- The CLI reference lists every error code. It named two that no command returns.
- The JavaScript API of the three packages is documented as not covered by semantic versioning.
