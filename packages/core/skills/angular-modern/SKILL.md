---
name: angular-modern
description: Current Angular APIs for standalone components, control flow, inputs, outputs and DI. Use when writing or modernizing Angular components or templates.
---

# Modern Angular

Check the installed Angular version first, and use an API only if it is stable there. When editing
older code, match the file unless the task is to migrate it.

- **Components:** standalone, with template dependencies in `imports`. Do not create an `NgModule`
  for new code. From version 19 `standalone: true` is the default, so omit it.
- **Inputs and outputs:** `input()`, `input.required()`, `output()`, and `model()` for two-way
  binding. Read them as functions. A required input is not available in the constructor.
- **Queries:** `viewChild()` and `contentChild()` signals.
- **Injection:** `inject()` in field initializers, constructors or factories, never inside a later
  callback.
- **Templates:** `@if`, `@for`, `@switch`. `@for` needs `track` with a stable identity; `$index`
  only for static lists. Use `@defer` for heavy content below the fold, with a sized placeholder.
- **Host bindings** go in the `host` object rather than in decorators.
- **Styling:** `[class.x]` and `[style.x]` bindings instead of `ngClass` and `ngStyle`.

To modernize existing code, run the official schematics (`ng generate @angular/core:…`), one
migration per commit, and review the diff. Finish with a production build, which catches template
type errors.
