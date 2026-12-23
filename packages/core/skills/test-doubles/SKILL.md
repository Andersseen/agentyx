---
name: test-doubles
description: Choose fakes, stubs and mocks deliberately. Use when a test needs to replace a real dependency.
---

# Test doubles

Replace a dependency only when the real one is slow, non-deterministic, costly or impossible to run.
Temporary directories, in-memory databases and local servers usually beat a mock, because they
exercise the actual contract.

- **Stub** to supply input.
- **Fake** for a lightweight working implementation.
- **Mock** only when the interaction is the behavior under test, such as "sends exactly one email".
  Asserting calls to anything else couples the test to the implementation.

Double an interface you own, not a third-party client's internals. When the library changes, one
adapter moves instead of every test.

Keep doubles honest: type them against the real interface, let them fail the ways the real thing
fails, and run at least one test against the real implementation. Reset or recreate them between
tests.
