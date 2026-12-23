import type { UtilizationReport } from "../harness/utilization.js";
import type { InstructionFile } from "./instructions.js";
import type { EvidenceClass, ProviderContextLoading } from "./loading.js";
import type { TextOverlap } from "./overlap.js";

/**
 * An Agentyx review threshold, not a provider limit and not a verdict: past this, always-resident
 * guidance is worth a second look.
 */
export const RESIDENT_INSTRUCTION_REVIEW_BYTES = 8 * 1024;

export interface AuditRecommendation {
  /** Stable machine-readable identifier. */
  readonly code: string;
  readonly message: string;
  readonly evidence: {
    readonly class: EvidenceClass;
    readonly details: Readonly<Record<string, string | number | readonly string[]>>;
  };
}

export interface AuditProviderInput {
  readonly id: string;
  readonly name: string;
  readonly loading: ProviderContextLoading;
}

export interface RecommendationInput {
  readonly providers: readonly AuditProviderInput[];
  readonly instructions: readonly InstructionFile[];
  readonly skills: readonly {
    readonly name: string;
    readonly descriptionCharacters: number;
  }[];
  readonly overlaps: readonly TextOverlap[];
  readonly utilization: UtilizationReport | undefined;
  readonly additionalPacks: readonly string[];
}

export function recommendContextChanges(input: RecommendationInput): AuditRecommendation[] {
  const result: AuditRecommendation[] = [];
  const catalogCharacters = input.skills.reduce(
    (total, skill) => total + skill.name.length + skill.descriptionCharacters,
    0,
  );

  for (const provider of input.providers) {
    const resident = input.instructions.filter((file) =>
      file.providers.some((use) => use.id === provider.id && use.loading === "resident"),
    );
    const bytes = resident.reduce((total, file) => total + file.bytes, 0);
    const paths = resident.map((file) => file.path);
    const { maxBytes } = provider.loading.instructions;

    if (maxBytes !== undefined && bytes > maxBytes) {
      result.push({
        code: "instructions_exceed_provider_limit",
        message:
          `${provider.name}: resident project instructions are ${bytes} bytes, over the documented ` +
          `${maxBytes}-byte limit; content past it may not be loaded.`,
        evidence: { class: "exact-static", details: { provider: provider.id, bytes, paths } },
      });
    } else if (bytes >= RESIDENT_INSTRUCTION_REVIEW_BYTES) {
      result.push({
        code: "large_resident_instructions",
        message:
          `Project instructions (${paths.join(", ")}) contribute ${bytes} bytes of always-resident guidance for ` +
          `${provider.name}. Review whether conditional workflows can move to lazy Skills.`,
        evidence: {
          class: "exact-static",
          details: {
            provider: provider.id,
            bytes,
            reviewThresholdBytes: RESIDENT_INSTRUCTION_REVIEW_BYTES,
            paths,
          },
        },
      });
    }

    const limit = provider.loading.skillCatalogLimit;

    if (limit?.totalCharacters !== undefined && catalogCharacters > limit.totalCharacters) {
      result.push({
        code: "skill_catalog_over_documented_budget",
        message:
          `${provider.name}: Skill names and descriptions are ${catalogCharacters} characters. The ` +
          `documented fallback budget is ${limit.totalCharacters}; the provider may shorten or omit ` +
          "entries when it cannot use a window-based budget.",
        evidence: {
          class: "exact-static",
          details: { provider: provider.id, characters: catalogCharacters },
        },
      });
    }

    const { entryCharacters } = limit ?? {};

    if (entryCharacters !== undefined) {
      const long = input.skills
        .filter((skill) => skill.descriptionCharacters > entryCharacters)
        .map((skill) => skill.name);

      if (long.length > 0) {
        result.push({
          code: "skill_description_over_provider_limit",
          message: `${provider.name}: these Skill descriptions exceed the documented ${entryCharacters}-character cap: ${long.join(", ")}.`,
          evidence: { class: "exact-static", details: { provider: provider.id, skills: long } },
        });
      }
    }

    // A root-level AGENTS.md that this provider will not read is a silent loss of guidance.
    const shared = input.instructions.find((file) => file.path === "AGENTS.md");
    const { instructions } = provider.loading;

    if (
      shared !== undefined &&
      instructions.fallback?.includes("AGENTS.md") === true &&
      !shared.providers.some((use) => use.id === provider.id)
    ) {
      result.push({
        code: "shared_instructions_not_loaded",
        message:
          `${provider.name}: AGENTS.md is not read because a provider-specific instruction file ` +
          "takes its place and does not import it.",
        evidence: { class: "exact-static", details: { provider: provider.id, path: "AGENTS.md" } },
      });
    }
  }

  for (const overlap of input.overlaps) {
    const [first, ...rest] = overlap.sources;

    result.push({
      code:
        overlap.kind === "repeated-block"
          ? "repeated_instruction_block"
          : "substantial_text_overlap",
      message:
        overlap.kind === "repeated-block"
          ? `The same normalized text block appears in ${first} and ${rest.join(", ")}. Keep one copy.`
          : `${first} and ${rest.join(", ")} have substantial textual overlap. Review whether both are needed.`,
      evidence: {
        class: "exact-static",
        details: {
          sources: overlap.sources,
          characters: overlap.characters,
          removableBytes: overlap.removableBytes,
        },
      },
    });
  }

  for (const capability of input.utilization?.capabilities ?? []) {
    if (capability.state !== "dormant-candidate") continue;
    if (capability.kind !== "skill" && capability.kind !== "mcp") continue;

    const label = capability.kind === "skill" ? "Skill" : "MCP server";

    result.push({
      code: `dormant_${capability.kind}_candidate`,
      message:
        `${label} "${capability.name}" had zero observed activation in ` +
        `${capability.eligibleSessions} eligible sessions under the current harness. Review whether ` +
        "it belongs in the selected packs; no observed use does not prove it is unused.",
      evidence: {
        class: "measured",
        details: {
          name: capability.name,
          eligibleSessions: capability.eligibleSessions,
          observedSessions: capability.observedSessions,
        },
      },
    });
  }

  if (input.additionalPacks.length > 0) {
    result.push({
      code: "packs_beyond_detection",
      message:
        `Project detection does not recommend ${input.additionalPacks.join(", ")}. That can be ` +
        "intentional; review them only if you want a narrower harness.",
      evidence: { class: "exact-static", details: { packs: input.additionalPacks } },
    });
  }

  return result;
}
