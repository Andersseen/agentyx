---
"@agentyx/core": minor
"@agentyx/adapters": minor
"@agentyx/cli": minor
---

Correctness and release hardening from an independent audit.

- **Targeted uninstall of targets that share a directory.** `uninstall --target kimi` used to leave
  `["codex", "kimi"]` on the shared `.agents/skills` entries, which then stopped
  `uninstall --target codex` from removing anything. Removing one owner now keeps the file and takes
  that target off its lock entry; removing the last owner removes the file. Plans and `--json`
  report the kept files as `releases`. `sync` no longer deletes a shared file a configured target
  wants when only a removed target was recorded for it.
- **Repairing older locks.** A lock from 0.27 or earlier that still names an already-uninstalled
  target is reported by `doctor` as `stale_lock_ownership` and corrected by an ordinary `sync`,
  without rewriting or deleting files. Frozen mode refuses it until then.
- **`graph show --json` and `graph owner --json`** now print JSON in every flag position instead of
  the text rendering. Anything that parsed the accidental text output must read the JSON.
- **Observation storage limit** is measured in UTF-8 bytes rather than UTF-16 code units, so
  non-ASCII records can no longer push the file past its 256 KiB cap. Existing oversized files
  compact on the next write.
- **HTML report on narrow screens.** Tables keep a readable minimum width inside labelled,
  keyboard-scrollable regions instead of wrapping names, paths and codes a few characters per line.

`planTargetInstall` no longer takes `plannedTargets`; `planInstall` takes `retiredTargets`, and
`InstallPlan` gains `releases`.
