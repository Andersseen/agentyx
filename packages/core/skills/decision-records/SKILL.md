---
name: decision-records
description: Record costly-to-reverse decisions with context and consequences. Use when choosing a datastore, protocol, boundary or major dependency.
---

# Decision records

Write one when a choice is costly to reverse or likely to be questioned: a datastore, protocol,
module boundary, framework, security model. Skip routine choices.

Follow the repository's existing format, numbering and location. Otherwise use one page:

- **Title and status:** the decision as a statement; proposed, accepted or superseded; the date.
- **Context:** the constraints and facts at the time, with what was unknown.
- **Decision:** what will be done, in active voice.
- **Alternatives:** each serious option and the specific reason it lost.
- **Consequences:** what becomes harder as well as easier, and what would make you revisit this.

Record the reasons people actually had. If you are reconstructing them from code, mark that as
inference and ask someone who was there.

Do not rewrite an accepted record when the decision changes. Add a new one and link the two.
