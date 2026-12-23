---
name: dependency-hygiene
description: A small, one-way dependency graph. Use when deciding whether to add or remove a package, or when untangling module cycles.
---

# Dependency hygiene

## Adding a package

Look first in the platform, the standard library and the packages already installed. If you add one,
check its transitive tree, size, license and maintenance, and put it in the right group: runtime,
development or peer. Do not add a second library for a job one already does.

## Module direction

Dependencies between modules form a graph without cycles. To break a cycle, move the shared part
down or invert one side with an interface; a lazy import only hides it. Enforce the direction with a
lint rule where the project has one.

Wrap a third-party client you may replace or need to fake in tests. Do not wrap every import.

## Removing and updating

- Before removing a package, search code, scripts, configuration and build plugins; tools miss
  indirect use.
- Update in small batches, major versions alone, after reading the migration notes.
- Commit the lockfile with the manifest and review unexpected changes in it.

Run install from the lockfile, build and tests after any change.
