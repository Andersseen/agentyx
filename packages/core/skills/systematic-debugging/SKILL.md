---
name: systematic-debugging
description: Find the root cause from evidence. Use when something fails, errors or behaves unexpectedly, before editing.
---

# Systematic debugging

1. **Reproduce.** Get a failing test, command or input before changing anything. If the failure is
   intermittent, record how often and under what conditions.
2. **Gather evidence.** Read the real error, the whole stack trace and the code at the top frame.
   Then narrow by input, branch, layer or commit: add a log line, bisect, or revert a recent change.
   Keep what you observed separate from what you inferred.
3. **Find the mechanism.** "The value is undefined" is a symptom; "the loader returns before the
   cache is populated" is a mechanism. The explanation must account for every detail you saw; one
   that does not fit means it is wrong.
4. **Fix the cause** with the smallest change. Keep refactors and cleanups out. Never keep an edit
   you cannot justify, and undo experiments that did not help.
5. **Verify.** The reproduction passes now and failed before for the reason you claimed. Add a test
   that fails without the fix, and run the surrounding tests.

If three attempts fail, stop editing: an assumption is wrong. List what you have actually verified
and test the oldest belief first.
