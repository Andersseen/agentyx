import { agentyxCoreName } from "@agentyx/core";

export type {
  AdapterCapabilities,
  AdapterContext,
  AdapterDetection,
  AdapterObservability,
  AgentAdapter,
  ExistingHookConfig,
  ExistingMcpConfig,
  HookInstallStatus,
  PlannedFile,
  PlannedHookConfig,
  PlannedMcpConfig,
} from "./adapter.js";
export {
  builtInAdapterDefinitions,
  builtInAdapterRegistry,
  builtInAdapters,
} from "./built-in.js";
export { detectConfiguredTargets } from "./detect.js";
export {
  DuplicateAdapterError,
  FrozenInstallError,
  IncompleteInstallError,
  InstallConflictError,
  InstallPathError,
  InvalidAdapterConfigurationError,
  MissingInstallTargetsError,
  ProviderConfigParseError,
  SharedInstallConflictError,
  StaleInstallPlanError,
  UnknownAdapterError,
  UnsupportedMcpEnvReferenceError,
  UnsupportedMcpTransportError,
} from "./errors.js";
export type { ApplyInstallOptions, InstallResult, ManifestCommitIntent } from "./executor.js";
export { applyInstallPlan, applyInstallPlans } from "./executor.js";
export { validateFrozenPlans } from "./frozen.js";
export type {
  HookPayloadNormalizer,
  KnownCapabilities,
  NormalizedHookEvent,
} from "./hook-observer.js";
export {
  mcpServerFromToolName,
  normalizeClaudeHook,
  normalizeCodexHook,
  normalizeQwenHook,
} from "./hook-observer.js";
export type {
  InstalledSkillFile,
  InstalledSkillInspection,
  InstalledSkillStatus,
} from "./installed-skills.js";
export { inspectInstalledSkills } from "./installed-skills.js";
export type {
  DeleteOperation,
  DeleteOperationStatus,
  InstallOperation,
  InstallOperationStatus,
  InstallPlan,
  InstallPlanSummary,
  McpInstallOperation,
  ObservedFileState,
  ReleaseOperation,
} from "./plan.js";
export {
  collectConfigEntryConflicts,
  collectInstallConflicts,
  summarizeInstallPlans,
} from "./plan.js";
export type { PlanInstallInput, PlanTargetInstallInput } from "./planner.js";
export { planInstall, planTargetInstall, planUninstall } from "./planner.js";
export type { AdapterRegistry } from "./registry.js";
export { createAdapterRegistry } from "./registry.js";
export type { SkillDirectoryAdapterDefinition } from "./skill-directory.js";
export { createSkillDirectoryAdapter, SKILL_FILENAME } from "./skill-directory.js";

export const agentyxAdaptersName = "agentyx-adapters";

export function getAdaptersStatus(): string {
  return `${agentyxAdaptersName}:${agentyxCoreName}`;
}
