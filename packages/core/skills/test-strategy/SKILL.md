---
name: test-strategy
description: Choose test level and scope. Use before writing tests for new behavior or when a suite is slow or brittle.
---

# Test strategy

## Choose the level

Unit tests for business rules and edge cases, integration tests for module boundaries and wiring,
end to end only for critical journeys. If a case can be covered one level lower, cover it there.

## Write the test

- Assert observable behavior through the public interface. A test that breaks when only the
  implementation changes is a liability.
- Each test creates the state it needs and passes alone, in any order and in parallel.
- Name the scenario and the expected outcome, so a failure identifies the broken behavior.
- Cover boundaries that apply: empty, one, maximum, null, duplicate, concurrent, and failure of each
  external dependency.

## Check the tests

Break the code on purpose or revert the fix: the test must fail for the expected reason. Coverage
shows what never ran; it does not show that anything was asserted.

For a slow or brittle suite, measure first, then move the slowest cases down a level before adding
more.
