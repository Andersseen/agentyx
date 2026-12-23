---
name: parallel-work
description: Split non-overlapping tasks safely. Use when considering running independent pieces of work at the same time.
---

# Parallel work

Run tasks at the same time only when none needs another's result and no two edit the same files,
schema, lockfile or generated output. Otherwise do them in order.

- Fix shared contracts, such as types or interfaces, before splitting.
- Give each task its files, inputs, expected output and its own check.
- Integrate one result at a time: review it, reconcile conflicts, then run the shared checks on the
  combined state. Separate green results do not prove the combination.
- Whoever split the work owns the final result.
