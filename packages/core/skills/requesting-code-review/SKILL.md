---
name: requesting-code-review
description: Ask for independent review with the right context. Use after meaningful implementation, before merging your own work.
---

# Requesting code review

Ask when a change affects behavior, public APIs, security, data integrity or several modules. Review
your own diff first and fix what you find.

Give the reviewer:

- the requirement, in its original words where possible;
- the exact range or files, and anything generated they can skip;
- what you ran and its result;
- the parts you are least sure of, as questions.

Verify each finding against the code before acting. Fix it, or answer with the reason it does not
apply. Rerun the checks after the fixes, and ask again if the design changed.
