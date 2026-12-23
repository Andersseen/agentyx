---
name: api-documentation
description: Document an interface so callers need not read the source. Use when writing or updating API, CLI or library reference docs.
---

# API documentation

For each operation, document what the signature cannot say:

- **Purpose** in one sentence, and when to use a neighboring operation instead.
- **Inputs:** required or optional, default, unit, format, limits, and what null or empty means.
- **Result:** shape, ordering, pagination and what is guaranteed.
- **Errors:** each code or type, its cause, and what the caller should do, including whether a retry
  is safe.
- **Effects:** what it changes, permissions needed, idempotency, rate limits.
- **One complete example** with realistic values and its output.

Generate the reference from the schema, types or annotations where possible, and write by hand only
what they cannot express. Do not restate a parameter's name as its description.

For a change, state the version, what differs and the exact edit callers must make. Mark
deprecations with the replacement.

## Verify

Run the examples. Compare documented options, defaults and errors with the implementation, not with
the previous documentation.
