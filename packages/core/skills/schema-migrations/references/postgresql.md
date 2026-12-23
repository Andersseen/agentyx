# PostgreSQL: changing a populated table

Most forms of `ALTER TABLE` take an `ACCESS EXCLUSIVE` lock, which blocks reads and writes. The danger is
duration (a rewrite or a scan) and queueing: while the statement waits for its lock, every later query on
the table waits behind it.

Start each migration with a limit, and retry on failure at a quieter time:

```sql
SET lock_timeout = '3s';
```

## Usually quick, still briefly exclusive

- `ADD COLUMN` that is nullable, or has a constant default (version 11 and later).
- `DROP COLUMN`, `DROP DEFAULT`, `SET DEFAULT`. Dropping hides the column; space is not returned.
- Widening `varchar(n)`, or changing `varchar` to `text`.

## Rewrites or scans the table

| Change | Do this instead |
| --- | --- |
| `ADD COLUMN` with a volatile default such as `gen_random_uuid()` | Add it nullable, set the default for new rows, backfill in batches |
| Changing a column to an incompatible type, for example `int` to `bigint` | New column, write both, backfill, switch, drop later |
| `SET NOT NULL` | Validated `CHECK` first, below |
| `ADD FOREIGN KEY` or `ADD CHECK` | `NOT VALID`, then `VALIDATE CONSTRAINT` |
| `CREATE INDEX` (blocks writes) | `CREATE INDEX CONCURRENTLY` |
| `ADD UNIQUE` | Unique index built concurrently, then attach it |

## Constraints in two steps

Run each statement in its own transaction. Validation scans under a weaker lock that allows reads and
writes.

```sql
ALTER TABLE orders ADD CONSTRAINT orders_customer_fk
  FOREIGN KEY (customer_id) REFERENCES customers (id) NOT VALID;
ALTER TABLE orders VALIDATE CONSTRAINT orders_customer_fk;
```

For `NOT NULL`, version 12 and later skip the scan when a validated check already proves it:

```sql
ALTER TABLE orders ADD CONSTRAINT orders_total_present CHECK (total IS NOT NULL) NOT VALID;
ALTER TABLE orders VALIDATE CONSTRAINT orders_total_present;
ALTER TABLE orders ALTER COLUMN total SET NOT NULL;
ALTER TABLE orders DROP CONSTRAINT orders_total_present;
```

## Indexes

`CREATE INDEX CONCURRENTLY` cannot run inside a transaction block, so turn off the migration tool's
automatic transaction for that file. If it fails it leaves an invalid index that still costs writes.
Find it, drop it concurrently and retry:

```sql
SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;
```

Attach a unique index as a constraint:

```sql
CREATE UNIQUE INDEX CONCURRENTLY users_email_key ON users (email);
ALTER TABLE users ADD CONSTRAINT users_email_key UNIQUE USING INDEX users_email_key;
```

Index the referencing column of a foreign key; PostgreSQL does not do it for you.

## Backfill

Walk the primary key in ranges, commit each batch and make it safe to rerun:

```sql
UPDATE orders SET total_minor = round(total * 100)
WHERE id > :last_id AND id <= :last_id + 5000 AND total_minor IS NULL;
```

Watch replication lag and dead rows between batches.

## Other traps

- A value added with `ALTER TYPE … ADD VALUE` cannot be used in the transaction that adds it, and cannot
  be removed later.
- Renaming a table or column is quick but breaks the running application version.
- A long transaction elsewhere delays both your lock and concurrent index builds. Check
  `pg_stat_activity` before starting.
- Partitioned tables have their own limits for concurrent indexes and `NOT VALID` foreign keys; check the
  documentation for your version.
