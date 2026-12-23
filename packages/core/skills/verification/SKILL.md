---
name: verification
description: Run the relevant checks and report actual results. Use while iterating and before declaring code or configuration work finished.
---

# Verification

## Run something

Run what the project already provides: tests, type check, linter, build. Use the narrow check while
iterating and the full gate before handing work back. Exercise by hand what no check covers, such as
command output, a migration or a configuration change, and say how you did it.

Match the effort to the risk. A comment typo does not need the full suite; a change to a schema, a
public API or shared logic does. Skipping a check is a decision to state.

## Trust the result only if it ran

- Read the output, not just the exit code: zero tests collected also exits successfully.
- For a fix, see the check fail without the change at least once.
- Never weaken, skip or delete a check to make it pass.

## Report

Say what you ran and what it printed. Mark anything you did not verify as unverified, with the
reason. State failures plainly with the command and its real output, first rather than under what
worked. If a failure is unrelated to your change, show how you know.
