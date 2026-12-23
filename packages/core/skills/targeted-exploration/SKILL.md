---
name: targeted-exploration
description: Explore by search, relevant ranges and module ownership. Use when orienting in a codebase or locating where a change belongs.
---

# Targeted exploration

1. Search for the most specific string you have: an error message, command, symbol, route or
   setting. Prefer structural or code-aware search when available.
2. List matching files before printing matches. Exclude dependencies, build output, lockfiles and
   snapshots.
3. Read the relevant symbol or range, then its callers or tests. Open the whole file when the range
   does not show ownership or invariants.
4. Follow the data one step at a time instead of reading a directory.

Stop when you can name the owning module, the current behavior, the likely change and the check that
will verify it. If two searches in a row add nothing, change the question. If nothing matches, say
what you searched before concluding that it does not exist.
