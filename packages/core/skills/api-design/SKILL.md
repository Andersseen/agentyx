---
name: api-design
description: Small explicit contracts and useful errors. Use when adding or changing a public function, CLI flag, file format, endpoint or exported type.
---

# API design

A public function, flag, file format, endpoint or exported type is a contract.

- **Surface:** expose only what a real caller needs now. Widening later is easy; narrowing breaks
  someone.
- **Behavior:** decide and state inputs, defaults, ordering, limits and failure modes. Name a
  condition directly instead of hiding it behind a vague boolean.
- **Errors:** give expected failures a stable code or type and enough context to recover. Do not
  make callers parse messages.

## Changing an existing contract

1. Find the callers, tests, generated artifacts, schemas and docs.
2. Classify the change. Adding an optional input or an output field is usually compatible. Renaming,
   removing, tightening validation, changing a default or changing the meaning of a field is not.
3. Prefer adding next to the old behavior and deprecating it. If a break is intended, version it and
   write what callers must do.
4. Update the whole surface in one change, and test the old usage as well as the new.
