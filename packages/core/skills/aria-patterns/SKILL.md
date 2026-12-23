---
name: aria-patterns
description: ARIA only where native semantics fall short, with accurate state. Use when building dialogs, menus, tabs, comboboxes or live regions.
---

# ARIA patterns

ARIA changes what assistive technology announces. It adds no behavior, so a wrong role is worse than
none.

- **Native first.** Use `<button>`, `<details>`, `<dialog>`, `<select>` or a real input when one
  fits.
- **Implement the whole pattern.** A composite widget is roles, names, relationships, state and
  keyboard behavior together. If you cannot supply all of them, use simpler markup.
- **Keep state true.** Update `aria-expanded`, `aria-selected`, `aria-checked` and similar in the
  same step as the visual state.
- **Dialogs:** move focus in on open, keep it inside, close on Escape, return focus to the trigger,
  and make the page behind inert. `<dialog>` opened with `showModal()` supplies most of this.
- **Menus are for commands.** A list of site links is a `<nav>` with a list, not `role="menu"`.
- **Live regions:** keep the empty region in the page before inserting text. Use polite for status
  and assertive only for urgent errors.
- Never put `aria-hidden="true"` on something focusable or on its ancestor.

For tabs, menu buttons, comboboxes, listboxes, accordions, dialogs and tooltips, read
[references/widget-contracts.md](references/widget-contracts.md) for the roles, state and keys each
one must have. Only the section you are building is relevant.

Check the result in the browser's accessibility tree and with the keyboard; an automated scan cannot
confirm behavior.
