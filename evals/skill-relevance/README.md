# Skill relevance

Does an agent open the right Skills for a request, and leave the others closed? This directory holds the
reference answers and an optional runner that compares a real provider with them.

## Five kinds of evidence

They answer different questions. None of them can stand in for another.

| Evidence | Source | What it can show |
| --- | --- | --- |
| Static catalog validation | `pnpm eval:skills`, unit tests | Skills exist, and fixtures are complete and consistent |
| Human-authored relevance | `fixtures.json` | What one reviewer thinks a request deserves |
| Provider discovery | [`../provider-runtime`](../provider-runtime/README.md) | The provider lists a Skill in a session |
| Observed activation | `run.mjs` here, with a signed-in provider | The provider opened a Skill for a prompt |
| Measured task outcome | [`../behavior`](../behavior/README.md) | The finished work passes hidden checks |

`pnpm eval:skills` runs no provider. Its success says nothing about what a provider does.

## Fixtures

`fixtures.json` covers every built-in Skill with two prompts that should activate it and one that should
not. A negative prompt names the Skill that fits better in `instead`, or null. Seventeen more scenarios are
ambiguous, need several Skills, or need none. Each lists `relevant`, `acceptable` and `irrelevant` Skills.

Prompts describe a goal in ordinary words and never name a Skill. A new built-in Skill without fixtures
fails validation.

## Running a provider

This is manual, needs a signed-in CLI and spends its quota. It never runs in CI.

```sh
pnpm build
C=$(mktemp -d) && for p in core adapters cli; do (cd packages/$p && pnpm pack --pack-destination "$C/tgz"); done
(cd "$C" && echo '{"private":true}' > package.json && npm install ./tgz/*.tgz)
node evals/skill-relevance/run.mjs --provider claude --candidate "$C" --work "$(mktemp -d)" \
  --out evals/skill-relevance/results/<date> --kinds overlap,ambiguous,none --repeat 3
```

All packs are installed unless `--packs` limits them, so the provider chooses from the full catalog. Runs
are read-only: no edits, no persisted trust, no bypassed approvals. Leave out `--kinds` to run all 230
prompts, or choose with `--cases`.

Each run records opened, relevant, unnecessary, missed and unjudged Skills, Skill and reference reads,
the provider's own token fields, duration, and whether the turn completed. Answers and prompts are
not stored. Totals always come with their denominators.

Limits:

- `completed` means the provider answered. It does not mean the answer was good.
- An activation nobody judged is `unjudged`, not an error.
- A read is a visible tool call. A provider that loads a Skill without one looks like a miss.
- A blocked run leaves every total. A missing CLI is recorded as `blocked`.

## Results

- [2026-12-23](results/2026-12-23): **blocked for all four providers.** Codex, Claude Code, Kimi Code and
  Qwen Code were not installed on the machine that prepared 0.29. There is no activation evidence for
  this release.
