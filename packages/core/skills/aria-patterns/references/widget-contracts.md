# Widget contracts

Roles, state and keys for common composite widgets, following the WAI-ARIA Authoring Practices. Each
composite is one Tab stop unless noted. Focus moves inside it either by roving `tabindex` (`0` on the
active item, `-1` on the rest) or by `aria-activedescendant` on the element that keeps focus.

## Tabs

- `role="tablist"` with a name; `role="tab"` children; one `role="tabpanel"` per tab.
- Tab: `aria-selected` true or false, `aria-controls` with the panel id. Panel: `aria-labelledby` with
  the tab id.
- Left and Right move between tabs and wrap; Home and End go to the first and last. In a vertical list
  set `aria-orientation="vertical"` and use Up and Down.
- Activate on focus only if panels appear instantly; otherwise on Enter or Space.
- Tab moves from the active tab into the panel. Give the panel `tabindex="0"` if it starts without a
  focusable element.

## Menu button

For application commands, not site navigation.

- Trigger: native button, `aria-haspopup="menu"`, `aria-expanded`. Popup: `role="menu"`, labelled by the
  trigger, containing only `menuitem`, `menuitemcheckbox` or `menuitemradio`, optionally grouped.
- Enter, Space or Down opens and focuses the first item; Up may open on the last.
- Up and Down move and wrap; Home and End jump; a typed character moves to a matching item.
- Enter activates and closes. Escape closes and returns focus to the trigger. Tab closes and moves on.

## Disclosure and accordion

- A native button with `aria-expanded`, and `aria-controls` for the region. `<details>` and `<summary>`
  cover the simple case.
- In an accordion, wrap each button in a heading of the right level.
- Every header is its own Tab stop. Enter and Space toggle. Hidden content must not be focusable.

## Combobox with a list popup

- Input: `role="combobox"`, a visible label, `aria-expanded`, `aria-controls` with the listbox id,
  `aria-autocomplete` set to `none`, `list` or `both`.
- Popup: `role="listbox"` with `role="option"`; the chosen option has `aria-selected="true"`.
- DOM focus stays on the input. `aria-activedescendant` names the highlighted option and is removed when
  none is.
- Down opens and moves; Up moves; Enter accepts; Escape closes, and a second one may clear.
- Announce the number of results in a polite status region when filtering.
- If typing is not needed, use a native `<select>`.

## Listbox

- `role="listbox"` with a name; options carry `aria-selected`. Add `aria-multiselectable="true"` for
  several choices.
- Up and Down move, Home and End jump, typing moves to a match. In a multi-select, Space toggles.
- Options cannot contain interactive elements; use a list of buttons or a grid instead.

## Modal dialog

- `role="dialog"` with `aria-modal="true"`, or `<dialog>` opened with `showModal()`. Name it from its
  heading with `aria-labelledby`. Use `alertdialog` when it interrupts and demands a response.
- On open, focus the first useful control, the heading when content is long, or the least destructive
  action.
- Tab and Shift+Tab cycle inside. Escape closes. Focus returns to the trigger or its logical successor.
- The rest of the page is `inert`.

## Tooltip

- `role="tooltip"`, referenced by `aria-describedby` on a focusable trigger. It contains text only.
- Shows on hover and on focus; Escape dismisses it; it stays while the pointer is over it.
- Never the only place for essential information. With interactive content it is a disclosure or dialog.

## Switch

- A native checkbox with `role="switch"`, or a button with `role="switch"` and `aria-checked`.
- The label does not change with the state. Space toggles. It takes effect at once; use a checkbox when
  the form is submitted later.
