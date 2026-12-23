---
name: angular-signals
description: Angular signals for synchronous state and derived values, and where RxJS still fits. Use when adding or changing Angular state or reactivity.
---

# Angular signals

- **State:** `signal()`, private and writable, exposed with `asReadonly()`. Update immutably;
  changing an object in place notifies nobody.
- **Derived values:** `computed()`, pure and without writes. For writable state that resets when its
  source changes, use `linkedSignal()`.
- **`effect()`** is only for leaving the signal world: storage, logging, imperative libraries.
  Copying one signal into another in an effect is a `computed()`.
- **Dependencies** are the signals read synchronously while it runs. Reads after an `await` are not
  tracked; wrap incidental reads in `untracked()`.
- **Async data:** `resource` or `httpResource` for reads if stable in the installed version. Do not
  use them for mutations.

## With RxJS

Keep observables for event streams, cancellation, retries, debouncing and multicasting. Convert at
the edge: `toSignal()` subscribes immediately and needs an initial value or yields `undefined`; call
it once in an injection context, not in a method. Use `takeUntilDestroyed()` for manual
subscriptions.

Test derived state by setting the source and reading the result. For effects, flush through the
testing API.
