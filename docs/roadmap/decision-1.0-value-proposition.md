# Decision: the Agentyx 1.0 promise is harness governance, not model improvement

Status: **accepted** in the provider and behavioral evidence closeout (branch
`eval/provider-evidence-closeout`, starting `main` `a9b4f28`, packages `0.28.1`). It answers
independent-audit finding AGX-AUD-008 and changes the 1.0 gate table in
[1.0-release.md](1.0-release.md). It is a reviewed change to the plan, not a reinterpretation of
an old result. This file records why.

## The question

Does Agentyx 1.0 need to claim:

- **A.** that agents produce more correct work, work faster, or use less context with Agentyx; or
- **B.** reproducible, reviewable, multi-provider harness governance, with model and behavioral
  benefits deliberately not claimed?

## Decision

**B — governance first.** The stable 1.0 contract is what Agentyx does to project state, and it
makes no claim about what a model does with that state.

The 1.0 promise is:

- one reviewed desired configuration (`.agentyx.json`) rendered into each supported provider's
  documented project-local locations;
- exact ownership: the lock records every path and entry Agentyx owns, and anything else is a
  conflict, never overwritten or deleted without `--force`;
- frozen restoration and mismatch refusal from a committed lock;
- reversible installation (`sync`, `install --prune`, `uninstall`) that preserves user content;
- offline, honest inspection (`doctor`, `audit`, `report`) that counts static bytes, never tokens,
  and keeps "unobservable" apart from "unused";
- a versioned record of what each provider was **observed** to discover, activate and use, with
  `unknown` left explicit.

Not promised, and not to be implied anywhere: better correctness, fewer interventions, faster
work, token or cost savings, or identical behavior across providers or models.

## Why B and not A

This decision follows the product's existing positioning. B is not chosen to avoid a hard test.

1. **The plan already described this outcome.** The roadmap's product outcome
   ([README](README.md)) is a project-local environment that is "understandable, reproducible,
   safe to change, and informed by the project's own working conventions", with "a small,
   documented body of evidence about instruction quality". It already says that Agentyx "does not
   promise identical behavior across models". The behavioral gate in R100-03 was an *internal
   release threshold* added on top of that outcome. It was never the product's stated purpose.
2. **The README already sells governance.** Since 0.27 it has said what Agentyx does (state
   management) and listed correctness gains and token savings as **not established**. Choosing A
   now would put back claims that were removed on purpose.
3. **Agentyx does not control what it would claim.** Skill bodies are guidance that a provider may
   or may not open, depending on its own loading rules and model. Agentyx can make the right file
   exist in the right place and prove that it did. It cannot make a model better. A 1.0 guarantee
   should cover what the software does.
4. **The evidence is null, and that is informative.** Benchmark v3 (84 valid runs) found no
   benefit category, a one-task Codex difference (18/21 baseline vs 17/21 treatment) and a Claude
   ceiling (21/21 both). The independent audit called it what it is: valuable null or negative
   evidence that shows neither benefit nor general harm. A new study could at best support a
   narrow, task-specific claim. It could not support a general 1.0 guarantee.
5. **The value an independent auditor did verify is governance value.** The audit found
   operational value ("shared reviewed state, predictable installation, recovery and context
   inventory") supported by executed lifecycle, lock and audit behavior. It recommended leading
   stable messaging with that value.

This conclusion would change if Agentyx started claiming, or users came to depend on, a measured
behavioral effect. Such a claim would need its own preregistered study, scoped to the tasks and
providers it measured. It belongs in a post-1.0 minor and does not block the 1.0 contract.

## What changes

- **R100-03** is closed as a **claims decision**. Its gate did **not** pass. The gate is
  **withdrawn** as a 1.0 requirement by this decision. It is not reinterpreted as passed. Benchmark
  v3 and its failed gate stay in
  [evals/results/2026-11-r100-03-v3](../../evals/results/2026-11-r100-03-v3/summary.md) exactly as
  recorded. The R100-03 task text in [0.10-validation.md](0.10-validation.md) stays as originally
  written.
- **1.0 gate table:** the row "Practical usefulness — R100-03's final evaluation gate passes" is
  replaced by "Behavioral claims — no behavioral or token benefit is claimed; the v3 result and this
  decision are linked from the README; a claims audit finds no implied benefit". The "Real
  projects" row keeps its requirement of real discovery evidence for every existing provider. It now
  points to the versioned provider runtime matrix.
- **AGX-AUD-008** is closed by narrowing the claims, with no positive benchmark behind it.
  Correctness improvement, intervention reduction and token or context savings remain
  **unproven**. They are stated as unproven, not as false.
- **No new behavioral study runs in this development.** One would need a preregistered design
  frozen before any run (see audit §17.3). That is optional research, not a 1.0 gate.

## What does not change

- **R100-04 still requires** three real-project pilots (already recorded), real provider
  discovery evidence for every supported provider, and at least one pilot run by an operator who is
  not the implementer. This decision lowers no evidence requirement about what Agentyx does.
- Static `audit`/`report` sizes remain bytes. Provider-reported context numbers are shown only where
  a provider reports them, and are never attributed to Agentyx when they include provider system
  context.
