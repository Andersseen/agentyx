---
name: query-performance
description: Query plans, indexes and access patterns. Use when database access is slow or when writing queries over large tables.
---

# Query performance

1. **Read the actual execution plan** on realistic data. Look for scans over many rows, large gaps
   between estimated and actual rows (often stale statistics), and sorts or joins that spill to
   disk. A plan with actual timings runs the statement, so wrap writes in a transaction you roll
   back.
2. **Count the queries.** One query per row of a list is an N+1: join, or load the batch by
   identifiers.
3. **Index the access pattern.** In a composite B-tree index put equality columns first, then the
   range or sort column. An index does not help when the query wraps the column in a function or
   uses a leading wildcard. Each one costs writes and storage: check that an existing index does not
   already cover it, and drop unused ones.
4. **Fetch less.** Select needed columns. Paginate large sets by a stable, unique sort key rather
   than a growing offset.
5. **Keep transactions short,** with no network calls inside; they hold locks and pooled
   connections.

Compare the plan and timing before and after on the same data. Building an index on a live table can
block writes: use the engine's online option and ship it as a migration.
