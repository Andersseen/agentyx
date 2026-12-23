---
name: angular-testing
description: Angular unit, component and E2E test boundaries. Use when writing or fixing tests for Angular code.
---

# Angular testing

- **Level:** plain tests for functions and services, component tests for rendered behavior and
  interaction, end to end for critical journeys.
- **Use the runner the project already has.** Do not switch it as part of a feature.
- **Components:** import the standalone component. Set inputs with
  `fixture.componentRef.setInput()`, act through the DOM, then `await fixture.whenStable()` before
  asserting. Prefer this to `detectChanges()`, which can hide a missing notification under `OnPush`.
- **Queries:** role, label or text; component harnesses for library widgets. Not private fields or
  generated classes.
- **HTTP:** `provideHttpClient()` followed by `provideHttpClientTesting()`, then `verify()` that no
  request is left over.
- **Routing:** `RouterTestingHarness` with real routes instead of a mocked router.
- **Dependencies:** replace them with `providers`. Override component-level ones explicitly.
- **Injection context:** use `TestBed.runInInjectionContext()` for functional guards and
  interceptors.
- **Time:** control timers with the runner's fake clock, not real waits.

Break the behavior once to see the test fail.
