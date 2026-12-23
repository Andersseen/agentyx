# @agentyx/cli

## 0.29.0

### Minor Changes

- 904ed1c: Context efficiency, Skill quality and pre-1.0 hardening.
  
  - `agentyx audit` now measures installed Skills separately from expected ones, per provider, so an edited, missing or unmanaged Skill is visible. New JSON fields: `installed`, `budget`, `skills.items[].references`, `overlaps[].removableBytes`. Existing fields keep their meaning.
  - New optional `contextBudget` in `.agentyx.json`. `agentyx audit --check` exits 1 when a budget with `onExceeded: "fail"` is exceeded.
  - New `agentyx optimize` (`--json`): read-only suggestions with evidence, an action and estimated static bytes.
  - Skills can carry Markdown `references/`, installed and tracked beside `SKILL.md`. The lock format is unchanged.
  - All 71 built-in Skills were reviewed and 66 rewritten or refined, with corrections in `query-performance`, `incident-response`, `web-vitals` and `ui-visual-design`. No Skill id or pack changed. The next `agentyx sync` updates installed copies; until then `--locked` and `--frozen` report the difference.
  - Hooks now run `npx --no-install --offline --package=@agentyx/cli -- agentyx …`, so the unrelated npm package `agentyx` can never run. `@agentyx/cli` must be a project dependency; a global installation no longer serves hooks. Sessions started inside a nested package that has its own `package.json` but no `@agentyx/cli` record nothing.
  - Descriptions containing `: ` and similar characters are quoted in generated `SKILL.md` frontmatter, which strict YAML parsers otherwise reject.
  - The HTML report shows expected and installed Skills, the context budget, and Qwen Code's combined settings file, which it left out before.
  - `uninstall` no longer leaves a lock behind when a provider settings file existed before Agentyx.
- 4e0303b: Contract hardening before 1.0. See `docs/stability.md` for what 1.0 will freeze.
  
  - **Changed exit codes.** 1 now only means that a check failed (`doctor`, `audit --check`). Bad usage, invalid configuration and refusals such as an install conflict exit 2; they used to exit 1. Scripts that test for nonzero need no change. Scripts that compare with 1 do.
  - **Changed `--json` failures.** stderr now carries one JSON document with a stable `error.code` instead of plain text. stdout stays empty, as before.
  - Every `--json` document has a `schemaVersion`. Existing fields keep their meaning.
  - `pack list`, `skill list`, `mcp list`, `target list` and `source list` accept `--json`, as the CLI reference already said.
  - Commands run by generated hooks never return a failing exit code, and `hook observe` ignores arguments it does not know, so a hook written by another release cannot disturb a session.
  - The CLI reference lists every error code. It named two that no command returns.
  - The JavaScript API of the three packages is documented as not covered by semantic versioning.
- 1169dd7: Experimental: `agentyx mcp serve --pack <name>` offers the Skills of chosen built-in packs to an MCP client over stdio, for one session and without changing the configuration, the lock or provider files. It uses the official MCP Skills extension, which Claude Code supports from 2.1.331. `--tools` offers two read-only tools for clients that do not support it. Skills already installed for every target are left out. `@agentyx/cli` now depends on the MCP TypeScript SDK.

### Patch Changes

- Updated dependencies [904ed1c]
- Updated dependencies [4e0303b]
- Updated dependencies [1169dd7]
  - @agentyx/core@0.29.0
  - @agentyx/adapters@0.29.0

## 0.28.1

### Patch Changes

- Update the CLI dependencies @clack/prompts to 1.9.0 and @flowview/runtime to 0.2.1.
- @agentyx/adapters@0.28.1
  - @agentyx/core@0.28.1

## 0.28.0

### Minor Changes

- 8e35f0d: Correctness and release hardening from an independent audit.
  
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

### Patch Changes

- Updated dependencies [8e35f0d]
  - @agentyx/core@0.28.0
  - @agentyx/adapters@0.28.0

## 0.27.0

### Minor Changes

- 4f40737: Add `agentyx audit` (and `--json`, schema version 1): a read-only, offline view of the harness's
  context footprint — project instructions, Skill catalog against lazy bodies, MCP surface, documented
  provider loading behavior, observations and evidence-backed recommendations. `agentyx report` gains a
  matching Context efficiency section. Doctor now labels the provider-reported context size as what it
  is: a resumed-session value.
  
  Built-in catalog: `context-efficient-development` and `focused-verification` are merged away;
  `efficiency` now contributes `concise-output`, `targeted-exploration` and the shared `verification`
  Skill. Most Skill descriptions now say when to load the Skill.
  
  **Migration:** remove either old name from `exclude.skills` or `localPacks` (they now fail as
  unknown), then run `agentyx sync` to delete the stale installed files and update the lock.

### Patch Changes

- Updated dependencies [4f40737]
  - @agentyx/core@0.27.0
  - @agentyx/adapters@0.27.0

## 0.26.0

### Minor Changes

- d43cf19: Harden ownership and reproduction from real-project pilot findings. `sync` and `install` no longer
  replace an Agentyx-owned MCP server or hook entry that was edited by hand, or a same-named entry the
  project already configured, without `--force`; an upgraded definition still updates, and Doctor now
  reports the edit. Frozen install and `doctor --locked` no longer refuse to restore a Skill after the
  project's last MCP server was excluded. Conflict messages say whether a path was edited, never written
  by Agentyx, or holds a differing config entry, with the matching recovery. The generated
  project-context Skill's description now says when to read it and which commands it holds, so
  lazily loading providers open it.

### Patch Changes

- Updated dependencies [d43cf19]
  - @agentyx/core@0.26.0
  - @agentyx/adapters@0.26.0

## 0.25.0

### Minor Changes

- d4b5ceb: Add `agentyx doctor --quiet` (`-q`): the text report shrinks to the status line plus warnings and
  errors, so informational diagnostics such as "Runtime activity observation is not enabled" no longer
  repeat on every run or in CI logs. `--quiet` combines with `--check` and `--locked`; it is rejected
  with `--json` or `--hook`, which are already terse.

### Patch Changes

- @agentyx/adapters@0.25.0
  - @agentyx/core@0.25.0

## 0.24.0

### Minor Changes

- 1b2e038: Add the `creative-web` design pack for expressive websites: creative direction, web composition,
  typographic art direction, visual storytelling, motion art direction, design critique and concept-based
  reference research. It shares `design-system-practice` and `visual-verification` with `ui-ux`, which
  stays focused on product-interface quality, and is never recommended automatically from project
  technology.

### Patch Changes

- Updated dependencies [1b2e038]
  - @agentyx/core@0.24.0
  - @agentyx/adapters@0.24.0

## 0.23.0

### Minor Changes

- 854dcea: Add Qwen Code as an install target: Skills to `.qwen/skills`, project agents to `.qwen/agents`, and both MCP servers and hooks into `.qwen/settings.json`.
  
  Qwen Code reads MCP servers and hooks from one document, so Agentyx now plans such a file as a single merge instead of two independent ones, which would each be planned from a stale read and let the second write drop the first. The lock records it as one `settings` entry naming both the servers and the hooks; existing `mcp` and `hook` entries for other providers are unchanged, and a lock written before this change is still read and pruned correctly.
  
  Qwen Code documents `$VAR`/`${VAR}` expansion for a stdio server's `env`, which Agentyx renders, but documents `headers` as literal values with no reference mechanism. An HTTP server needing a header from the environment therefore fails with `unsupported_mcp_env_reference` rather than writing `${VAR}`, which the provider would send as the credential itself. Its `http` transport renders as `httpUrl`, never as `url` — that key is Qwen Code's legacy SSE transport.
  
  Doctor reports Qwen Code session lifecycle, tool use and MCP use, but not Skill use: the provider documents no `Skill` tool, so a model-selected Skill leaves no hook payload, and counting only explicitly typed `/skill` invocations would report every other use as "no observed use". Qwen Code loads project hooks only for a trusted folder, so its hooks are reported as configured with review possibly required, never as active.

### Patch Changes

- Updated dependencies [854dcea]
  - @agentyx/adapters@0.23.0
  - @agentyx/core@0.23.0

## 0.22.0

### Minor Changes

- 1be6dcb: Make the common project setup, provider observation requirements, and verified evaluation path clearer. Use shell-form Claude hooks for Windows compatibility.

### Patch Changes

- Updated dependencies [1be6dcb]
  - @agentyx/adapters@0.22.0
  - @agentyx/core@0.22.0

## 0.21.0

### Minor Changes

- afd6424: Add `agentyx report`, a deterministic, self-contained HTML report of the project's Agentyx harness:
  desired state, why each capability is selected, providers, Doctor readiness, locked-resolution
  comparison, lock-recorded ownership and the project graph. It is read-only apart from the requested
  project-relative `.html` file (`--output`, `--overwrite`), works offline from `file://`, and omits
  Skill bodies, secrets, hashes and absolute paths.

### Patch Changes

- Updated dependencies [afd6424]
  - @agentyx/core@0.21.0
  - @agentyx/adapters@0.21.0

## 0.20.0

### Minor Changes

- 8d13659: Add `agentyx doctor --locked` and `agentyx install --frozen`. `doctor --locked` compares the current
  harness inputs (configuration, selected Skill sources, exact CLI version) with the complete
  resolution snapshot in the version-2 lock and reports a structured `reproducibility` state; any
  locked contract failure exits 1. `install --frozen` re-checks that snapshot and may only restore a
  missing Skill file the lock already owns; it rejects every other change and never rewrites the lock.
  Adapters gain a `read-only` lock commit intent and a frozen-plan validator.

### Patch Changes

- Updated dependencies [8d13659]
  - @agentyx/core@0.20.0
  - @agentyx/adapters@0.20.0

## 0.19.0

### Minor Changes

- eeed462: Make `.agentyx.lock.json` version 2 the persisted lock contract. Complete config-driven `install`,
  `sync`, `init --install` and `configure --sync` now record a reviewed resolution snapshot alongside
  ownership entries; manual, pack, `--target`, `--enable`, `--skill`, `--mcp`, `--select`,
  `--skills-only` and `--mcp-only` installs write `resolution: null`. Unchanged locks are no longer
  rewritten. Existing version-1 locks stay readable for `doctor` and `uninstall`, but `install` and
  `sync` now refuse to apply changes until you run the new reviewed migration,
  `agentyx install --migrate-lock` (supports `--dry-run`). Install JSON gains an additive `lock`
  section. `@agentyx/core` adds `loadInstallManifestState`; `@agentyx/adapters` adds an explicit
  `commit` intent and `projectDir` to `applyInstallPlans`.

### Patch Changes

- Updated dependencies [eeed462]
  - @agentyx/core@0.19.0
  - @agentyx/adapters@0.19.0

## 0.18.0

### Minor Changes

- 1bcfc3e: Add the version-2 lock manifest model and deterministic provider-neutral resolution snapshot API.
  Normal installation continues to write version-1 ownership locks until the explicit migration and
  snapshot persistence workflow lands.

### Patch Changes

- Updated dependencies [1bcfc3e]
  - @agentyx/core@0.18.0
  - @agentyx/adapters@0.18.0

## 0.17.0

### Minor Changes

- ecec94e: Add structured Doctor readiness states for configuration, installation convergence and locally
  inspectable prerequisites. Doctor now reports active MCP launcher and environment-reference gaps,
  provider compatibility errors and the boundary that MCP runtime, connectivity and authorization
  remain unverified.

### Patch Changes

- Updated dependencies [ecec94e]
  - @agentyx/core@0.17.0
  - @agentyx/adapters@0.17.0

## 0.16.0

### Minor Changes

- 5488aa0: Add typed capability exclusions to `.agentyx.json` and `configure`, covering Skills, MCP servers,
  tools, hooks and agents while preserving resolution provenance and safe sync pruning.

### Patch Changes

- Updated dependencies [5488aa0]
  - @agentyx/adapters@0.16.0
  - @agentyx/core@0.16.0

## 0.15.0

### Minor Changes

- 759c7df: Add the provider-neutral `ui-ux` pack with focused visual design, usability, interaction,
  design-system, UX-writing and visual-verification Skills. The pack contributes optional Playwright
  with shared resolution provenance.

### Patch Changes

- Updated dependencies [759c7df]
  - @agentyx/adapters@0.15.0
  - @agentyx/core@0.15.0

## 0.14.0

### Minor Changes

- a99c2de: Add `agentyx resolve --explain` (and `--explain --json`, which wraps the unchanged resolution as `{ resolution, explanation }`). Core gains `explainAgentyxResolution` and a Zod-backed explanation model that attributes every Skill, MCP server, tool, hook and agent to its contributing packs, or to project context for the generated `agentyx-project-context` Skill, and says whether an optional capability is active because it was explicitly enabled. Capability provenance now covers agents, and Doctor's footprint reports active/declared agents without treating them as runtime-observed. When several packs contribute the same MCP server, tool, hook or agent, a default contribution now wins over an optional one, matching the provenance Doctor already used.

### Patch Changes

- Updated dependencies [a99c2de]
  - @agentyx/core@0.14.0
  - @agentyx/adapters@0.14.0

## 0.13.2

### Patch Changes

- ec06aa0: Harden installs against stale plans and partial failures. Every planned write or deletion now records the destination state it observed, and the executor revalidates it before the first write and again before each change, so a file created or edited after planning (including a user edit to `.mcp.json` or `.claude/settings.json`, and including under `--force`) is never overwritten or deleted and fails with `stale_install_plan`. A failure after earlier changes now fails with `incomplete_install`, listing completed and not-applied paths; nothing is rolled back and the lock is committed only after every provider change succeeded. `.agentyx.lock.json` is replaced through a same-directory temporary file and a rename. `configure --sync` keeps these codes.
- Updated dependencies [ec06aa0]
  - @agentyx/adapters@0.13.2
  - @agentyx/core@0.13.2

## 0.13.1

### Patch Changes

- 8c9ce11: Fix MCP environment references for Codex and Kimi Code, which previously received the variable *name* as a literal value. Codex now forwards the variable with `env_vars`; Kimi Code, which documents no reference mechanism, no longer gets a wrong literal. A server transport an adapter does not declare now fails with `unsupported_mcp_transport` instead of being rendered, and `uninstall --help` now mentions agents. Codex documentation links point at the current official pages.
- Updated dependencies [8c9ce11]
  - @agentyx/adapters@0.13.1
  - @agentyx/core@0.13.1

## 0.13.0

### Minor Changes

- 52240e2: Add optional provider-neutral project agents and native installation for Claude Code, Kimi Code, and Codex CLI.

### Patch Changes

- Updated dependencies [52240e2]
  - @agentyx/core@0.13.0
  - @agentyx/adapters@0.13.0

## 0.12.0

### Minor Changes

- 3053a22: Add declarative `configure` and `sync` commands for editing desired project configuration and converging Agentyx-owned provider state.

### Patch Changes

- @agentyx/adapters@0.12.0
- @agentyx/core@0.12.0

## 0.11.0

### Minor Changes

- 6aa2865: Doctor usage is now configuration-aware: sessions are tied to a fingerprint of the installed harness (`usage-v2.jsonl`), so changing the harness starts a fresh baseline, old sessions can no longer make a newly enabled capability look dormant, and negative evidence is withheld while installation is pending or a provider's observer hooks are not installed.

### Patch Changes

- Updated dependencies [6aa2865]
  - @agentyx/core@0.11.0
  - @agentyx/adapters@0.11.0

## 0.10.0

### Minor Changes

- 048cbc7: Doctor v2: harness footprint and local observability.

  - `agentyx doctor` reports the configured harness footprint (packs, Skills, MCP, tools, hooks), the
    qualitative MCP context surface, pack breadth against project recommendations, and, when provider
    hooks have recorded sessions, observed session rates with numerators and denominators, pack evidence
    (strong/partial/unavailable) and informational cleanup notes for high-context MCP servers with no
    observed use over at least 10 observable sessions. `--json` exposes `harness`, `observation` and
    `utilization`. It never changes `.agentyx.json`.
  - The `efficiency` pack now installs three project-local observer hooks. A hidden
    `agentyx hook observe` command stores metadata only (never prompts, tool arguments or output, or
    commands) in `<git dir>/agentyx/usage-v1.jsonl`, bounded to 50 sessions / 256 KiB, local only, silent
    and fail-open.
  - Codex now gets project-local hooks (`.codex/hooks.json`), merged with existing user hooks and skipped
    when `.codex/config.toml` already defines inline hooks. Agentyx never bypasses Codex's hook trust.
    Claude hooks cover `SessionStart`, `SessionEnd` and `PostToolUse` (plus `UserPromptExpansion`
    inside the adapter). Kimi Code stays static-only: it supports hooks, but only in user-level config.
  - Hook definitions gain optional `matcher`, `async` and `timeout`; provider hook events are
    `SessionStart`, `SessionEnd` and `PostToolUse`. Adapters declare `capabilities.observability`.

### Patch Changes

- Updated dependencies [048cbc7]
  - @agentyx/core@0.10.0
  - @agentyx/adapters@0.10.0

## 0.9.0

### Minor Changes

- 283a21f: Add a built-in `rust` language pack with four skills (`rust-idiomatic-development`,
  `rust-filesystem-safety`, `rust-testing-portability`, `cargo-project-verification`) and detect Rust
  projects from a `Cargo.toml` that declares a package or workspace. `agentyx recommend` now suggests
  `rust` (and `technical`, which no longer requires a `package.json`) for such repositories, and
  `doctor` no longer warns about a missing `package.json` in a Rust project. The pack contributes
  skills only; no MCP server, tool or hook. This is a catalog and discovery addition and does not
  complete any named roadmap milestone.

### Patch Changes

- Updated dependencies [283a21f]
  - @agentyx/core@0.9.0
  - @agentyx/adapters@0.9.0

## 0.8.0

### Minor Changes

- 65a4adb: Add provider-neutral project context and semantic Project Graph commands with text, JSON, Mermaid, and SVG outputs.

### Patch Changes

- Updated dependencies [65a4adb]
  - @agentyx/core@0.8.0
  - @agentyx/adapters@0.8.0

## 0.7.0

### Minor Changes

- 6cc6ddf: Add deterministic project discovery: `agentyx recommend` reads `package.json` and a small set of
  known repository files (Dockerfile, `.github/workflows`, workspace markers) and suggests built-in
  packs and optional capabilities with a human-readable reason each. No network access, no telemetry,
  no LLM, and no writes — `init` and `doctor` use the same engine for defaults and advisory
  suggestions, but enabling anything remains an explicit, separate step.

  Also, while auditing the capabilities this makes discoverable:

  - The `session-doctor-bootstrap` hook now runs `npx --no-install agentyx doctor --hook`, so a
    missing local `agentyx` binary fails fast instead of risking a lookup of a package that does not
    exist under that name. `doctor` now reports `hook_runtime_unavailable` when the hook is active but
    `@agentyx/cli` is not installed as a project dependency.
  - Built-in MCP servers declare a `runtime` (`"local"` or `"may-download"`) so `mcp show` and
    `pack show` say upfront whether enabling a capability can fetch a package on first launch, and the
    `npx`-launched servers (`playwright`, `chrome-devtools`, `supabase`) pin a known-compatible version
    instead of `@latest`.

### Patch Changes

- Updated dependencies [6cc6ddf]
  - @agentyx/core@0.7.0
  - @agentyx/adapters@0.7.0

## 0.6.0

### Minor Changes

- 56dcf02: Add hooks as a resolvable resource alongside MCP servers and tools. The `efficiency` pack now
  contributes a `session-doctor-bootstrap` hook that Claude Code installs into
  `.claude/settings.json` as a `SessionStart` hook: it runs `agentyx doctor --hook` at session start,
  which stays silent when the project is healthy and prints one line pointing at `agentyx doctor`
  otherwise. Codex and Kimi Code have no documented hook mechanism, so the capability is Claude Code
  only for now. `agentyx doctor`, `resolve`, `pack show`, `install`, `uninstall` and `target show` all
  report hooks the same way they already report MCP servers and tools.
- d0c0de0: Make the first run reach installed skills on its own. `init` now detects the agents already used in
  the project and offers them as targets instead of a fixed pair, explains every pack, capability and
  MCP server with its own description, and finishes by installing — interactively by asking, or with
  the new `--install` flag. `install --select` replaces its scrollable lists with searchable ones and
  an optional pack filter, so choosing among the built-in skills no longer means scrolling through all
  of them. Adapters gain `detectConfiguredTargets` and report `configured` alongside `present`.

### Patch Changes

- 5f9762b: `doctor` no longer reports a project as `healthy` just because its configuration resolves. It now
  warns when a resolved configuration has skills or config still waiting to be installed
  (`installation_pending`), when no targets are configured at all (`no_targets_configured`), and when
  a selected local tool's executable is not on `PATH` (`required_tool_missing`). A project stays
  `healthy` once everything selected is both installed and available, matching what `--check` already
  enforced in CI.
- Updated dependencies [56dcf02]
- Updated dependencies [5f9762b]
- Updated dependencies [d0c0de0]
  - @agentyx/core@0.6.0
  - @agentyx/adapters@0.6.0

## 0.5.0

### Minor Changes

- b4559ea: Add safe project-owned Skill directories, local packs, trusted external source inspection, and the
  initial Superpowers source definition. Reject conflicting install scopes and ship the onboarding and
  evaluation foundation for reusable agent environments.

### Patch Changes

- Updated dependencies [b4559ea]
  - @agentyx/core@0.5.0
  - @agentyx/adapters@0.5.0

## 0.4.0

### Minor Changes

- 6490ac0: Add `agentyx doctor --check` so CI can fail on warnings as well as errors.

### Patch Changes

- Updated dependencies [0560ecd]
- Updated dependencies [944407a]
  - @agentyx/adapters@0.4.0
  - @agentyx/core@0.4.0

## 0.3.1

### Patch Changes

- 1db5090: Fix `agentyx pack show <unknown>` crashing with a Node stack trace instead of reporting the failure.
  The command threw a plain `Error`, and `emit` rethrows anything that is not an `AgentyxError` by
  design, so the process died before the message was printed. It now raises `UnknownPackError`, which
  lists the known packs, matching how `resolve`, `skill show` and `mcp show` already behaved.

  `pack show` also read `builtInPacks`, the unvalidated definition input, rather than
  `builtInPackRegistry`. It now reads the registry, so the output reflects the schema defaults and
  normalized capability references that resolution actually uses.

  - @agentyx/adapters@0.3.1
  - @agentyx/core@0.3.1

## 0.3.0

### Minor Changes

- f184242: Track installed files in `.agentyx.lock.json` so installation is reversible and safe to run in a
  shared skills directory. Agentyx now refuses to overwrite a destination it has no record of writing
  (`--force` overrides), `install --prune` removes managed files and MCP entries the current selection
  no longer resolves, `agentyx uninstall` removes everything the manifest records, and `doctor` reports
  stale, edited and unmanaged files.

### Patch Changes

- Updated dependencies [f184242]
  - @agentyx/adapters@0.3.0
  - @agentyx/core@0.3.0

## 0.2.0

### Minor Changes

- e51669d: Replace the previous preset model with composable packs, explicit optional capability
  enablement, and provider-neutral tool definitions.

### Patch Changes

- Updated dependencies [e51669d]
  - @agentyx/core@0.2.0
  - @agentyx/adapters@0.2.0

## 0.1.1

### Patch Changes

- 910572c: Add manual install selection with `agentyx install --select`, plus repeatable `--skill` and `--mcp`
  flags for installing specific built-in skills and MCP servers without a stack configuration.
  - @agentyx/adapters@0.1.1
  - @agentyx/core@0.1.1

## 0.1.0

### Minor Changes

- 443a600: Add project detection, `agentyx init`, `agentyx doctor`, root dogfooding config, adoption fixtures and package-artifact smoke validation.
- 2ab6f0b: Add provider-agnostic MCP server support. Stacks can now declare `mcpServers`, resolution returns
  MCP identifiers, the CLI gains `agentyx mcp list/show`, and install plans merge resolved MCP servers
  into project-local Codex and Claude Code configuration without executing MCP processes.
- 039fd5a: Add provider-agnostic skills. Stacks now declare a `skills` list, `resolveStackSkills()` expands it
  through stack inheritance, and the resolved configuration carries the resulting skill identifiers.
  `@agentyx/core` ships five built-in skills as `SKILL.md` package assets — `planning`,
  `systematic-debugging`, `verification`, `typescript-modern`, `angular-modern` — behind a lazy
  `SkillRegistry`, so resolution stays on identifiers and never reads a skill body. The CLI gains
  `agentyx skill list` and `agentyx skill show <name>`, and `agentyx resolve` prints a `Skills` section.
- 6252e72: Add Kimi Code as a built-in target, render project-local Kimi MCP config, and dedupe shared
  filesystem writes across providers that use the same destination and content.
- 66c66fc: Install resolved skills into coding agents. `@agentyx/adapters` gains the `AgentAdapter` contract, an
  adapter registry with built-in `codex` and `claude` adapters, plan-first installation
  (`planInstall`, `planTargetInstall`) and a filesystem executor (`applyInstallPlans`) that only ever
  writes inside the directory a target owns. `@agentyx/core` gains `formatSkillMarkdown`, the canonical
  `SKILL.md` serialization every provider installs, so a skill has exactly one source. The CLI gains
  `agentyx install` with `--dry-run`, `--json` and a repeatable `--target`, plus `agentyx target list` and
  `agentyx target show <target>`.
- 533172a: Add the first Agentyx domain layer: the `.agentyx.json` configuration model, the stack definition model
  with a built-in `core` / `typescript` / `angular` registry, deterministic stack resolution, and the
  `agentyx resolve` command.

### Patch Changes

- Updated dependencies [443a600]
- Updated dependencies [2ab6f0b]
- Updated dependencies [039fd5a]
- Updated dependencies [6252e72]
- Updated dependencies [66c66fc]
- Updated dependencies [533172a]
  - @agentyx/core@0.1.0
  - @agentyx/adapters@0.1.0
