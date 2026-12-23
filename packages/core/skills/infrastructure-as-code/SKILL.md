---
name: infrastructure-as-code
description: Declarative, versioned infrastructure. Use when changing Terraform, cloud resources or environment configuration.
---

# Infrastructure as code

- **Read the plan before applying,** and apply that saved plan. Look for `destroy` and `replace`.
  Replacing a database, volume or address is data loss or downtime; stop and confirm with the owner.
- **Protect stateful resources** with deletion protection and tested backups. Rename or move them
  with the tool's state or import feature, not by recreating them.
- **No manual production changes.** After an emergency one, bring it into code at once, and check
  for drift regularly.
- **Separate state and credentials per environment.** Share modules and vary parameters, not copies.
- **State** is remote, locked, encrypted and restricted, because it can hold secrets in plain text.
- **Secrets** are references to a secret manager.
- **Pin** tool, provider and module versions, and commit the lock file.
- **Least privilege** in every access rule: no wildcard actions, no public exposure by default.

Validate and format, then plan against a non-production environment first. After applying, a second
plan should show no changes. Never apply to production without explicit approval.
