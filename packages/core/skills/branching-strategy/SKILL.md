---
name: branching-strategy
description: Short-lived branches and continuous integration. Use when deciding how to branch, merge, rebase or gate unfinished work.
---

# Branching strategy

Follow the repository's existing convention first; consistency matters more than which one.

- **Short branches:** hours or days, cut from the current main branch. Split work that will take
  longer.
- **Integrate often.** Update from main regularly, and rerun the checks after resolving conflicts: a
  clean merge can still be broken.
- **Unfinished work** merges behind a flag that is off, with a plan to remove the flag.
- **Rebase or merge:** rebase only commits nobody else has based work on; merge shared branches. If
  a published personal branch must be rewritten, use `--force-with-lease`, never a plain force push.
- **Protect main:** review and passing checks required, always releasable.
- **Releases:** tag from main. Create a release branch only to support an older version, and apply
  fixes to main first, then to the branch.
- **Conflicts:** understand both sides before choosing. Do not resolve by discarding someone's
  change.

Delete a branch once it is merged.
