---
name: schema-migrations
description: Evolve a live schema without downtime or data loss. Use when writing or running a database migration or backfill.
---

# Schema migrations

During a deploy the old and the new application version run at the same time. Every step must work
with both.

## Expand, migrate, contract

1. **Expand:** add the new column or table, nullable or with a safe default.
2. **Write both** shapes from the application.
3. **Backfill** in bounded batches that can be resumed and rerun, with a pause between them.
4. **Switch reads** once the data is verified equal.
5. **Contract** in a later release, when nothing uses the old shape.

A rename or type change follows the same path; an in-place rename breaks the running version.

## Before running it

- Know which lock each statement takes and for how long. Set a lock timeout so a blocked change
  fails instead of queueing all traffic behind it. For PostgreSQL, read
  [references/postgresql.md](references/postgresql.md) before writing `ALTER TABLE`, an index or a
  constraint on a populated table.
- Separate schema changes from data changes.
- Provide a tested way back. Where data would be lost, say so and confirm a restorable backup.
- Never edit a migration that has already run anywhere shared; add a new one.
- Run it on a production-sized copy and record the duration. Check row counts and constraints
  afterwards.
