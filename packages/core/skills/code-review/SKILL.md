---
name: code-review
description: Find correctness, regression, security, test and complexity problems. Use when asked to review a diff or pull request.
---

# Code review

1. Read the requirement first, then the diff, then the code it calls and the code that calls it.
2. Look in this order: does it meet the requirement; can it lose data, leak access or break existing
   callers; what happens on empty, large, concurrent or failing input; do the tests fail without the
   change; is any of it unnecessary.
3. Try to disprove each suspicion by following the code path. Report it as a defect only if you can
   state the input and the wrong result. Otherwise ask it as a question.

## Report

Lead with findings ordered by severity, each with file and line, what goes wrong and when, and a
suggested direction. Separate defects from preferences and leave style to the formatter. If you
found nothing, say so and name what you did not check.
