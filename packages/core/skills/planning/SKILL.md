---
name: planning
description: Plan cross-file or consequential work before editing. Use when a change spans several files or a public contract; keep small fixes direct.
---

# Planning

Skip the plan for a one-line fix. Plan when work touches several files, changes a public contract or
has no obvious shape.

## Before editing

- Read the code you will change and the code that calls it. Do not edit a file you have not opened.
- Name the files the change touches and what each does differently afterwards.
- List the assumptions the change rests on and check the cheap ones. An assumption you cannot verify
  is an open question, not a fact.

## Order the steps

Every step leaves the project working and can be verified on its own. Put the load-bearing or
riskiest part first, so a design problem appears before tests and docs are written around it.

## Scope

Solve the current problem. No interface with one implementation, option nobody sets or layer that
only forwards calls. Prefer the change that fits the existing code over one that is cleaner in
isolation.

## When the code contradicts the plan

Revise the plan and say what changed and why. Do not force the original steps through.
