# Built-in Skill audit — 0.27

Every built-in Skill in the 0.26 catalog, reviewed one by one on 2026-12-04. Sizes are bytes of the
installed `SKILL.md`. **Bytes are not tokens, and nothing here is a token-savings claim.**

## Totals

| Measure | Before | After |
| --- | --- | --- |
| Packs | 18 | 18 |
| Skills | 73 | 71 |
| `SKILL.md` bytes, whole catalog | 94043 | 95719 |
| Name + description bytes, whole catalog | 7535 | 10511 |

Refined descriptions: 67. Merged away: 2. Removed without a successor: 0.
Unchanged: 4. No Skill was classified reference-only.

The catalog got **larger** in bytes. Most descriptions named a topic but not the moment to load it;
adding that trigger costs catalog metadata, which some providers keep resident. This follows the
pilot finding that a lazily loaded Skill is only opened when its description gives a reason. That
finding was observed for `agentyx-project-context` only; its benefit for the other descriptions is
**not measured**.

## Method

Manual review of responsibility, conditionality, duplication, trigger, length and pack membership.
The deterministic overlap detector (identical normalized paragraphs of 120+ characters, or 60%
shared long lines) reported **no** overlap in either catalog: the two merges rest on review, not on
a textual measurement. Bodies of retained Skills were not rewritten; no evidence showed a length
problem.

## `agentyx-project-context`

Kept as one lazy Skill with its current description. Commands, constraints, code areas and
relationships are read at the same moment (before changing or verifying), so splitting them would add
catalog entries without adding a distinct trigger. Nothing is written into instruction files.

## Dogfood: this repository

Packs `technical`, `typescript`, `efficiency`, `agentic`; not installed, so there are no sessions or usage conclusions.

| Measure | Before | After |
| --- | --- | --- |
| Resolved Skills | 19 | 17 |
| Skill name + description bytes | 1812 | 2384 |
| Skill body bytes | 14328 | 13090 |
| MCP servers | codebase-memory (high) | codebase-memory (high) |
| Instruction bytes, resident/unknown | Codex 11310/0, Claude Code 12620/0, Kimi Code 0/11310, Qwen Code 11310/0 | Codex 10934/0, Claude Code 12244/0, Kimi Code 0/10934, Qwen Code 10934/0 |

Loading classifications (unchanged by this work; they come from provider documentation):

| Provider | Skill catalog | Skill bodies | MCP definitions | Context visibility |
| --- | --- | --- | --- | --- |
| Codex | bounded | on-demand | unknown | structured-run |
| Claude Code | bounded | on-demand | deferred | hook-observable |
| Kimi Code | unknown | unknown | provider-managed | unknown |
| Qwen Code | metadata-resident | on-demand | deferred | inspection-command |

Recommendations before: large_resident_instructions, large_resident_instructions, large_resident_instructions, packs_beyond_detection.
Recommendations after: large_resident_instructions, large_resident_instructions, large_resident_instructions, packs_beyond_detection.

The recommendations did not change. `AGENTS.md` lost only its token-frugal tooling section, which
the lazy `repo-ai-tooling` Skill already covers, and gained the audit command and one invariant. The
rest is architecture, safety rules and conventions needed in most changes, so it stays resident even
though it is above Agentyx's 8 KiB review threshold. `CLAUDE.md` and the provider bridges are
unchanged. `efficiency` and `agentic` are intentional workflow choices.

## Compatibility

`context-efficient-development` and `focused-verification` are removed, not aliased:

- an `exclude.skills` entry naming one fails with `unknown_excluded_capability`; delete the entry;
- a `localPacks` entry naming one fails as an unknown Skill; use `targeted-exploration` or
  `verification`;
- installed copies become stale lock entries that `agentyx sync` (or `install --prune`) removes;
  edited copies are kept as conflicts;
- a frozen install against an older lock is refused until a reviewed `sync` updates the lock.

## Benchmark

Skill descriptions and the `efficiency` pack changed. **Benchmark v3 remains historical failed
evidence and does not validate the treatment produced by this release.** R100-03 and R100-04 remain
pending.

## Per Skill

| Skill | Packs | Previous bytes | Decision | Final bytes | Rationale |
| --- | --- | --- | --- | --- | --- |
| `engineering-principles` | technical | 1246 | refine | 1256 | Design-level judgment; `code-quality` covers local edits. |
| `code-quality` | technical | 876 | refine | 920 | Local edits; kept separate from `engineering-principles`. |
| `api-design` | technical | 953 | refine | 1026 | Distinct, conditional responsibility; description now says when to load it. |
| `code-review` | technical | 666 | refine | 696 | Reviewer role; `requesting-code-review` is the author role. |
| `planning` | agentic | 1558 | refine | 1607 | Distinct from `brainstorming` (open requirements) by naming its trigger. |
| `systematic-debugging` | agentic | 1707 | refine | 1752 | Distinct, conditional responsibility; description now says when to load it. |
| `verification` | agentic | 1529 | refine | 1558 | Absorbs `focused-verification`; body unchanged because it already covered it. |
| `brainstorming` | agentic | 467 | refine | 538 | Distinct, conditional responsibility; description now says when to load it. |
| `parallel-work` | agentic | 479 | refine | 519 | Overlaps `subagent-driven-development` in part; kept because it applies without subagents. |
| `worktree-workflow` | agentic | 531 | refine | 566 | Small, strongly conditional: a good lazy candidate. |
| `subagent-driven-development` | agentic | 567 | refine | 639 | Provider-conditional delegation; see `parallel-work`. |
| `requesting-code-review` | agentic | 529 | refine | 587 | Author role; no merge. |
| `typescript-strict` | typescript | 852 | refine | 899 | Distinct, conditional responsibility; description now says when to load it. |
| `typescript-modeling` | typescript | 856 | refine | 884 | Distinct, conditional responsibility; description now says when to load it. |
| `typescript-modern` | typescript | 935 | refine | 993 | Distinct, conditional responsibility; description now says when to load it. |
| `rust-idiomatic-development` | rust | 2258 | keep | 2258 | Distinct, conditional responsibility; description already states its trigger. |
| `rust-filesystem-safety` | rust | 2440 | keep | 2440 | Distinct, conditional responsibility; description already states its trigger. |
| `rust-testing-portability` | rust | 1993 | keep | 1993 | Distinct, conditional responsibility; description already states its trigger. |
| `cargo-project-verification` | rust | 2311 | keep | 2311 | Distinct, conditional responsibility; description already states its trigger. |
| `angular-modern` | angular | 959 | refine | 1019 | Distinct, conditional responsibility; description now says when to load it. |
| `angular-signals` | angular | 758 | refine | 832 | Distinct, conditional responsibility; description now says when to load it. |
| `angular-architecture` | angular | 949 | refine | 1007 | Distinct, conditional responsibility; description now says when to load it. |
| `angular-testing` | angular | 794 | refine | 818 | Distinct, conditional responsibility; description now says when to load it. |
| `context-efficient-development` | efficiency | 805 | merge | removed | Discovery section restated `targeted-exploration`; iteration and completion restated `focused-verification`/`verification`. Its name also collided with this repository's own workflow Skill, so installing the dogfood harness reported a conflict. |
| `concise-output` | efficiency | 749 | refine (resident candidate) | 786 | Applies to every task, so a project that wants it always on should state it in its own instructions. Still shipped: Agentyx does not edit user instruction files. |
| `targeted-exploration` | efficiency | 705 | refine | 758 | Keeps the discovery half of the removed umbrella Skill. |
| `focused-verification` | efficiency | 700 | merge | removed | Narrow-check-then-full-gate and plain reporting are all in `verification`, now shared by `efficiency` and `agentic`. |
| `test-strategy` | testing | 1202 | refine | 1249 | Distinct, conditional responsibility; description now says when to load it. |
| `test-doubles` | testing | 1116 | refine | 1141 | Distinct, conditional responsibility; description now says when to load it. |
| `e2e-testing` | testing | 1163 | refine | 1202 | Distinct, conditional responsibility; description now says when to load it. |
| `flaky-tests` | testing | 1088 | refine | 1139 | Distinct, conditional responsibility; description now says when to load it. |
| `ui-visual-design` | ui-ux | 1893 | refine | 1928 | Distinct, conditional responsibility; description now says when to load it. |
| `ux-usability` | ui-ux | 1439 | refine | 1480 | Distinct, conditional responsibility; description now says when to load it. |
| `interaction-design` | ui-ux | 1535 | refine | 1572 | Distinct, conditional responsibility; description now says when to load it. |
| `design-system-practice` | ui-ux, creative-web | 1422 | refine | 1485 | Correctly shared by `ui-ux` and `creative-web`. |
| `ux-writing` | ui-ux | 1335 | refine | 1368 | Distinct, conditional responsibility; description now says when to load it. |
| `visual-verification` | ui-ux, creative-web | 1293 | refine | 1332 | Correctly shared by `ui-ux` and `creative-web`. |
| `creative-direction` | creative-web | 2366 | refine | 2440 | Distinct, conditional responsibility; description now says when to load it. |
| `web-composition` | creative-web | 2260 | refine | 2318 | Distinct, conditional responsibility; description now says when to load it. |
| `typographic-art-direction` | creative-web | 2161 | refine | 2206 | Distinct, conditional responsibility; description now says when to load it. |
| `visual-storytelling` | creative-web | 2189 | refine | 2239 | Distinct, conditional responsibility; description now says when to load it. |
| `motion-art-direction` | creative-web | 2215 | refine | 2283 | Distinct, conditional responsibility; description now says when to load it. |
| `design-critique` | creative-web | 2131 | refine | 2174 | Distinct, conditional responsibility; description now says when to load it. |
| `design-reference-research` | creative-web | 1962 | refine | 2009 | Distinct, conditional responsibility; description now says when to load it. |
| `secure-coding` | security | 1189 | refine | 1252 | Distinct, conditional responsibility; description now says when to load it. |
| `secrets-handling` | security | 1214 | refine | 1280 | Distinct, conditional responsibility; description now says when to load it. |
| `dependency-security` | security | 1273 | refine | 1328 | Vetting and advisories; see `dependency-hygiene`. |
| `auth-patterns` | security | 1302 | refine | 1360 | Distinct, conditional responsibility; description now says when to load it. |
| `performance-profiling` | performance | 1157 | refine | 1202 | Distinct, conditional responsibility; description now says when to load it. |
| `web-vitals` | performance | 1233 | refine | 1290 | Distinct, conditional responsibility; description now says when to load it. |
| `query-performance` | performance | 1296 | refine | 1337 | Distinct, conditional responsibility; description now says when to load it. |
| `semantic-html` | accessibility | 1244 | refine | 1297 | Distinct, conditional responsibility; description now says when to load it. |
| `aria-patterns` | accessibility | 1273 | refine | 1331 | Distinct, conditional responsibility; description now says when to load it. |
| `keyboard-navigation` | accessibility | 1258 | refine | 1291 | Distinct, conditional responsibility; description now says when to load it. |
| `refactoring-safely` | refactoring | 1156 | refine | 1200 | Distinct, conditional responsibility; description now says when to load it. |
| `legacy-code` | refactoring | 1292 | refine | 1327 | Distinct, conditional responsibility; description now says when to load it. |
| `dependency-hygiene` | refactoring | 1278 | refine | 1327 | Structure and removal; `dependency-security` covers vetting. Different packs. |
| `technical-writing` | documentation | 1202 | refine | 1258 | Distinct, conditional responsibility; description now says when to load it. |
| `api-documentation` | documentation | 1281 | refine | 1332 | Distinct, conditional responsibility; description now says when to load it. |
| `decision-records` | documentation | 1270 | refine | 1331 | Distinct, conditional responsibility; description now says when to load it. |
| `structured-logging` | observability | 1293 | refine | 1319 | Distinct, conditional responsibility; description now says when to load it. |
| `metrics-and-tracing` | observability | 1200 | refine | 1223 | Distinct, conditional responsibility; description now says when to load it. |
| `incident-response` | observability | 1195 | refine | 1241 | Distinct, conditional responsibility; description now says when to load it. |
| `data-modeling` | data | 1346 | refine | 1403 | Distinct, conditional responsibility; description now says when to load it. |
| `schema-migrations` | data | 1242 | refine | 1304 | Distinct, conditional responsibility; description now says when to load it. |
| `transactions-and-consistency` | data | 1320 | refine | 1361 | Distinct, conditional responsibility; description now says when to load it. |
| `commit-hygiene` | git | 1208 | refine | 1243 | Distinct, conditional responsibility; description now says when to load it. |
| `branching-strategy` | git | 1198 | refine | 1265 | Distinct, conditional responsibility; description now says when to load it. |
| `pull-requests` | git | 1170 | refine | 1197 | Distinct, conditional responsibility; description now says when to load it. |
| `ci-pipelines` | devops | 1191 | refine | 1230 | Distinct, conditional responsibility; description now says when to load it. |
| `containerization` | devops | 1377 | refine | 1432 | Distinct, conditional responsibility; description now says when to load it. |
| `deployment-safety` | devops | 1166 | refine | 1220 | Distinct, conditional responsibility; description now says when to load it. |
| `infrastructure-as-code` | devops | 1277 | refine | 1311 | Distinct, conditional responsibility; description now says when to load it. |
