---
name: typescript-modeling
description: Unions, readonly data, satisfies and generics. Use when defining or changing TypeScript types and domain models.
---

# TypeScript modeling

- **Variants:** use a discriminated union, not optional fields or parallel booleans. Finish a
  `switch` with an exhaustiveness check (`const unhandled: never = value`) where a missing case is a
  bug.
- **One source of truth:** infer types from the schema or constant that defines them (`z.infer`,
  `typeof`, `keyof`). Do not maintain a hand-written copy beside it.
- **Contracts:** annotate exported functions and boundaries; let inference handle locals. Use
  `satisfies` to check a value against a contract without widening its literals.
- **Closed sets:** prefer a union of string literals over `enum`, unless the project already uses
  enums.
- **Mutability:** mark inputs and shared data `readonly` when callers must not change them.
- **Generics:** add a type parameter only if it links at least two positions. One used once is
  usually `unknown` or a concrete type.
- **Identifiers** that must not be mixed up can be branded, with one constructor that validates.

Choose `type` or `interface` by local convention.
