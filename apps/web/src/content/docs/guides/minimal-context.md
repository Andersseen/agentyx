---
title: Keep context small
description: How to choose packs, find what adds context without helping, and stop it growing again.
group: Guides
order: 29
---

Every Skill adds a name and a description that a provider may list in each session. Its body costs
context only if the provider opens it. So the number of Skills and the length of their descriptions matter
in every session, and long bodies matter when a Skill is used.

## Start with one or two packs

Choose packs for work you do every week, not for work you might do.

```bash
npx @agentyx/cli recommend   # what this project's own files suggest
npx @agentyx/cli init
```

Add a pack when you notice an agent getting something wrong that the pack covers. If you need most of a
pack but not all of it, leave a Skill out:

```json
{
  "packs": ["technical", "testing"],
  "exclude": { "skills": ["e2e-testing"] },
  "targets": ["claude"]
}
```

## See what you have

```bash
npx @agentyx/cli audit
```

Look at three lines:

1. **Names and descriptions.** This is what can be listed in every session.
2. **Installed Skills.** If this is larger than expected, someone edited a file or left an old one behind.
3. **Project instructions.** `AGENTS.md` or `CLAUDE.md` is often larger than all Skill descriptions
   together.

Sizes are bytes, not tokens. A smaller number is not proof of a better or cheaper session.

## Ask for suggestions

```bash
npx @agentyx/cli optimize
```

Each suggestion names the file or pack, the reason and what you could do. Nothing is changed for you. Read
the confidence: "low" means it depends on your project.

## Put rare detail in references

If a local Skill is long because of a table or a list of special cases, move that part to
`references/<topic>.md` beside its `SKILL.md`, and link to it:

```md
For PostgreSQL locks, read [references/postgresql.md](references/postgresql.md).
```

Keep every rule the agent always needs in `SKILL.md`. An agent may never open the reference.

## Stop it growing again

Set limits a little above today's numbers, and check them in CI:

```json
{
  "packs": ["technical", "testing"],
  "targets": ["claude"],
  "contextBudget": { "catalogBytes": 1500, "skillBodyBytes": 4000, "onExceeded": "fail" }
}
```

```bash
pnpm exec agentyx audit --check
```

It exits 1 when a limit is exceeded and says which Skill, on which provider, went over.

## Do not remove a Skill only because it looks unused

Most providers cannot show whether a Skill was used. Agentyx then says "unobservable", which does not mean
"unused". Remove a Skill because its subject never comes up in your project.

See [Context audit](/docs/guides/context-audit) for every field and status.
