---
name: refactoring-safely
description: Change structure without changing behavior, in reversible steps. Use when refactoring or restructuring code.
---

# Refactoring safely

1. **State what must not change:** outputs, errors, side effects, public names, and performance
   where it matters.
2. **Cover it.** If tests do not exercise that behavior, add them first and see them pass on the old
   code.
3. **One transformation at a time** (rename, move, extract, inline), running the tests after each.
   Use the language tooling for renames.
4. **Keep it separate.** Do not mix a refactor with a feature or fix in a commit. If you find a bug,
   note it and fix it on its own.
5. **Replace widely used code in parallel:** add the new form, move callers in batches, then delete
   the old one.

Refactor what the current change needs or what changes often; leave stable code alone. Stop when the
change you came for is easy.

Do not edit existing assertions to make the refactor pass. If one must change, behavior changed: say
so and treat it as such.
