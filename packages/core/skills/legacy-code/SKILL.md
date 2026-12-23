---
name: legacy-code
description: Work safely where tests are weak or missing. Use before changing unfamiliar or untested code.
---

# Working with legacy code

1. **Understand first.** Read the callers and the history of the strange part. An odd condition
   usually encodes a requirement or an old incident; ask or record it before removing it.
2. **Characterize.** Write tests that capture what the code does today, even where it looks wrong,
   because callers may depend on it. Report suspected bugs instead of fixing them silently.
3. **Find a seam.** Pass in the clock, client or file access, or extract the piece you need, so it
   can run in a test. Keep these enabling edits small and mechanical, since they are made without
   cover.
4. **Make the change** in the covered area.
5. **Improve only what you touched:** a clearer name, a test, dead code you proved unused. Searches
   miss dynamic calls, configuration and external consumers.

Do not rewrite by default. To replace a component, put an interface in front of it and move one
behavior at a time, comparing old and new results, until the old one has no callers.
