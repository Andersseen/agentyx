---
name: transactions-and-consistency
description: Transaction boundaries and concurrent writes. Use when writes must succeed together or can race or be retried.
---

# Transactions and consistency

- **Boundary:** cover exactly the writes that must succeed or fail together, and nothing slower.
- **No external calls inside.** They cannot be rolled back and their latency becomes lock time. To
  change data and publish a message, write the message to an outbox table in the same transaction
  and send it afterwards.
- **Read-then-write races.** Prefer one atomic statement (`SET n = n - 1 WHERE n > 0`), then check
  the affected row count. Otherwise use a version column or a row lock. A transaction alone does not
  prevent a lost update at common default isolation levels.
- **Uniqueness** needs a constraint. Checking first and then inserting races.
- **Know your isolation level.** Under serializable or snapshot isolation, expect conflict errors
  and rerun the whole transaction, with a limit.
- **Deadlocks:** lock rows in a consistent order, and retry the one that is aborted.
- **Retries:** clients, queues and proxies all repeat requests. Store an idempotency key under a
  unique constraint, in the same transaction as the effect.

Test it with two real concurrent connections and with the same request sent twice.
