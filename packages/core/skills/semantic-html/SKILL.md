---
name: semantic-html
description: Native elements and structure so accessibility works by default. Use when writing or reviewing markup, forms or headings.
---

# Semantic markup

- **Use the element that means it.** A native control brings role, focus, keys and state; a styled
  `div` with a click handler brings none.
- **Links navigate, buttons act.** Decide by behavior, not appearance. In a form, set
  `type="button"` on a button that does not submit.
- **Headings and landmarks:** one descriptive `h1`, no levels skipped for styling, and `header`,
  `nav`, `main` and `footer` regions.
- **Label every control** with a visible, associated `<label>`. A placeholder is not a label. An
  icon-only control needs an accessible name.
- **Forms:** group related radios and checkboxes with `fieldset` and `legend`, set `autocomplete`,
  and connect errors with `aria-describedby` and `aria-invalid`.
- **Images:** alt text gives the image's purpose here. Decorative images take `alt=""`.
- **Tables** for tabular data only, with `th` and `scope`.
- Set the page `lang`, and mark passages in another language.

Check by reading the page with styles off or in the accessibility tree: order, names and structure
should still make sense.
