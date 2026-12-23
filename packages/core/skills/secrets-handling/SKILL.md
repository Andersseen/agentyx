---
name: secrets-handling
description: Keep credentials out of source, logs and client bundles. Use when code or configuration touches keys, tokens or passwords.
---

# Secrets handling

- Load credentials from the environment or a secret manager. Commit an example file with
  placeholders, and check that the real file is ignored.
- Anything shipped to a browser or mobile app is public, including values substituted at build time.
  Only publishable identifiers belong there.
- Redact credentials in logs, errors, crash reports and command output. Do not pass them as
  command-line arguments, which other processes and shell history can see.
- Do not print or paste a secret to check that it is set; test that it is non-empty.
- Run secret scanning before commit and in CI.

## If one leaked

A secret that reached a commit, log, ticket or chat is compromised, even if it is removed right
away. Tell the owner, **revoke or rotate it first**, check for use, then clean up. Rewriting history
does not undo exposure.
