---
name: ci-pipelines
description: Fast, reproducible, trusted CI. Use when creating or changing build, test or release workflows.
---

# Continuous integration

- **Cheapest first:** format, lint and types, then unit tests, then integration and end to end. Run
  independent jobs in parallel and cancel superseded runs.
- **Reproducible:** pinned tool versions, frozen lockfile install, the same commands developers run
  locally.
- **Caches** are keyed by the lockfile and platform, and the build is still correct without them.
- **Trust boundary:** give the job token the least permission. Pin third-party actions to a commit.
  Never expose secrets to, or run with write access on, code from untrusted forks, and do not
  interpolate titles or branch names into shell commands.
- **Release jobs** build once and promote the same artifact, and cannot run twice at the same time.
- **Required checks** protect correctness and security; keep advisory ones non-blocking. A skipped
  required job must not count as a pass.
- Fix or revert a broken main branch before other work.

Verify a workflow change on a branch: see it pass, then break something on purpose and see it fail.
