import type { ContextBudget } from "../config/schema.js";

/**
 * Compares static context sizes with the limits a project set. Pure arithmetic over bytes: nothing
 * here reads a file, and a size that could not be determined stays `unknown` instead of passing.
 */
export type BudgetMetric =
  | "catalogBytes"
  | "skillBodyBytes"
  | "totalSkillBodyBytes"
  | "residentInstructionBytes";

/**
 * `expected` is what the configuration resolves to, `installed` is what is on disk now, and
 * `project` is a file Agentyx does not write, such as `AGENTS.md`.
 */
export type BudgetBasis = "expected" | "installed" | "project";
export type BudgetStatus = "within" | "exceeded" | "unknown";

export interface BudgetItem {
  /** A Skill name or a project-relative path. */
  readonly name: string;
  /** `null` when the size could not be determined. */
  readonly bytes: number | null;
}

export interface BudgetMeasurement {
  readonly metric: BudgetMetric;
  /** `null` when the measurement does not depend on a provider. */
  readonly provider: string | null;
  readonly basis: BudgetBasis;
  readonly items: readonly BudgetItem[];
}

export interface BudgetCheck {
  /** Stable: metric, basis and provider. */
  readonly id: string;
  readonly metric: BudgetMetric;
  readonly provider: string | null;
  readonly basis: BudgetBasis;
  readonly status: BudgetStatus;
  readonly limitBytes: number;
  /** The total, or the largest single body for `skillBodyBytes`. `null` when unknown. */
  readonly actualBytes: number | null;
  /** Bytes over the limit; 0 unless exceeded. A lower bound when `undetermined` is not empty. */
  readonly overBytes: number;
  /** What to look at: each oversized body, or the largest contributors to an exceeded total. */
  readonly affected: readonly { readonly name: string; readonly bytes: number }[];
  /** Items whose size could not be determined. */
  readonly undetermined: readonly string[];
  /** How to address a violation. `null` when there is none. */
  readonly action: string | null;
}

export interface BudgetReport {
  readonly onExceeded: ContextBudget["onExceeded"];
  readonly status: BudgetStatus;
  readonly checks: readonly BudgetCheck[];
}

const LARGEST_CONTRIBUTORS = 5;

const ACTIONS: Readonly<Record<BudgetMetric, string>> = {
  catalogBytes:
    "Remove a pack or exclude Skills this project does not use, or shorten the descriptions of local Skills.",
  skillBodyBytes:
    "For a local Skill, move rarely needed detail into references/. For a built-in one, exclude it or raise the limit.",
  totalSkillBodyBytes: "Remove a pack or exclude Skills this project does not use.",
  residentInstructionBytes:
    "Move conditional workflows out of the always-loaded instruction files into a Skill or a scoped file.",
};
const INSTALLED_ACTION =
  " If only the installed copy is over, it was edited or is outdated: review it, then run agentyx sync.";

export function evaluateContextBudget(
  budget: ContextBudget,
  measurements: readonly BudgetMeasurement[],
): BudgetReport {
  const checks = measurements.flatMap((measurement): BudgetCheck[] => {
    const limitBytes = budget[measurement.metric];

    return limitBytes === undefined ? [] : [check(measurement, limitBytes)];
  });

  return {
    onExceeded: budget.onExceeded,
    status: checks.some((item) => item.status === "exceeded")
      ? "exceeded"
      : checks.some((item) => item.status === "unknown")
        ? "unknown"
        : "within",
    checks,
  };
}

function check(measurement: BudgetMeasurement, limitBytes: number): BudgetCheck {
  const { metric, provider, basis, items } = measurement;
  const known = items
    .flatMap(({ name, bytes }) => (bytes === null ? [] : [{ name, bytes }]))
    .sort((a, b) => b.bytes - a.bytes || (a.name < b.name ? -1 : 1));
  const undetermined = items.flatMap(({ name, bytes }) => (bytes === null ? [name] : [])).sort();
  const knownBytes =
    metric === "skillBodyBytes"
      ? (known[0]?.bytes ?? 0)
      : known.reduce((total, item) => total + item.bytes, 0);
  // What is known can already prove a violation; it can never prove compliance.
  const status: BudgetStatus =
    knownBytes > limitBytes ? "exceeded" : undetermined.length > 0 ? "unknown" : "within";

  return {
    id: [metric, basis, ...(provider === null ? [] : [provider])].join(":"),
    metric,
    provider,
    basis,
    status,
    limitBytes,
    actualBytes: status === "unknown" ? null : knownBytes,
    overBytes: status === "exceeded" ? knownBytes - limitBytes : 0,
    affected:
      status !== "exceeded"
        ? []
        : metric === "skillBodyBytes"
          ? known.filter((item) => item.bytes > limitBytes)
          : known.slice(0, LARGEST_CONTRIBUTORS),
    undetermined,
    action:
      status === "exceeded"
        ? `${ACTIONS[metric]}${basis === "installed" ? INSTALLED_ACTION : ""}`
        : null,
  };
}
