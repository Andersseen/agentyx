---
name: subagent-driven-development
description: Delegate scoped work to subagents where the provider supports them. Use for substantial investigation, implementation or fresh-context review.
---

# Subagent-driven development

Delegate when the current provider supports subagents and the task needs broad reading whose details
you will not reuse, an independent implementation, or a reviewer without your assumptions. Do small
work yourself.

- A subagent does not see your conversation. State the goal, relevant paths, constraints, what not
  to touch and the exact form of the answer.
- For a review, give the requirement and the diff, not your conclusions.
- Never let two subagents edit the same files.
- Treat a report as a claim: check the diff or rerun the check before relying on it. Integration and
  the final answer stay with you.
