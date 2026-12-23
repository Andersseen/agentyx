---
name: worktree-workflow
description: Git worktrees for isolated parallel work. Use when work needs a separate checkout; skip for ordinary branch changes.
---

# Worktree workflow

- Check `git status` and `git worktree list` first. Uncommitted changes do not follow into a new
  worktree.
- Create it outside the current checkout with a name and branch tied to the task: `git worktree add
  ../<repo>-<task> -b <branch> <base>`. A branch can be checked out in only one worktree.
- Install dependencies there. Ignored files such as local environment files are not copied, and
  servers in two worktrees need different ports.
- Remove it with `git worktree remove` only after its commits are merged or pushed. If Git refuses
  because of changes, inspect them; do not add `--force`. Never clean up a worktree you did not
  create.
