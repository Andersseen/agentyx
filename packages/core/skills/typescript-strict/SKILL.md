---
name: typescript-strict
description: Strictness, narrowing and boundary validation. Use when handling unknown data, nullability or type errors in TypeScript.
---

# TypeScript strictness

## Unknown data

Type untrusted values as `unknown`, including `JSON.parse`, `response.json()` and caught errors.
Validate them at the boundary with the project's schema library or a type predicate, and pass only
the narrowed type inward.

## Escapes

- Avoid `any`, `as` and `!`. Handle the missing case or restructure so it cannot occur.
- `as const` and `satisfies` are checks, not escapes.
- If an escape is unavoidable, isolate it in one small function with a comment stating why it is safe.
  Prefer `@ts-expect-error` with a reason over `@ts-ignore`: it reports when it is no longer needed.
- Never loosen `tsconfig` to make an error disappear.

## Absence

With `noUncheckedIndexedAccess`, indexing yields `T | undefined`; handle it. With
`exactOptionalPropertyTypes`, an omitted property and one set to `undefined` differ. Several optional
fields that are only valid together are a missing discriminated union.

Check with the project's type-check command, not only the editor or a transpile-only build.
