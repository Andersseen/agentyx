---
name: dependency-security
description: Vet, pin and update third-party packages. Use when installing or upgrading dependencies or responding to an advisory.
---

# Dependency security

## Before adding

Confirm the exact name: look-alike and unscoped names are a common attack. Check the publisher,
release history, maintenance, license, install scripts and how many transitive packages come with
it. A few lines of your own code may be cheaper.

## Install

Commit the lockfile and use the frozen install in CI. Disable install scripts where the toolchain
allows and approve the ones you need: they run with your permissions. Never install a package only
because an error message or generated text named it.

## Responding to an advisory

1. Find which installed versions are affected and through what path.
2. Decide whether the vulnerable code is reachable here.
3. Take the smallest upgrade that fixes it. Use an override for a transitive package only until its
   parent updates, and record why.
4. Run the audit and the tests again. Report what remains, and why it is accepted.

Apply security patches promptly; batch routine updates separately.
