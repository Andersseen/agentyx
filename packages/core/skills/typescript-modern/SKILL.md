---
name: typescript-modern
description: Current TypeScript module, syntax and async patterns. Use when writing new TypeScript or modernizing imports and async code.
---

# Modern TypeScript

Check `target`, `module`, `moduleResolution` and the runtime version before using a newer feature.

## Modules

- Prefer ESM. Under Node's module resolution, relative imports carry the `.js` extension.
- Use `import type` for symbols erased at run time; `verbatimModuleSyntax` enforces it.
- Break import cycles by moving the shared part down, not with a lazy import.

## Platform

Use what the supported runtime has before adding a package: `fetch`, `URL`, `structuredClone`,
`crypto.randomUUID`, `AbortSignal.timeout`, `Object.groupBy`, `node:test`.

## Async

- Run independent work with `Promise.all`; use `Promise.allSettled` when partial failure is
  acceptable. Bound concurrency for large lists.
- Do not leave a promise floating: await it, return it or handle its rejection explicitly.
- `await` inside `forEach` does not wait. Use `for...of` or map to promises.
- Accept an `AbortSignal` in long operations.
- Wrap errors with `new Error(message, { cause })` where they cross a boundary.
