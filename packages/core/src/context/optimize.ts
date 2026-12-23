import type { UtilizationReport } from "../harness/utilization.js";
import type { BudgetReport } from "./budget.js";
import type { EvidenceClass } from "./loading.js";
import type { InternalRepeat, VerificationOverlap } from "./overlap.js";
import type { AuditRecommendation } from "./recommendations.js";
import type { TextMeasure } from "./text.js";

/** Review prompts, not limits: sizes past which a second look usually pays off. */
export const SKILL_BODY_REVIEW_BYTES = 8 * 1024;
export const SKILL_DESCRIPTION_REVIEW_CHARACTERS = 400;

/** Where the bytes of an estimate live. They cost very different things, so they are never summed. */
export type ReductionSurface = "resident" | "catalog" | "lazy-body" | "static";

export interface Optimization {
  /** Stable across runs: the diagnostic code plus the entity it is about. */
  readonly id: string;
  readonly code: string;
  readonly affected: {
    readonly kind: "instructions" | "skill" | "mcp" | "pack" | "provider" | "budget" | "text";
    readonly names: readonly string[];
  };
  readonly evidence: {
    readonly class: EvidenceClass;
    readonly details: Readonly<Record<string, string | number | readonly string[]>>;
  };
  readonly reason: string;
  readonly action: string;
  /** Static UTF-8 bytes, or `null` when the reduction depends on how the text is rewritten. */
  readonly estimatedReduction: {
    readonly bytes: number;
    readonly surface: ReductionSurface;
  } | null;
  /**
   * `high`: a counted fact with a direct remedy. `medium`: a counted fact whose remedy needs
   * judgment. `low`: a heuristic that may well describe an intentional choice.
   */
  readonly confidence: "high" | "medium" | "low";
}

export interface OptimizationSkill {
  readonly name: string;
  readonly packs: readonly string[];
  readonly descriptionCharacters: number;
  readonly metadata: TextMeasure;
  readonly body: TextMeasure;
  readonly references: number;
}

export interface InstalledDifference {
  readonly path: string;
  readonly skill: string;
  readonly status: string;
  /** Installed minus expected body bytes, or the whole installed file when nothing expects it. */
  readonly extraBytes: number;
}

export interface OptimizationInput {
  readonly recommendations: readonly AuditRecommendation[];
  readonly skills: readonly OptimizationSkill[];
  /** Every capability each resolved pack contributes, as `kind:name`. */
  readonly packCapabilities: ReadonlyMap<string, readonly string[]>;
  readonly internalRepeats: readonly InternalRepeat[];
  readonly verificationOverlaps: readonly VerificationOverlap[];
  readonly installed: readonly InstalledDifference[];
  readonly budget: BudgetReport | null;
  readonly utilization: UtilizationReport | undefined;
}

export interface OptimizationResult {
  readonly recommendations: readonly Optimization[];
  /** Questions that were not answered, so silence is not read as "nothing to improve". */
  readonly notEvaluated: readonly { readonly analysis: string; readonly reason: string }[];
}

/**
 * Turns audit evidence into reviewable suggestions. Pure and read-only: it applies nothing, and
 * each suggestion stands alone — estimates can cover the same bytes and must not be added up.
 */
export function suggestOptimizations(input: OptimizationInput): OptimizationResult {
  const found: Optimization[] = [];
  const add = (item: Omit<Optimization, "id">): void => {
    found.push({ id: `${item.code}:${item.affected.names.join("+")}`, ...item });
  };
  const skills = new Map(input.skills.map((skill) => [skill.name, skill]));

  for (const check of input.budget?.checks ?? []) {
    if (check.status !== "exceeded") continue;

    found.push({
      id: `context_budget_exceeded:${check.id}`,
      code: "context_budget_exceeded",
      affected: { kind: "budget", names: check.affected.map((item) => item.name) },
      evidence: {
        class: "exact-static",
        details: {
          metric: check.metric,
          basis: check.basis,
          ...(check.provider === null ? {} : { provider: check.provider }),
          limitBytes: check.limitBytes,
          actualBytes: check.actualBytes ?? 0,
        },
      },
      reason: `${check.metric} is ${check.overBytes} bytes over this project's own limit.`,
      action: check.action ?? "",
      estimatedReduction: {
        bytes: check.overBytes,
        surface:
          check.metric === "catalogBytes"
            ? "catalog"
            : check.metric === "residentInstructionBytes"
              ? "resident"
              : "lazy-body",
      },
      confidence: "high",
    });
  }

  for (const recommendation of input.recommendations) {
    add(fromAudit(recommendation, skills));
  }

  for (const repeat of input.internalRepeats) {
    add({
      code: "repeated_section",
      affected: { kind: "text", names: [repeat.id] },
      evidence: { class: "exact-static", details: { copies: repeat.copies } },
      reason: `${repeat.id} contains the same long paragraph more than once.`,
      action: "Keep one copy and refer to it by heading.",
      estimatedReduction: { bytes: repeat.removableBytes, surface: "static" },
      confidence: "high",
    });
  }

  for (const { sources, commands } of input.verificationOverlaps) {
    add({
      code: "duplicate_verification_workflow",
      affected: { kind: "text", names: [...sources].sort() },
      evidence: { class: "exact-static", details: { sharedCommands: commands } },
      reason: `${sources.join(" and ")} spell out ${commands} identical verification commands.`,
      action:
        "Name the commands in one place, such as context.commands or one Skill, and point the other at it.",
      estimatedReduction: null,
      confidence: "medium",
    });
  }

  for (const skill of input.skills) {
    if (skill.descriptionCharacters > SKILL_DESCRIPTION_REVIEW_CHARACTERS) {
      add({
        code: "long_skill_description",
        affected: { kind: "skill", names: [skill.name] },
        evidence: {
          class: "exact-static",
          details: {
            characters: skill.descriptionCharacters,
            reviewThresholdCharacters: SKILL_DESCRIPTION_REVIEW_CHARACTERS,
          },
        },
        reason:
          "Descriptions are what providers list up front, so each one costs catalog space in every session.",
        action:
          "Keep the purpose and the trigger; move the rest into the body. Keep the length if it prevents wrong activation.",
        estimatedReduction: null,
        confidence: "low",
      });
    }

    if (skill.body.bytes > SKILL_BODY_REVIEW_BYTES) {
      add({
        code: skill.references === 0 ? "progressive_disclosure_candidate" : "large_skill_body",
        affected: { kind: "skill", names: [skill.name] },
        evidence: {
          class: "exact-static",
          details: { bytes: skill.body.bytes, reviewThresholdBytes: SKILL_BODY_REVIEW_BYTES },
        },
        reason: "The whole body is loaded whenever the Skill is used.",
        action:
          "Move material only some tasks need into references/*.md and link it from SKILL.md, keeping the essential procedure in place.",
        estimatedReduction: null,
        confidence: "medium",
      });
    }
  }

  for (const [pack, capabilities] of input.packCapabilities) {
    const others = new Set(
      [...input.packCapabilities].flatMap(([name, items]) => (name === pack ? [] : items)),
    );

    if (capabilities.length > 0 && capabilities.every((item) => others.has(item))) {
      add({
        code: "redundant_pack",
        affected: { kind: "pack", names: [pack] },
        evidence: { class: "exact-static", details: { capabilities } },
        reason: `Every capability of ${pack} is also contributed by another selected pack.`,
        action:
          "Removing it changes nothing that is installed; keep it if it documents intent. Remove one redundant pack at a time.",
        // Shared capabilities are installed once, so there is nothing to save.
        estimatedReduction: { bytes: 0, surface: "static" },
        confidence: "high",
      });
    }
  }

  for (const file of input.installed) {
    if (file.status === "stale") {
      add({
        code: "stale_installed_skill",
        affected: { kind: "skill", names: [file.path] },
        evidence: { class: "exact-static", details: { skill: file.skill } },
        reason: "The configuration no longer resolves this file, but it is still installed.",
        action: "Review agentyx sync --dry-run, then run agentyx sync to remove it.",
        estimatedReduction: { bytes: file.extraBytes, surface: "static" },
        confidence: "high",
      });
    } else if (file.status === "modified" && file.extraBytes > 0) {
      add({
        code: "installed_skill_larger_than_expected",
        affected: { kind: "skill", names: [file.path] },
        evidence: {
          class: "exact-static",
          details: { skill: file.skill, extraBytes: file.extraBytes },
        },
        reason: "The installed copy was edited and is larger than the definition it came from.",
        action:
          "Keep the edit in a local Skill if you need it; otherwise restore the original with agentyx install --force after reviewing the difference.",
        estimatedReduction: { bytes: file.extraBytes, surface: "static" },
        confidence: "medium",
      });
    }
  }

  return { recommendations: found, notEvaluated: notEvaluated(input.utilization) };
}

function notEvaluated(
  utilization: UtilizationReport | undefined,
): OptimizationResult["notEvaluated"] {
  const skills = (utilization?.capabilities ?? []).filter((item) => item.kind === "skill");
  const judged = skills.some(
    (item) => item.state === "observed" || item.state === "dormant-candidate",
  );
  const unobservable = skills.length > 0 && skills.every((item) => item.state === "unobservable");

  return [
    {
      analysis: "runtime-tokens",
      reason:
        "Agentyx runs no model. Every estimate is static bytes and none is converted to tokens.",
    },
    ...(judged
      ? []
      : [
          {
            analysis: "skill-usage",
            reason: unobservable
              ? "Skill use cannot be observed for the targeted providers here, so nothing is said about unused Skills."
              : "There are not enough comparable sessions, so nothing is said about unused Skills.",
          },
        ]),
  ];
}

type Remedy = Pick<Optimization, "affected" | "action" | "estimatedReduction" | "confidence">;

/** Audit already decided what is worth saying; this adds what to do about it. */
function fromAudit(
  { code, message, evidence }: AuditRecommendation,
  skills: ReadonlyMap<string, OptimizationSkill>,
): Omit<Optimization, "id"> {
  return { code, evidence, reason: message, ...remedy(code, evidence.details, skills) };
}

function remedy(
  code: string,
  details: AuditRecommendation["evidence"]["details"],
  skills: ReadonlyMap<string, OptimizationSkill>,
): Remedy {
  const names = (key: string): readonly string[] => {
    const value = details[key];

    return Array.isArray(value) ? value : value === undefined ? [] : [String(value)];
  };
  const provider = names("provider");
  const metadataBytes = (skillNames: readonly string[]): number =>
    skillNames.reduce((total, name) => total + (skills.get(name)?.metadata.bytes ?? 0), 0);

  switch (code) {
    case "large_resident_instructions":
      return {
        affected: { kind: "instructions", names: [...provider, ...names("paths")] },
        action:
          "Keep invariants every task needs; move conditional workflows into a local Skill or a scoped instruction file.",
        estimatedReduction: null,
        confidence: "medium",
      };
    case "instructions_exceed_provider_limit":
      return {
        affected: { kind: "instructions", names: [...provider, ...names("paths")] },
        action: "Shorten or split the instruction files until they fit the documented limit.",
        estimatedReduction: null,
        confidence: "high",
      };
    case "skill_catalog_over_documented_budget":
      return {
        affected: { kind: "provider", names: provider },
        action: "Remove packs or exclude Skills this project does not need for this provider.",
        estimatedReduction: null,
        confidence: "medium",
      };
    case "skill_description_over_provider_limit":
      return {
        affected: { kind: "skill", names: [...provider, ...names("skills")] },
        action: "Shorten these descriptions so the provider does not cut off the trigger.",
        estimatedReduction: null,
        confidence: "high",
      };
    case "shared_instructions_not_loaded":
      return {
        affected: { kind: "instructions", names: [...provider, ...names("path")] },
        action:
          "Import AGENTS.md from the provider's own instruction file, or move its content there.",
        estimatedReduction: null,
        confidence: "high",
      };
    case "repeated_instruction_block":
    case "substantial_text_overlap":
      return {
        affected: { kind: "text", names: names("sources") },
        action:
          "Keep the text where it is needed first and refer to it from the other place. Keep both only when different providers read them.",
        estimatedReduction: {
          bytes: Number(details.removableBytes ?? 0),
          surface: "static",
        },
        confidence: code === "repeated_instruction_block" ? "high" : "medium",
      };
    case "dormant_skill_candidate":
      return {
        affected: { kind: "skill", names: names("name") },
        action: "Ask whether the work it covers happens here; if not, add it to exclude.skills.",
        estimatedReduction: { bytes: metadataBytes(names("name")), surface: "catalog" },
        confidence: "medium",
      };
    case "dormant_mcp_candidate":
      return {
        affected: { kind: "mcp", names: names("name") },
        action:
          "Ask whether the server is needed here; if not, disable it or add it to exclude.mcpServers.",
        estimatedReduction: null,
        confidence: "medium",
      };
    case "packs_beyond_detection": {
      const packs = names("packs");
      const exclusive = [...skills.values()].filter(
        (skill) => skill.packs.length > 0 && skill.packs.every((pack) => packs.includes(pack)),
      );

      return {
        affected: { kind: "pack", names: packs },
        action: "Keep packs chosen on purpose. Remove one only if its Skills never apply here.",
        estimatedReduction: {
          bytes: metadataBytes(exclusive.map((skill) => skill.name)),
          surface: "catalog",
        },
        confidence: "low",
      };
    }
    default:
      return {
        affected: { kind: "provider", names: provider },
        action: "Review the evidence.",
        estimatedReduction: null,
        confidence: "low",
      };
  }
}
