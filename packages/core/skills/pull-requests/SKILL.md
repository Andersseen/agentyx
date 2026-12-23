---
name: pull-requests
description: Size and describe changes for review. Use when preparing or splitting a pull request.
---

# Pull requests

- **One purpose,** small enough to review in one sitting, roughly a few hundred changed lines
  without generated files. Split a larger one into steps that each work alone, such as preparation,
  behavior, then cleanup.
- **Review your own diff first.** Remove debug code and unrelated edits.
- **Describe it for the reviewer,** using the repository's template if there is one:
  - what changes for users or callers, and why;
  - where to look closely and what you are unsure of;
  - how you verified it, with the commands and results;
  - risk, migration and how to undo it.
- Include screenshots for visual changes. Link the issue.
- **Answer every comment** with a change or a reason. Do not force-push away a reviewer's place
  during review unless the project expects it.

Before asking for review, confirm that checks pass and the branch is up to date. State what you did
not test.
