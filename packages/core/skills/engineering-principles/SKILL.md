---
name: engineering-principles
description: Boundaries, coupling and correctness judgment. Use when deciding where a responsibility, dependency or abstraction belongs.
---

# Engineering principles

- **Split on real boundaries only:** a different reason to change, lifetime or owner. Keep related
  decisions together otherwise.
- **Earn every indirection.** Composition over inheritance; add a framework, container, factory or
  interface only when it removes complexity you can point to today.
- **Pass the least.** Give a collaborator the smallest data it needs. Do not let storage, transport,
  UI or provider details appear in domain signatures.
- **Make invalid states unrepresentable** with schemas, discriminants, required fields and
  exhaustive checks. Reject invalid input explicitly; never repair it silently.
- **Prefer small duplication** to an abstraction that hides an important difference. Extract when a
  third use shows what is really common.

## Check the design

Name one likely future change and list the files it would touch. If unrelated modules are on the
list, the boundary is in the wrong place. If a layer only forwards calls, remove it.
