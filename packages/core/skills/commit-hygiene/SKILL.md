---
name: commit-hygiene
description: One reviewable change per commit with a useful message. Use when committing or tidying local history.
---

# Commit hygiene

- **Look first:** `git status` and `git diff --staged`. Stage named files or hunks rather than
  everything, and leave unrelated changes out.
- **One logical change per commit,** with the build passing. Put formatting, renames and moves in
  their own commits.
- **Message:** follow the repository's format. The subject says what the commit does, in about 50 to
  70 characters. The body explains why, what was rejected and what may surprise a reader.
- **Keep out** secrets, dependencies, build output not tracked by convention, and editor files. A
  committed secret must be revoked; deleting it later is not enough.
- **Tidy before sharing.** Reorder or squash local commits freely. Do not rewrite commits others may
  have pulled.
- Do not skip hooks to get a commit through; fix what they report.

Finish by reading the commit as a reviewer would: `git show --stat`, then the diff.
