---
name: data-modeling
description: Database schemas that reject invalid data. Use when designing tables, relationships, column types or constraints.
---

# Data modeling

- **Constrain in the database:** `NOT NULL`, unique, foreign key and check constraints. Migrations,
  admin tools and other services bypass application checks.
- **Take cardinality from the domain.** Ask whether "one" can ever become "many"; changing it after
  data exists is expensive.
- **Normalize first.** Denormalize only for a measured read pattern, and name what keeps the copies
  in sync.
- **Exact types:** decimal or integer minor units for money, timezone-aware timestamps for instants,
  plain dates for calendar days. Do not store lists or structured values in delimited text.
- **Keys:** a stable surrogate key plus a unique constraint on the natural key. Values people can
  edit do not make good primary keys.
- **Deletion:** decide between removing and marking inactive. With soft deletion, uniqueness and
  every query must account for inactive rows; retention rules may still require real erasure.
- **Index foreign keys** you join or delete through; some engines do not do it for you.

Check the model by writing the three most important queries and trying to insert one invalid row for
each rule: the database should refuse it.
