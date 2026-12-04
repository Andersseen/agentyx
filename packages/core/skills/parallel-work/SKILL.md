---
name: parallel-work
description: Split non-overlapping tasks safely. Use when considering running independent pieces of work at the same time.
---

# Parallel work

Use parallel work only for independent tasks with clear boundaries.

Define each task's files, inputs, expected output, and verification. Avoid parallel edits to the
same files or closely coupled behavior. Integrate deliberately: review outputs, reconcile conflicts,
run the shared checks, and keep the parent agent responsible for the final result.
