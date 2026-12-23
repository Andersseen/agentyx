import { builtInAdapterRegistry, type InstalledSkillInspection } from "@agentyx/adapters";
import {
  type AgentyxProject,
  type AuditRecommendation,
  type BudgetReport,
  builtInAgentRegistry,
  builtInSkillRegistry,
  type ContextVisibility,
  deriveCapabilityProvenance,
  discoverInstructionFiles,
  type EvidenceClass,
  evaluateContextBudget,
  findTextOverlaps,
  formatSkillMarkdown,
  type HarnessFootprint,
  type InstructionFile,
  type McpDefinitionLoading,
  measureText,
  type OverlapSource,
  type ProviderContextLoading,
  type ResolvedAgentyxConfig,
  recommendContextChanges,
  type SkillBodyLoading,
  type SkillCatalogLoading,
  sumMeasures,
  type TextMeasure,
  type TextOverlap,
  UNKNOWN_CONTEXT_LOADING,
  type UtilizationReport,
} from "@agentyx/core";
import type { HarnessReports } from "../commands/doctor-harness.js";
import { cliVersion } from "../version.js";
import {
  type AuditInstalled,
  budgetMeasurements,
  measureReferences,
  summarizeInstalled,
} from "./installed.js";

/** Version of the `agentyx audit --json` contract. */
export const AUDIT_SCHEMA_VERSION = 1;

export type InstallationState = "installed" | "pending" | "not-installed" | "unreadable-lock";

export interface AuditSkill {
  readonly name: string;
  readonly packs: readonly string[];
  readonly shared: boolean;
  /** Characters of the description, the part a provider may keep resident. */
  readonly descriptionCharacters: number;
  /** Name plus description. */
  readonly metadata: TextMeasure;
  /** The instruction body, loaded when the Skill is used (where the provider does so). */
  readonly body: TextMeasure;
  /** Supporting files, read only when the body points to them. Not part of `body`. */
  readonly references: { readonly count: number; readonly bytes: number };
}

export interface AuditProvider {
  readonly id: string;
  readonly name: string;
  readonly instructions: {
    readonly evidence: EvidenceClass;
    readonly residentBytes: number;
    readonly scopedBytes: number;
    readonly unknownLoadingBytes: number;
    readonly files: readonly string[];
  };
  readonly loading: {
    readonly skillCatalog: SkillCatalogLoading;
    readonly skillBody: SkillBodyLoading;
    readonly mcpDefinitions: McpDefinitionLoading;
    readonly visibility: ContextVisibility;
    readonly inspectionCommand: string | null;
    readonly limitations: readonly string[];
    readonly references: readonly string[];
    readonly reviewed: string | null;
  };
}

export interface AuditMeasurement {
  readonly provider: string;
  readonly metric: "cold-start-context" | "resumed-session-context";
  readonly evidence: EvidenceClass;
  /** Provider tokens. Present only with `provider-reported` evidence. */
  readonly tokens: number | null;
  readonly note: string;
}

export interface AuditReport {
  readonly schemaVersion: typeof AUDIT_SCHEMA_VERSION;
  readonly agentyxVersion: string;
  readonly project: {
    readonly name: string | null;
    readonly configured: boolean;
    readonly installation: InstallationState;
    readonly targets: readonly string[];
  };
  readonly providers: readonly AuditProvider[];
  readonly instructions: {
    readonly evidence: EvidenceClass;
    readonly files: readonly InstructionFile[];
  };
  readonly harness: {
    readonly footprint: HarnessFootprint | null;
    readonly packs: readonly {
      readonly name: string;
      readonly configured: boolean;
      readonly recommended: boolean;
      readonly skills: readonly string[];
      readonly sharedSkills: readonly string[];
    }[];
    /** Canonical agent definitions, before provider rendering. */
    readonly agents: {
      readonly count: number;
      readonly metadata: TextMeasure;
      readonly instructions: TextMeasure;
    };
  };
  /** What the configuration resolves to, whatever is on disk. See `installed` for the files. */
  readonly skills: {
    readonly evidence: EvidenceClass;
    readonly count: number;
    readonly metadata: TextMeasure;
    readonly bodies: TextMeasure;
    readonly items: readonly AuditSkill[];
  };
  /** The Skill files actually present, and how they differ from `skills`. */
  readonly installed: AuditInstalled;
  /** `null` when the project sets no `contextBudget`. */
  readonly budget: BudgetReport | null;
  readonly mcp: {
    readonly evidence: EvidenceClass;
    readonly note: string;
    readonly servers: HarnessFootprint["contextSurface"]["servers"];
  };
  readonly overlaps: readonly TextOverlap[];
  readonly observations: {
    readonly currentBaselineSessions: number;
    readonly negativeEvidence: UtilizationReport["negativeEvidence"];
    readonly providers: readonly {
      readonly id: string;
      readonly visibility: "strong" | "partial" | "unavailable";
      readonly coverage: "active" | "partial" | "unavailable";
      readonly currentBaselineSessions: number;
      readonly skillUseObservable: boolean;
    }[];
    readonly capabilities: readonly {
      readonly kind: string;
      readonly name: string;
      readonly state: string;
      readonly observedSessions: number;
      readonly eligibleSessions: number;
    }[];
  };
  readonly measurements: readonly AuditMeasurement[];
  readonly recommendations: readonly AuditRecommendation[];
}

export interface AuditModelInput {
  readonly cwd: string;
  readonly project: AgentyxProject | undefined;
  readonly resolved: ResolvedAgentyxConfig | undefined;
  readonly recommendedPacks: readonly string[];
  readonly installation: InstallationState;
  readonly harness: HarnessReports;
  readonly inspection: InstalledSkillInspection;
}

/** The report plus the texts it was measured from, which stay in the process. */
export interface AuditAnalysis {
  readonly report: AuditReport;
  readonly project: AgentyxProject | undefined;
  readonly harness: HarnessReports;
  /** Never serialize these. */
  readonly texts: readonly OverlapSource[];
}

export async function buildAuditModel(input: AuditModelInput): Promise<AuditAnalysis> {
  const { project, resolved, harness } = input;
  const targets = resolved?.targets ?? [];
  // Without configured targets every known provider is shown: instructions exist regardless.
  const known = targets.filter((target) => builtInAdapterRegistry.has(target));
  const adapters = (known.length > 0 ? known : builtInAdapterRegistry.ids).map((id) => {
    const adapter = builtInAdapterRegistry.get(id);
    const loading: ProviderContextLoading = adapter.capabilities.context ?? UNKNOWN_CONTEXT_LOADING;

    return { id, name: adapter.name, loading };
  });
  const context = project?.config.context;
  const instructions = await discoverInstructionFiles({
    projectDir: input.cwd,
    providers: adapters.map(({ id, loading }) => ({ id, surface: loading.instructions })),
    directories: [
      ...(context?.areas.map((area) => area.path) ?? []),
      ...Object.values(context?.commands ?? {}).map((command) => command.cwd),
    ],
  });

  const provenance =
    project === undefined || resolved === undefined
      ? []
      : deriveCapabilityProvenance(resolved.resolvedPacks, project.packRegistry);
  const packsOf = (name: string): readonly string[] =>
    provenance.find((entry) => entry.kind === "skill" && entry.name === name)?.packs ?? [];
  const registry = project?.skillRegistry ?? builtInSkillRegistry;
  const definitions = (resolved?.skills ?? []).map((name) => registry.get(name));
  const skills = definitions.map((skill): AuditSkill => {
    const packs = packsOf(skill.name);

    return {
      name: skill.name,
      packs,
      shared: packs.length > 1,
      descriptionCharacters: [...skill.description].length,
      metadata: measureText(`${skill.name}\n${skill.description}`),
      body: measureText(skill.content),
      references: measureReferences(skill.references),
    };
  });

  // Paths and Skill names are the only identifiers an overlap carries; the text never leaves here.
  const texts = [
    ...[...instructions.contents].map(([path, text]) => ({ id: path, text })),
    ...definitions.map((skill) => ({
      id: `skill:${skill.name}`,
      text: formatSkillMarkdown(skill),
    })),
  ];
  const overlaps = findTextOverlaps(texts);
  const installed = summarizeInstalled(input.inspection, known);
  const budget = project?.config.contextBudget;

  const configured = new Set(project?.config.packs ?? []);
  const recommended = new Set(input.recommendedPacks);
  const packs = (resolved?.resolvedPacks ?? []).map((name) => {
    const members = skills.filter((skill) => skill.packs.includes(name));

    return {
      name,
      configured: configured.has(name),
      recommended: recommended.has(name),
      skills: members.map((skill) => skill.name),
      sharedSkills: members.filter((skill) => skill.shared).map((skill) => skill.name),
    };
  });

  const providers = adapters.map(({ id, name, loading }): AuditProvider => {
    const own = instructions.files.flatMap((file) => {
      const use = file.providers.find((entry) => entry.id === id);

      return use === undefined ? [] : [{ file, loading: use.loading }];
    });
    const bytes = (kind: "resident" | "scoped" | "unknown"): number =>
      sumMeasures(own.filter((entry) => entry.loading === kind).map((entry) => entry.file)).bytes;

    return {
      id,
      name,
      instructions: {
        evidence: "exact-static",
        residentBytes: bytes("resident"),
        scopedBytes: bytes("scoped"),
        unknownLoadingBytes: bytes("unknown"),
        files: own.map((entry) => entry.file.path),
      },
      loading: {
        skillCatalog: loading.skillCatalog,
        skillBody: loading.skillBody,
        mcpDefinitions: loading.mcpDefinitions,
        visibility: loading.visibility,
        inspectionCommand: loading.inspectionCommand ?? null,
        limitations: loading.limitations,
        references: loading.references,
        reviewed: loading.reviewed === "" ? null : loading.reviewed,
      },
    };
  });

  const measurements = adapters.flatMap(({ id, loading }): AuditMeasurement[] => {
    const tokens = harness.observation.providers.find(
      (provider) => provider.id === id,
    )?.lastReportedContextTokens;

    return [
      {
        provider: id,
        metric: "cold-start-context",
        evidence: "unavailable",
        tokens: null,
        note: "Agentyx runs no provider session, so fresh-session context is not measured.",
      },
      {
        provider: id,
        metric: "resumed-session-context",
        evidence: tokens === undefined ? "unavailable" : "provider-reported",
        tokens: tokens ?? null,
        note:
          loading.hookContextMeaning === undefined
            ? "Agentyx records no context size for this provider."
            : `${loading.hookContextMeaning} May include provider-owned context.`,
      },
    ];
  });

  const agents = (resolved?.agents ?? []).map((name) => builtInAgentRegistry.get(name));
  const footprint = resolved === undefined ? null : harness.harness.footprint;
  const utilization = harness.utilization;

  const report: AuditReport = {
    schemaVersion: AUDIT_SCHEMA_VERSION,
    agentyxVersion: cliVersion,
    project: {
      name: project?.config.project?.name ?? null,
      configured: project !== undefined,
      installation: input.installation,
      targets,
    },
    providers,
    instructions: { evidence: "exact-static", files: instructions.files },
    harness: {
      footprint,
      packs,
      agents: {
        count: agents.length,
        metadata: sumMeasures(
          agents.map((agent) => measureText(`${agent.name}\n${agent.description}`)),
        ),
        instructions: sumMeasures(agents.map((agent) => measureText(agent.instructions))),
      },
    },
    skills: {
      evidence: "exact-static",
      count: skills.length,
      metadata: sumMeasures(skills.map((skill) => skill.metadata)),
      bodies: sumMeasures(skills.map((skill) => skill.body)),
      items: skills,
    },
    installed,
    budget:
      budget === undefined
        ? null
        : evaluateContextBudget(
            budget,
            budgetMeasurements({
              skills,
              installed,
              instructions: instructions.files,
              providers: known,
            }),
          ),
    mcp: {
      evidence: "unavailable",
      note: "Tool definition sizes are not known without connecting; contextCost is a qualitative rating.",
      servers: footprint?.contextSurface.servers ?? [],
    },
    overlaps,
    observations: {
      currentBaselineSessions: harness.observation.currentBaseline.sessions,
      negativeEvidence: harness.observation.negativeEvidence,
      providers: harness.observation.providers.map((provider) => ({
        id: provider.id,
        visibility: provider.visibility,
        coverage: provider.coverage,
        currentBaselineSessions: provider.currentBaselineSessions,
        skillUseObservable: provider.observability.skillUse,
      })),
      capabilities: utilization.capabilities.map((capability) => ({
        kind: capability.kind,
        name: capability.name,
        state: capability.state,
        observedSessions: capability.observedSessions,
        eligibleSessions: capability.eligibleSessions,
      })),
    },
    measurements,
    recommendations: recommendContextChanges({
      providers: adapters,
      instructions: instructions.files,
      skills,
      overlaps,
      utilization,
      additionalPacks: footprint?.breadth.additional ?? [],
    }),
  };

  return { report, project, harness, texts };
}
