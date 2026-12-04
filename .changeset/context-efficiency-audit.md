---
"@agentyx/core": minor
"@agentyx/adapters": minor
"@agentyx/cli": minor
---

Add `agentyx audit` (and `--json`, schema version 1): a read-only, offline view of the harness's
context footprint — project instructions, Skill catalog against lazy bodies, MCP surface, documented
provider loading behavior, observations and evidence-backed recommendations. `agentyx report` gains a
matching Context efficiency section. Doctor now labels the provider-reported context size as what it
is: a resumed-session value.

Built-in catalog: `context-efficient-development` and `focused-verification` are merged away;
`efficiency` now contributes `concise-output`, `targeted-exploration` and the shared `verification`
Skill. Most Skill descriptions now say when to load the Skill.

**Migration:** remove either old name from `exclude.skills` or `localPacks` (they now fail as
unknown), then run `agentyx sync` to delete the stale installed files and update the lock.
