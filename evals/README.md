# Agentyx Skill evaluations

This suite is the provider-neutral semantic check for whether selected packs contribute their
expected Skills. It does not execute agents or measure behavior.

`pnpm eval:skills` validates that every scenario is well formed and that its expected Skills are
actually contributed by the selected packs. The prompts and expected behaviours are intentionally
data, so the same suite can later be executed against Codex, Claude Code, Kimi Code, or a human
review without putting provider calls in `@agentyx/core`.

A scenario may also list `excludedSkills`: Skills its packs must *not* contribute. These are
negative controls that keep responsibilities separate, for example a product-form scenario that must
not receive `creative-web` Skills. Passing proves pack/Skill selection only, never design quality.

When a Skill changes materially, add or update a scenario. The separate measured benchmark is
documented in [behavior/README.md](behavior/README.md). The semantic suite remains provider-free.

[skill-relevance](skill-relevance/README.md) holds human judgement about which Skills a request deserves,
for every built-in Skill, and an optional runner that compares a provider with it.
`pnpm eval:skills` validates the fixtures only.

Provider runtime evidence (what current provider CLIs discover, open and use) is separate again:
see [provider-runtime](provider-runtime/README.md).
