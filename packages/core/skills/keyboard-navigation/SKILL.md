---
name: keyboard-navigation
description: Keyboard reachability, visible focus and escape routes. Use when building or auditing interactive UI.
---

# Keyboard navigation

- **Reachable:** everything a pointer can do works with the keyboard, including actions shown on
  hover.
- **Order:** Tab follows reading order. Fix the document order; never use a positive `tabindex`.
- **Visible focus:** do not remove an outline without a clear replacement, and check that sticky
  headers do not cover the focused element. Prefer `:focus-visible`.
- **No trap:** focus can leave every component except an open modal, which closes with Escape.
- **Expected keys:** Enter and Space activate a button, Enter follows a link, Escape closes an
  overlay, and arrows move inside composites such as tabs, menus and grids. A composite is one Tab
  stop.
- **Focus after change:** when content is removed, a dialog closes or a route changes, move focus
  somewhere meaningful, never leave it on a deleted element.
- **Skip link:** the first Tab stop on pages with repeated navigation.
- Do not bind single-character shortcuts that cannot be turned off; they clash with assistive
  technology.

## Check

Put the pointer away and complete the task: Tab forward and Shift+Tab back, operate every control,
open and close each overlay. At every step you must be able to see where focus is.
