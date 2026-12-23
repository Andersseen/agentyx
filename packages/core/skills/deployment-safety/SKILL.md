---
name: deployment-safety
description: Small releases with a tested way back. Use when planning a rollout, feature flag, migration deploy or rollback.
---

# Deployment safety

## Before

- Know the way back and how long it takes. Try it before relying on it.
- Keep old and new versions compatible, since they run together: additive schema and message changes
  first, removals in a later release.
- Write the abort criteria down: which metric, what threshold, over what window.

## During

- Release small changes, and send a small share of traffic first. Compare the new version with the
  old one over the same period, and wait long enough to see real use.
- Ship risky behavior behind a flag so that disabling it needs no deployment. Test both states, and
  remove the flag afterwards.
- If a criterion is crossed, roll back first and investigate later.

## After

Check error rate, latency and one business metric, not only that the deployment succeeded. Exercise
the main journey in production.

A rollback does not undo data already written or messages already sent. For those, prepare a forward
fix or a repair.
