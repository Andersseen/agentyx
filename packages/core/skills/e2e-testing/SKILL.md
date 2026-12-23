---
name: e2e-testing
description: Few, critical, stable end-to-end tests. Use when writing or fixing browser or full-system tests.
---

# End-to-end testing

- **Select ruthlessly.** Cover the few journeys whose failure costs money or trust. Leave validation
  rules and edge cases to lower levels.
- **Wait for state, never for time.** Wait for the element, response or state that proves readiness,
  using the framework's retrying assertions. No fixed sleeps.
- **Find elements as a user does:** role and accessible name, then label, then a dedicated test
  identifier. Not CSS structure or generated classes.
- **Isolate.** Each test creates its own data with unique names and does not depend on order or a
  shared seeded account. Reuse signed-in state through setup, not through the login screen.
- **Control the edges.** Stub third-party services you do not own; keep your own backend real.
- **Make failures diagnosable.** Keep a trace, screenshot and logs on failure.

Before finishing, run the new test several times and once in parallel with the suite. A pass that
needs a retry is a failure.
