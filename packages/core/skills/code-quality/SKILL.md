---
name: code-quality
description: Clear, local, purposeful code. Use when editing existing code, naming things, splitting modules or handling errors.
---

# Code quality

- Match the naming, structure and error style of the module you are editing, even where you would
  choose differently elsewhere.
- Extract a helper when it names a useful idea or removes meaningful repetition, not to shorten a
  function.
- Remove what your change made dead. Leave unrelated cleanup out of the diff and mention it instead.
- Add no option, parameter or export without a caller.
- Comment why a choice exists, especially a surprising one. Do not restate the code.
- Handle an error where something useful can be done about it. Preserve the original cause, and say
  what failed and with which input. Never swallow one silently.

Before finishing, reread the diff alone: every changed line should be explainable by the task.
