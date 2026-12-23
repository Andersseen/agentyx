---
name: flaky-tests
description: Diagnose and fix non-deterministic tests instead of retrying. Use when a test passes and fails without a code change.
---

# Flaky tests

1. **Reproduce.** Run the test repeatedly, alone, in random order and in parallel until the failure
   rate is known. Record the seed and order. A fix for a failure you never saw is a guess.
2. **Classify.** Fails alone: time, randomness, network or an un-awaited operation. Fails only with
   others: shared state or order. Fails only under load or in CI: timing, resources or concurrency.
3. **Fix the source.** Control the clock, seed randomness, isolate state, await every operation,
   wait for a condition instead of a duration. Check whether the race is in the product; if so, fix
   it there.
4. **Prove it.** Repeat with the same method for enough runs that the old failure rate would have
   shown.

Do not add a retry, a longer timeout or a skip as the fix. If the test must leave the critical path
now, quarantine it with an owner, a reason and a date.
