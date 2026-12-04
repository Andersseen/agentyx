/**
 * How a provider loads context, normalized.
 *
 * These are facts a provider documents, supplied by its adapter as data. Core never branches on a
 * provider id, and anything undocumented stays `unknown` — supporting Skills says nothing about what
 * they cost.
 */

/** Evidence class of a number or statement. Classes are never mixed or converted into each other. */
export const EVIDENCE_CLASSES = [
  "exact-static",
  "provider-reported",
  "measured",
  "estimated",
  "unavailable",
  "unknown",
] as const;
export type EvidenceClass = (typeof EVIDENCE_CLASSES)[number];

export type InstructionLoading = "resident" | "unknown";
export type NestedInstructionLoading = "on-demand" | "working-directory-chain" | "unknown";
export type SkillCatalogLoading = "metadata-resident" | "bounded" | "provider-managed" | "unknown";
export type SkillBodyLoading = "on-demand" | "resident" | "provider-managed" | "unknown";
export type McpDefinitionLoading = "resident" | "deferred" | "provider-managed" | "unknown";
export type ContextVisibility =
  | "measured"
  | "hook-observable"
  | "structured-run"
  | "inspection-command"
  | "unavailable"
  | "unknown";

/** Where a provider documents that it reads project instructions. Paths are project-relative. */
export interface InstructionSurface {
  /**
   * Root-level candidates. Each inner list is a precedence group: only its first existing file is
   * read.
   */
  readonly root: readonly (readonly string[])[];
  /** Read at the root only when none of the `root` files exists. */
  readonly fallback?: readonly string[];
  /** A directory of rule files; one with `paths` frontmatter is scoped, others load with the root. */
  readonly rulesDirectory?: string;
  /** Whether `@path` lines inside an instruction file pull that file in. */
  readonly imports: boolean;
  readonly loading: InstructionLoading;
  /** File names looked for in subdirectories, in precedence order. */
  readonly nested: readonly string[];
  readonly nestedLoading: NestedInstructionLoading;
  /** Documented cap on combined instruction size, in bytes. */
  readonly maxBytes?: number;
}

export interface SkillCatalogLimit {
  /** Documented character budget for the whole listing when no window size applies. */
  readonly totalCharacters?: number;
  /** Documented per-entry description cap. */
  readonly entryCharacters?: number;
}

export interface ProviderContextLoading {
  readonly instructions: InstructionSurface;
  readonly skillCatalog: SkillCatalogLoading;
  readonly skillCatalogLimit?: SkillCatalogLimit;
  readonly skillBody: SkillBodyLoading;
  readonly mcpDefinitions: McpDefinitionLoading;
  readonly visibility: ContextVisibility;
  /** A command the user can run inside the provider to inspect context. Agentyx never runs it. */
  readonly inspectionCommand?: string;
  /**
   * What a context size reported through a hook means. Absent when no hook value is documented or
   * Agentyx does not record one.
   */
  readonly hookContextMeaning?: string;
  /** Known limits of the above, one sentence each. */
  readonly limitations: readonly string[];
  /** Official documentation the classification comes from. */
  readonly references: readonly string[];
  /** ISO date the references were last reviewed. */
  readonly reviewed: string;
}

export const UNKNOWN_CONTEXT_LOADING: ProviderContextLoading = {
  instructions: {
    root: [],
    imports: false,
    loading: "unknown",
    nested: [],
    nestedLoading: "unknown",
  },
  skillCatalog: "unknown",
  skillBody: "unknown",
  mcpDefinitions: "unknown",
  visibility: "unknown",
  limitations: ["The adapter declares nothing about context loading."],
  references: [],
  reviewed: "",
};
