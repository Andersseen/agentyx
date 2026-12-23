# Skill audit for 0.29

A review of every built-in Skill, one at a time, on 2026-12-23. It covers the 71 Skills in the 18
built-in packs. All sizes are UTF-8 bytes of the source files. They are **not tokens**, and no claim is
made here about agent quality, cost or speed.

## Result

| Measure | 0.28.1 | 0.29.0 | Difference |
| --- | ---: | ---: | ---: |
| Names and descriptions (discovery metadata) | 10,582 | 9,879 | -703 |
| Descriptions only | 9,319 | 8,616 | -703 |
| Instruction bodies | 83,007 | 82,837 | -170 |
| `SKILL.md` files | 95,719 | 94,846 | -873 |
| Reference files | 0 | 7,088 | +7,088 |

Read this carefully:

- **Discovery metadata** is what a provider may list in every session, so it is the part worth making
  smaller. The saving comes from sixteen descriptions, mostly creative-web and Rust.
- **Bodies are almost the same size in total.** That is intentional. Generic introductions, persuasion
  and repetition were removed, and decision rules, failure cases and checks took their place. Many of the
  shortest Skills were too thin to change what an agent does, so they grew.
- **Reference files are new content.** They are read only if an agent opens them, and they add to the
  disk footprint.

No Skill id, pack membership or pack order changed.

## Method

Each `SKILL.md` was read in full and judged on its purpose, activation condition, unique value,
overlap with neighbors, operational usefulness and verification step. The recommended actions are:

- **Keep** (5): no change to the body.
- **Refine** (49): rules corrected, sharpened or added.
- **Simplify** (13): same rules, less text.
- **Extract references** (2): detail needed only sometimes lives in `references/`.
- **Merge candidate** (2): refined now; merging is worth deciding later.
- **Deprecation candidate** (0): not useful enough to keep.

This is the judgement of a single review. It has not been confirmed by provider runs; see
[the relevance evaluation](../evals/skill-relevance/README.md).

## Corrections

These were wrong or unusable, not merely long:

- `query-performance` told readers to put the most selective column first in a composite index. For a
  B-tree index the useful order is equality columns first, then the range or sort column.
- `incident-response` said the evidence "will still be there afterwards". A restart erases memory state
  and often local logs.
- `web-vitals` never named LCP, INP or CLS, nor their thresholds.
- `ui-visual-design` had an unquoted `: ` in its description. A strict YAML parser rejects that
  frontmatter, so a provider could have skipped the Skill. The serializer now quotes such values, which
  also protects local Skills.
- `ci-pipelines` did not mention token permissions, untrusted forks or pinned actions.

## Merge candidates

`parallel-work` and `subagent-driven-development` both cover splitting work and integrating results. They
are still distinct, because one is about whether tasks are independent and the other about briefing a
delegate, and one works without subagents. A merge would remove a public id, so it needs a deprecation
path and evidence from relevance runs. Nothing is a deprecation candidate.

## Assessment

"Body" and "Description" are bytes in 0.28.1 → 0.29.0; one number means unchanged. "Purpose and
activation" is the shipped description, which states both. "Verification" says whether the Skill tells the agent how to
check its own result.


### technical

#### `engineering-principles` — Refine

- Packs: `technical`. Description: 112 → 123. Body: 1,091 → 994.
- Purpose and activation: Boundaries, coupling and correctness judgment. Use when deciding where a responsibility, dependency or abstraction belongs.
- Unique value: Where a boundary, dependency or abstraction belongs. Overlap: `code-quality` (inside a unit), `api-design` (public surface).
- Verification: explicit step. Change: Added a design check: list the files a likely change touches. Trigger now names the decision.

#### `code-quality` — Refine

- Packs: `technical`. Description: 115. Body: 762 → 756.
- Purpose and activation: Clear, local, purposeful code. Use when editing existing code, naming things, splitting modules or handling errors.
- Unique value: Local fit, naming, error handling inside existing code. Overlap: `engineering-principles`.
- Verification: explicit step. Change: Bullets instead of four essays; added "reread the diff".

#### `api-design` — Refine

- Packs: `technical`. Description: 140. Body: 845 → 1,009.
- Purpose and activation: Small explicit contracts and useful errors. Use when adding or changing a public function, CLI flag, file format, endpoint or exported type.
- Unique value: Compatibility of public contracts. Overlap: `api-documentation` (describing), `typescript-modeling` (types).
- Verification: explicit step. Change: Added a procedure for classifying a change as compatible or breaking.

#### `code-review` — Refine

- Packs: `technical`. Description: 118. Body: 536 → 783.
- Purpose and activation: Find correctness, regression, security, test and complexity problems. Use when asked to review a diff or pull request.
- Unique value: Order of inspection and how to report findings. Overlap: `requesting-code-review` (the other side).
- Verification: explicit step. Change: Was a short paragraph. Now requires disproving a finding and says what to do when nothing is found.

### typescript

#### `typescript-strict` — Refine

- Packs: `typescript`. Description: 120. Body: 731 → 1,037.
- Purpose and activation: Strictness, narrowing and boundary validation. Use when handling unknown data, nullability or type errors in TypeScript.
- Unique value: Narrowing, escapes, absence. Overlap: `typescript-modeling`, `secure-coding` (validation).
- Verification: explicit step. Change: Added `@ts-expect-error`, compiler-option semantics and the check to run.

#### `typescript-modeling` — Refine

- Packs: `typescript`. Description: 112. Body: 722 → 1,047.
- Purpose and activation: Unions, readonly data, satisfies and generics. Use when defining or changing TypeScript types and domain models.
- Unique value: Unions, inference from one source, generics. Overlap: `typescript-strict`.
- Verification: none; it is a judgement or reference guide. Change: Added exhaustiveness and generic rules of use.

#### `typescript-modern` — Refine

- Packs: `typescript`. Description: 124. Body: 821 → 1,018.
- Purpose and activation: Current TypeScript module, syntax and async patterns. Use when writing new TypeScript or modernizing imports and async code.
- Unique value: Modules, platform APIs, async. Overlap: None material.
- Verification: none; it is a judgement or reference guide. Change: Replaced generic syntax advice with failure cases (floating promises, `forEach` with `await`).

### rust

#### `rust-idiomatic-development` — Keep

- Packs: `rust`. Description: 192 → 138. Body: 2,009.
- Purpose and activation: Idiomatic Rust ownership, types, errors and public API. Use when adding or changing Rust types, functions, error handling or public items.
- Unique value: Ownership, types, errors, API surface. Overlap: `rust-filesystem-safety` for paths.
- Verification: none; it is a judgement or reference guide. Change: Description shortened only.

#### `rust-filesystem-safety` — Keep

- Packs: `rust`. Description: 258 → 184. Body: 2,129.
- Purpose and activation: Handle untrusted paths, symlinks and output directories safely in Rust. Use when Rust code reads, walks or writes files whose names or locations come from users or repository contents.
- Unique value: Containment, links, collisions, safe writes. Overlap: `secure-coding` (general).
- Verification: none; it is a judgement or reference guide. Change: Description shortened only.

#### `rust-testing-portability` — Keep

- Packs: `rust`. Description: 202 → 138. Body: 1,736.
- Purpose and activation: Deterministic, portable Rust tests. Use when adding or fixing Rust tests, or touching Rust code that must run on Linux, macOS and Windows.
- Unique value: Deterministic, cross-platform tests. Overlap: `test-strategy`, `flaky-tests` (general).
- Verification: explicit step. Change: Description shortened only.

#### `cargo-project-verification` — Keep

- Packs: `rust`. Description: 238 → 189. Body: 2,016.
- Purpose and activation: Verify a Cargo crate or workspace and keep manifests, lockfile and features consistent. Use before declaring Rust work done or when editing Cargo.toml, Cargo.lock, features or public items.
- Unique value: Cargo gate, manifests, lockfile, features. Overlap: `verification` (general).
- Verification: explicit step. Change: Description shortened only.

### angular

#### `angular-modern` — Refine

- Packs: `angular`. Description: 150. Body: 824 → 1,271.
- Purpose and activation: Current Angular APIs for standalone components, control flow, inputs, outputs and DI. Use when writing or modernizing Angular components or templates.
- Unique value: Current component APIs. Overlap: `angular-signals`.
- Verification: explicit step. Change: Added version check, `track` rule, migrations and context limits.

#### `angular-signals` — Refine

- Packs: `angular`. Description: 141. Body: 645 → 1,166.
- Purpose and activation: Angular signals for synchronous state and derived values, and where RxJS still fits. Use when adding or changing Angular state or reactivity.
- Unique value: State, derivation, RxJS boundary. Overlap: `angular-modern`.
- Verification: explicit step. Change: Added untracked reads after `await`, `linkedSignal`, `toSignal` traps.

#### `angular-architecture` — Refine

- Packs: `angular`. Description: 138. Body: 818 → 1,181.
- Purpose and activation: Angular feature boundaries, DI, change detection and accessibility. Use when adding or restructuring Angular features, services or routes.
- Unique value: Feature boundaries, provider scope, rendering model. Overlap: `angular-modern`, `aria-patterns`.
- Verification: explicit step. Change: Added what does not schedule a render; accessibility cut to the part Angular causes.

#### `angular-testing` — Refine

- Packs: `angular`. Description: 99. Body: 673 → 1,159.
- Purpose and activation: Angular unit, component and E2E test boundaries. Use when writing or fixing tests for Angular code.
- Unique value: Angular test APIs. Overlap: `test-strategy`.
- Verification: explicit step. Change: Named the real APIs (`setInput`, `whenStable`, `RouterTestingHarness`).

### efficiency

#### `concise-output` — Simplify

- Packs: `efficiency`. Description: 123. Body: 618 → 483.
- Purpose and activation: Compact progress and result reporting without losing risks or failures. Use when writing status updates or final summaries.
- Unique value: What may and may not be cut from a report. Overlap: None material.
- Verification: none; it is a judgement or reference guide. Change: Shorter; added "never drop a failure or caveat".

#### `targeted-exploration` — Refine

- Packs: `efficiency`. Description: 125. Body: 582 → 768.
- Purpose and activation: Explore by search, relevant ranges and module ownership. Use when orienting in a codebase or locating where a change belongs.
- Unique value: Search order and stop condition. Overlap: None material.
- Verification: stop condition. Change: Added what to do when a search finds nothing.

#### `verification` — Simplify

- Packs: `efficiency`, `agentic`. Description: 128. Body: 1,387 → 1,009.
- Purpose and activation: Run the relevant checks and report actual results. Use while iterating and before declaring code or configuration work finished.
- Unique value: Evidence that a check ran. Overlap: `visual-verification`, `cargo-project-verification`.
- Verification: explicit step. Change: Removed persuasion; kept all rules and the reporting contract.

### agentic

#### `brainstorming` — Refine

- Packs: `agentic`. Description: 146. Body: 348 → 582.
- Purpose and activation: Clarify ambiguous feature work. Use before implementing when requirements, constraints or the approach are still open; skip for clear small edits.
- Unique value: Narrowing ambiguous work. Overlap: `planning`.
- Verification: stop condition. Change: Was too thin to follow; now ordered steps with an end state.

#### `planning` — Simplify

- Packs: `agentic`. Description: 138. Body: 1,430 → 1,020.
- Purpose and activation: Plan cross-file or consequential work before editing. Use when a change spans several files or a public contract; keep small fixes direct.
- Unique value: Ordering and scoping a known change. Overlap: `brainstorming`.
- Verification: explicit step. Change: Removed restated advice; all rules kept.

#### `systematic-debugging` — Simplify

- Packs: `agentic`. Description: 108. Body: 1,593 → 1,134.
- Purpose and activation: Find the root cause from evidence. Use when something fails, errors or behaves unexpectedly, before editing.
- Unique value: From symptom to mechanism to proof. Overlap: `incident-response` (production), `flaky-tests`.
- Verification: explicit step. Change: Removed repetition; five steps remain.

#### `parallel-work` — Merge candidate

- Packs: `agentic`. Description: 109. Body: 366 → 541.
- Purpose and activation: Split non-overlapping tasks safely. Use when considering running independent pieces of work at the same time.
- Unique value: When tasks are independent. Overlap: `subagent-driven-development`.
- Verification: explicit step. Change: Refined for now. The two share integration rules; see below.

#### `worktree-workflow` — Refine

- Packs: `agentic`. Description: 116. Body: 402 → 669.
- Purpose and activation: Git worktrees for isolated parallel work. Use when work needs a separate checkout; skip for ordinary branch changes.
- Unique value: Worktree commands and traps. Overlap: `branching-strategy`.
- Verification: explicit step. Change: Added commands, ignored files, ports and safe removal.

#### `subagent-driven-development` — Merge candidate

- Packs: `agentic`. Description: 142. Body: 439 → 646.
- Purpose and activation: Delegate scoped work to subagents where the provider supports them. Use for substantial investigation, implementation or fresh-context review.
- Unique value: How to brief and check a delegate. Overlap: `parallel-work`, `requesting-code-review`.
- Verification: explicit step. Change: Refined: a subagent does not see the conversation; its report is a claim.

#### `requesting-code-review` — Refine

- Packs: `agentic`. Description: 117. Body: 417 → 570.
- Purpose and activation: Ask for independent review with the right context. Use after meaningful implementation, before merging your own work.
- Unique value: What a reviewer needs. Overlap: `code-review`, `pull-requests`.
- Verification: explicit step. Change: Added the content of the request and handling of findings.

### testing

#### `test-strategy` — Simplify

- Packs: `testing`. Description: 106. Body: 1,099 → 979.
- Purpose and activation: Choose test level and scope. Use before writing tests for new behavior or when a suite is slow or brittle.
- Unique value: Choosing the level; proving a test fails. Overlap: `e2e-testing`, `test-doubles`.
- Verification: explicit step. Change: Added applicable boundary cases; removed persuasion.

#### `test-doubles` — Simplify

- Packs: `testing`. Description: 95. Body: 1,003 → 835.
- Purpose and activation: Choose fakes, stubs and mocks deliberately. Use when a test needs to replace a real dependency.
- Unique value: Stub, fake or mock. Overlap: `test-strategy`.
- Verification: explicit step. Change: Shorter; added keeping doubles honest.

#### `e2e-testing` — Simplify

- Packs: `testing`. Description: 96. Body: 1,064 → 966.
- Purpose and activation: Few, critical, stable end-to-end tests. Use when writing or fixing browser or full-system tests.
- Unique value: Selection, waiting, isolation. Overlap: `flaky-tests`, `visual-verification`.
- Verification: explicit step. Change: Shorter; added a repeat-run check.

#### `flaky-tests` — Refine

- Packs: `testing`. Description: 117. Body: 980 → 879.
- Purpose and activation: Diagnose and fix non-deterministic tests instead of retrying. Use when a test passes and fails without a code change.
- Unique value: Classifying non-determinism. Overlap: `systematic-debugging`.
- Verification: explicit step. Change: Reordered into a procedure with a classification step and a proof.

### ui-ux

#### `ui-visual-design` — Refine

- Packs: `ui-ux`. Description: 120 → 108. Body: 1,761 → 1,634.
- Purpose and activation: Hierarchy, spacing, type and color for product interfaces. Use when designing or restyling a product screen.
- Unique value: Hierarchy and density of product screens. Overlap: `creative-direction` (expressive sites).
- Verification: explicit step. Change: Fixed frontmatter that strict YAML rejects; removed slogans.

#### `ux-usability` — Refine

- Packs: `ui-ux`. Description: 121. Body: 1,316 → 1,405.
- Purpose and activation: Organize the path from a user's goal to an outcome. Use when designing or fixing a user flow, empty state or error state.
- Unique value: Path from goal to outcome. Overlap: `interaction-design`.
- Verification: explicit step. Change: Added a concrete walk-through before handoff.

#### `interaction-design` — Refine

- Packs: `ui-ux`. Description: 125. Body: 1,398 → 1,500.
- Purpose and activation: Component states and transitions in product interfaces. Use when building forms, async actions, dialogs, menus or navigation.
- Unique value: States and transitions. Overlap: `ux-usability`, `aria-patterns`.
- Verification: explicit step. Change: Added failure, latency and double-click checks.

#### `design-system-practice` — Refine

- Packs: `ui-ux`, `creative-web`. Description: 156. Body: 1,276 → 1,304.
- Purpose and activation: Extend an existing UI system through discovery, semantic reuse and deliberate new primitives. Use before adding or changing UI components, tokens or styles.
- Unique value: Reuse before invention. Overlap: `ui-visual-design`.
- Verification: explicit step. Change: Added a check for raw values in the diff.

#### `ux-writing` — Refine

- Packs: `ui-ux`. Description: 114. Body: 1,213 → 1,255.
- Purpose and activation: Clear, consistent interface copy. Use when writing labels, errors, empty states, confirmations or onboarding text.
- Unique value: Interface copy per state. Overlap: `technical-writing`.
- Verification: explicit step. Change: Removed slogans; added a terminology check.

#### `visual-verification` — Keep

- Packs: `ui-ux`, `creative-web`. Description: 145. Body: 1,137.
- Purpose and activation: Run a bounded rendered-interface review when browser inspection is available, with honest static fallback. Use after a UI change, before handoff.
- Unique value: Bounded rendered review. Overlap: `verification`, `design-critique`.
- Verification: explicit step. Change: Unchanged.

### security

#### `secure-coding` — Refine

- Packs: `security`. Description: 134. Body: 1,074 → 1,114.
- Purpose and activation: Input validation, output encoding and least privilege. Use when handling untrusted input, queries, commands, paths or rendered output.
- Unique value: Trust boundaries and injection. Overlap: `auth-patterns`, `secrets-handling`.
- Verification: explicit step. Change: Added outbound requests, links in paths and fail-closed.

#### `secrets-handling` — Refine

- Packs: `security`. Description: 122. Body: 1,111 → 850.
- Purpose and activation: Keep credentials out of source, logs and client bundles. Use when code or configuration touches keys, tokens or passwords.
- Unique value: Storage, exposure and leaks. Overlap: `structured-logging`.
- Verification: explicit step. Change: Leak response is now ordered: revoke first.

#### `dependency-security` — Refine

- Packs: `security`. Description: 113 → 117. Body: 1,165 → 989.
- Purpose and activation: Vet, pin and update third-party packages. Use when installing or upgrading dependencies or responding to an advisory.
- Unique value: Trust, install scripts, advisories. Overlap: `dependency-hygiene`.
- Verification: explicit step. Change: Added look-alike names and reachability. Trigger separated from hygiene.

#### `auth-patterns` — Refine

- Packs: `security`. Description: 130. Body: 1,186 → 1,139.
- Purpose and activation: Server-side authentication and authorization. Use when touching login, sessions, tokens, permissions or access to user-owned data.
- Unique value: Object-level authorization, sessions. Overlap: `secure-coding`.
- Verification: explicit step. Change: Added object checks, token validation and four required tests.

### performance

#### `performance-profiling` — Refine

- Packs: `performance`. Description: 98. Body: 1,052 → 961.
- Purpose and activation: Measure, fix the dominant cost, confirm the gain. Use when something is slow or before optimizing.
- Unique value: Baseline, dominant cost, proof. Overlap: `query-performance`, `web-vitals`.
- Verification: explicit step. Change: Added wait time against CPU time and "revert if within noise".

#### `web-vitals` — Refine

- Packs: `performance`. Description: 125. Body: 1,124 → 1,099.
- Purpose and activation: Loading, interactivity and layout stability. Use when a web page is slow or shifting, or when adding heavy assets or scripts.
- Unique value: LCP, INP, CLS. Overlap: `performance-profiling`.
- Verification: explicit step. Change: **Correction:** it never named the metrics or thresholds.

#### `query-performance` — Refine

- Packs: `performance`. Description: 117. Body: 1,172.
- Purpose and activation: Query plans, indexes and access patterns. Use when database access is slow or when writing queries over large tables.
- Unique value: Plans, N+1, index design. Overlap: `schema-migrations` (building an index live).
- Verification: explicit step. Change: **Correction:** "most selective column first" replaced by equality, then range or sort.

### accessibility

#### `semantic-html` — Refine

- Packs: `accessibility`. Description: 121. Body: 1,132 → 1,073.
- Purpose and activation: Native elements and structure so accessibility works by default. Use when writing or reviewing markup, forms or headings.
- Unique value: Native elements and labels. Overlap: `aria-patterns`.
- Verification: explicit step. Change: Added form grouping, errors, tables and language.

#### `aria-patterns` — Extract references

- Packs: `accessibility`. Description: 133. Body: 1,154 → 1,414; reference 3,716.
- Purpose and activation: ARIA only where native semantics fall short, with accurate state. Use when building dialogs, menus, tabs, comboboxes or live regions.
- Unique value: Complete widget behavior. Overlap: `keyboard-navigation`.
- Verification: explicit step. Change: Contracts for eight widgets moved to a reference, which the body never contained before.

#### `keyboard-navigation` — Refine

- Packs: `accessibility`. Description: 101. Body: 1,140 → 1,219.
- Purpose and activation: Keyboard reachability, visible focus and escape routes. Use when building or auditing interactive UI.
- Unique value: Reach, order, focus after change. Overlap: `aria-patterns`.
- Verification: explicit step. Change: Added focus after removal or route change, covered focus and a test procedure.

### refactoring

#### `refactoring-safely` — Refine

- Packs: `refactoring`. Description: 108. Body: 1,043 → 897.
- Purpose and activation: Change structure without changing behavior, in reversible steps. Use when refactoring or restructuring code.
- Unique value: Behavior-preserving steps. Overlap: `legacy-code`.
- Verification: explicit step. Change: Added parallel replacement and "do not edit assertions".

#### `legacy-code` — Refine

- Packs: `refactoring`. Description: 93. Body: 1,192 → 998.
- Purpose and activation: Work safely where tests are weak or missing. Use before changing unfamiliar or untested code.
- Unique value: Characterization and seams. Overlap: `refactoring-safely`.
- Verification: explicit step. Change: Reordered as a procedure; warns about dynamic callers.

#### `dependency-hygiene` — Refine

- Packs: `refactoring`. Description: 111 → 122. Body: 1,167 → 1,035.
- Purpose and activation: A small, one-way dependency graph. Use when deciding whether to add or remove a package, or when untangling module cycles.
- Unique value: Whether to add; module direction. Overlap: `dependency-security`, `engineering-principles`.
- Verification: explicit step. Change: Trigger separated from security; added removal and update steps.

### documentation

#### `technical-writing` — Refine

- Packs: `documentation`. Description: 119. Body: 1,091 → 907.
- Purpose and activation: Documentation that answers the reader's question quickly. Use when writing or revising guides, READMEs or explanations.
- Unique value: One reader, one task, tested steps. Overlap: `api-documentation`, `ux-writing`.
- Verification: explicit step. Change: Added a verification step.

#### `api-documentation` — Refine

- Packs: `documentation`. Description: 123. Body: 1,161 → 1,025.
- Purpose and activation: Document an interface so callers need not read the source. Use when writing or updating API, CLI or library reference docs.
- Unique value: What a signature cannot say. Overlap: `technical-writing`, `api-design`.
- Verification: explicit step. Change: Now a checklist per operation; compare with the implementation.

#### `decision-records` — Refine

- Packs: `documentation`. Description: 136. Body: 1,148 → 899.
- Purpose and activation: Record costly-to-reverse decisions with context and consequences. Use when choosing a datastore, protocol, boundary or major dependency.
- Unique value: Context and rejected alternatives. Overlap: `technical-writing`.
- Verification: none; it is a judgement or reference guide. Change: Added a page layout and a rule against invented reasons.

### observability

#### `structured-logging` — Refine

- Packs: `observability`. Description: 99. Body: 1,171 → 1,113.
- Purpose and activation: Queryable logs with correlation context and no sensitive data. Use when adding or changing logging.
- Unique value: Fields, correlation, redaction. Overlap: `metrics-and-tracing`, `secrets-handling`.
- Verification: explicit step. Change: Added "log an error once", volume and log forging.

#### `metrics-and-tracing` — Refine

- Packs: `observability`. Description: 91. Body: 1,082 → 1,048.
- Purpose and activation: Metrics, traces and actionable alerts. Use when instrumenting a service or defining alerts.
- Unique value: Percentiles, label cost, alerts. Overlap: `structured-logging`.
- Verification: explicit step. Change: Added cardinality, sampling and firing an alert once.

#### `incident-response` — Refine

- Packs: `observability`. Description: 110. Body: 1,083 → 1,172.
- Purpose and activation: Mitigate first, diagnose second, review without blame. Use during or after a production outage or degradation.
- Unique value: Mitigation order and review. Overlap: `deployment-safety`, `systematic-debugging`.
- Verification: explicit step. Change: **Correction:** evidence does not always survive a restart; capture it first when quick.

### data

#### `data-modeling` — Refine

- Packs: `data`. Description: 113. Body: 1,246 → 1,167.
- Purpose and activation: Database schemas that reject invalid data. Use when designing tables, relationships, column types or constraints.
- Unique value: Constraints, cardinality, types. Overlap: `schema-migrations`, `typescript-modeling`.
- Verification: explicit step. Change: Trigger limited to databases; added keys and a refusal check.

#### `schema-migrations` — Extract references

- Packs: `data`. Description: 113. Body: 1,143 → 1,246; reference 3,372.
- Purpose and activation: Evolve a live schema without downtime or data loss. Use when writing or running a database migration or backfill.
- Unique value: Compatible steps on a live schema. Overlap: `data-modeling`, `deployment-safety`.
- Verification: explicit step. Change: PostgreSQL lock rules added as a reference, read only when relevant.

#### `transactions-and-consistency` — Refine

- Packs: `data`. Description: 110. Body: 1,192 → 1,162.
- Purpose and activation: Transaction boundaries and concurrent writes. Use when writes must succeed together or can race or be retried.
- Unique value: Races, isolation, idempotency. Overlap: `query-performance`.
- Verification: explicit step. Change: Added outbox, lost updates, deadlocks and a two-connection test.

### git

#### `commit-hygiene` — Refine

- Packs: `git`. Description: 101. Body: 1,097 → 904.
- Purpose and activation: One reviewable change per commit with a useful message. Use when committing or tidying local history.
- Unique value: Staging and messages. Overlap: `pull-requests`.
- Verification: explicit step. Change: Added the inspection before and after a commit.

#### `branching-strategy` — Refine

- Packs: `git`. Description: 120. Body: 1,096 → 1,004.
- Purpose and activation: Short-lived branches and continuous integration. Use when deciding how to branch, merge, rebase or gate unfinished work.
- Unique value: Branch lifetime, rebase or merge. Overlap: `worktree-workflow`, `deployment-safety`.
- Verification: none; it is a judgement or reference guide. Change: Added conflict, release-branch and safe-push rules.

#### `pull-requests` — Refine

- Packs: `git`. Description: 85. Body: 1,068 → 904.
- Purpose and activation: Size and describe changes for review. Use when preparing or splitting a pull request.
- Unique value: Size and description. Overlap: `commit-hygiene`, `requesting-code-review`.
- Verification: explicit step. Change: Added a description checklist.

### devops

#### `ci-pipelines` — Refine

- Packs: `devops`. Description: 95. Body: 1,092 → 1,042.
- Purpose and activation: Fast, reproducible, trusted CI. Use when creating or changing build, test or release workflows.
- Unique value: Order, reproducibility, trust. Overlap: `dependency-security`.
- Verification: explicit step. Change: Added token permissions, untrusted forks and action pinning, all absent before.

#### `containerization` — Refine

- Packs: `devops`. Description: 117. Body: 1,268 → 1,162.
- Purpose and activation: Small, reproducible, non-root container images. Use when writing or changing a Dockerfile or container runtime setup.
- Unique value: Image build and runtime. Overlap: `secrets-handling`.
- Verification: explicit step. Change: Added ignore file, build secrets, exec form and probe semantics.

#### `deployment-safety` — Refine

- Packs: `devops`. Description: 111. Body: 1,061 → 964.
- Purpose and activation: Small releases with a tested way back. Use when planning a rollout, feature flag, migration deploy or rollback.
- Unique value: Rollout and way back. Overlap: `incident-response`, `schema-migrations`.
- Verification: explicit step. Change: Added abort criteria and what a rollback cannot undo.

#### `infrastructure-as-code` — Refine

- Packs: `devops`. Description: 113. Body: 1,145 → 1,112.
- Purpose and activation: Declarative, versioned infrastructure. Use when changing Terraform, cloud resources or environment configuration.
- Unique value: Plans, state, replacement. Overlap: `secrets-handling`.
- Verification: explicit step. Change: Added replace and destroy review, state moves and approval before production.

### creative-web

#### `creative-direction` — Simplify

- Packs: `creative-web`. Description: 210 → 138. Body: 2,181 → 2,086.
- Purpose and activation: Choose one visual idea for an expressive website before writing components. Use before a new website, landing page or expressive redesign.
- Unique value: One concept from contrasting ones. Overlap: `ui-visual-design`.
- Verification: stop condition. Change: Removed text that repeated the description.

#### `web-composition` — Simplify

- Packs: `creative-web`. Description: 203 → 110. Body: 2,069 → 1,985.
- Purpose and activation: Page rhythm, asymmetry and responsive recomposition. Use when laying out a landing, product or editorial page.
- Unique value: Rhythm and recomposition. Overlap: `creative-direction`.
- Verification: stop condition. Change: Removed text that repeated the description.

#### `typographic-art-direction` — Simplify

- Packs: `creative-web`. Description: 185 → 118. Body: 1,965 → 1,856.
- Purpose and activation: Type as visual identity through roles, scale, measure and line breaks. Use when a website's character depends on type.
- Unique value: Type roles, scale, measure. Overlap: `ui-visual-design`.
- Verification: stop condition. Change: Removed text that repeated the description.

#### `visual-storytelling` — Simplify

- Packs: `creative-web`. Description: 201 → 127. Body: 1,988 → 1,925.
- Purpose and activation: Explain with diagrams, real output and transformations instead of feature cards. Use when a page must show how something works.
- Unique value: Showing a mechanism. Overlap: `web-composition`.
- Verification: stop condition. Change: Removed text that repeated the description.

#### `motion-art-direction` — Refine

- Packs: `creative-web`. Description: 196 → 147. Body: 2,036 → 1,980.
- Purpose and activation: Motion that explains cause, sequence and emphasis, with reduced-motion support. Use when a web experience will add animation beyond state feedback.
- Unique value: Meaningful motion. Overlap: `interaction-design`.
- Verification: explicit step. Change: States the boundary with state feedback.

#### `design-critique` — Simplify

- Packs: `creative-web`. Description: 177 → 109. Body: 1,951 → 1,896.
- Purpose and activation: One bounded critique that separates concept from generic defaults. Use after implementing an expressive page.
- Unique value: One bounded critique. Overlap: `visual-verification`.
- Verification: explicit step. Change: Removed text that repeated the description.

#### `design-reference-research` — Simplify

- Packs: `creative-web`. Description: 179 → 126. Body: 1,774 → 1,691.
- Purpose and activation: Gather references by concept and extract principles instead of copying layouts. Use when a creative direction needs grounding.
- Unique value: Principles instead of layouts. Overlap: `creative-direction`.
- Verification: stop condition. Change: Removed text that repeated the description.

