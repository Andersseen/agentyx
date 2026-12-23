import {
  applyInstallPlans,
  builtInAdapterRegistry,
  collectConfigEntryConflicts,
  collectInstallConflicts,
  detectConfiguredTargets,
  FrozenInstallError,
  InstallConflictError,
  type InstallPlan,
  type InstallPlanSummary,
  planInstall,
  type ReleaseOperation,
  summarizeInstallPlans,
  validateFrozenPlans,
} from "@agentyx/adapters";
import {
  type AgentyxConfig,
  AgentyxError,
  builtInAgentRegistry,
  builtInHookRegistry,
  builtInMcpServerRegistry,
  builtInSkillRegistry,
  compareResolutionSnapshots,
  type InstallManifest,
  loadAgentyxProject,
  loadInstallManifestState,
  manifestEntriesByPath,
  type PackRegistry,
  type ResolutionSnapshot,
  type ResolvedAgentyxConfig,
  resolveAgentyxConfig,
  type SkillRegistry,
} from "@agentyx/core";
import { autocompleteMultiselect, type CANCEL_SYMBOL, isCancel, multiselect } from "@clack/prompts";
import { Command } from "commander";
import { emit, section, toJsonDocument } from "../output.js";
import {
  mcpOptions,
  packOptions,
  skillNamesForPacks,
  skillOptions,
  targetOptions,
} from "../prompts.js";
import { createCurrentProjectResolutionSnapshot, describeDifference } from "../snapshot.js";

export interface InstallCommandInput {
  /**
   * Packs passed on the command line. As with `resolve`, they replace the
   * packs from `.agentyx.json` and the project configuration is not read at all
   * — which also means the targets must then be explicit.
   */
  readonly packs: readonly string[];
  readonly enable?: readonly string[];
  /** `--target`, repeatable. Overrides the targets in `.agentyx.json` for this run only. */
  readonly targets: readonly string[];
  readonly skills: readonly string[];
  readonly mcpServers: readonly string[];
  readonly select: boolean;
  readonly dryRun: boolean;
  readonly json: boolean;
  readonly skillsOnly?: boolean;
  readonly mcpOnly?: boolean;
  /** Remove managed files and MCP entries the current selection no longer resolves. */
  readonly prune?: boolean;
  /** Also prune provider targets recorded in the manifest but removed from desired config. */
  readonly pruneRemovedTargets?: boolean;
  /** Overwrite files Agentyx does not manage instead of refusing to touch them. */
  readonly force?: boolean;
  /**
   * Migrate an existing version-1 lock through a reviewed, full-project install. Only valid
   * without any resolution override; it is a real convergence, not a JSON rewrite.
   */
  readonly migrateLock?: boolean;
  /**
   * Reproduce only reviewed state: requires a complete v2 lock whose snapshot equals the current
   * inputs, and may only restore missing Skill files the lock already owns. Never writes the lock.
   */
  readonly frozen?: boolean;
  readonly cwd: string;
}

/**
 * A complete project install converges to exactly what `.agentyx.json` desires, so only it may
 * record a reviewed resolution snapshot. Any command-time override makes the run partial,
 * even when the override happens to equal the configuration.
 */
function isCompleteProjectInstall(input: InstallCommandInput): boolean {
  return (
    input.packs.length === 0 &&
    input.targets.length === 0 &&
    (input.enable ?? []).length === 0 &&
    input.skills.length === 0 &&
    input.mcpServers.length === 0 &&
    !input.select &&
    input.skillsOnly !== true &&
    input.mcpOnly !== true
  );
}

export class InstallCommandError extends AgentyxError {
  constructor(code: string, message: string) {
    super(code, message);
    this.name = "InstallCommandError";
  }
}

/**
 * Produces the exact text `agentyx install` writes to stdout, and, unless this is
 * a dry run, performs the installation.
 *
 * The skills are loaded once and handed to every target, so the providers
 * cannot receive different instructions; the plans differ only in where the
 * files go. `.agentyx.json` is never modified.
 *
 * `.agentyx.lock.json` decides what Agentyx is allowed to touch. A destination it
 * has no record of writing is reported as a conflict and the run stops without
 * writing anything, so an installation can never quietly replace a hand-written
 * skill that happens to share a name.
 *
 * @throws {AgentyxConfigNotFoundError} when no packs were named and the project has no configuration.
 * @throws {MissingInstallTargetsError} when neither the configuration nor `--target` names a target.
 * @throws {UnknownAdapterError} when a target has no adapter.
 * @throws {InstallConflictError} when a destination is not Agentyx's to write, and `--force` was not given.
 */
export async function runInstallCommand(input: InstallCommandInput): Promise<string> {
  const outcome = await executeInstall(input);

  return input.json ? toJsonDocument(outcome.report) : outcome.text;
}

/** Both renderings of one installation, so a caller can compose either. */
export interface InstallOutcome {
  readonly text: string;
  readonly report: InstallReport;
  readonly summary: InstallPlanSummary;
}

/**
 * Performs the installation and renders it, without deciding which rendering
 * the caller wants.
 *
 * `init` uses this to finish the job it started rather than telling the user to
 * run a second command, and gets the same plan, the same conflict rules and the
 * same output as `agentyx install` because it is the same code path.
 */
export async function executeInstall(input: InstallCommandInput): Promise<InstallOutcome> {
  if (input.frozen === true) {
    assertFrozenFlags(input);
  }

  if (input.skillsOnly === true && input.mcpOnly === true) {
    throw new InstallCommandError(
      "install_scope_conflict",
      "--skills-only and --mcp-only cannot be used together.",
    );
  }

  if (input.migrateLock === true && !isCompleteProjectInstall(input)) {
    throw new InstallCommandError(
      "lock_migration_requires_full_project",
      "--migrate-lock reviews the whole project: it cannot be combined with pack arguments, --target, --enable, --skill, --mcp, --select, --skills-only or --mcp-only.",
    );
  }

  const lock = await loadInstallManifestState(input.cwd);
  const manifest = lock.manifest;

  if (input.frozen === true) {
    return executeFrozenInstall(input, lock.present, manifest);
  }

  const legacy = lock.present && manifest.version === 1;

  if (input.migrateLock === true) {
    if (!lock.present) {
      throw new InstallCommandError(
        "legacy_lock_missing",
        "--migrate-lock needs an existing version-1 .agentyx.lock.json, but this project has none. Run agentyx install to create a version-2 lock.",
      );
    }

    if (!legacy) {
      throw new InstallCommandError(
        "lock_migration_not_needed",
        ".agentyx.lock.json is already version 2; there is nothing to migrate.",
      );
    }
  } else if (legacy && !input.dryRun) {
    throw new InstallCommandError(
      "legacy_lock_requires_migration",
      [
        "This project uses a version-1 lock.",
        "Review and migrate it with:",
        "agentyx install --migrate-lock",
      ].join("\n"),
    );
  }

  const environment = await resolveEnvironment(input);
  const skills = input.mcpOnly
    ? []
    : environment.skills.map((name) => environment.skillRegistry.get(name));
  const mcpServers = input.skillsOnly
    ? []
    : environment.mcpServers.map((name) => builtInMcpServerRegistry.get(name));
  const hooks = input.skillsOnly
    ? []
    : environment.hooks.map((name) => builtInHookRegistry.get(name));
  const agents =
    input.skillsOnly || input.mcpOnly
      ? []
      : environment.agents.map((name) => builtInAgentRegistry.get(name));
  const staleTargets = input.pruneRemovedTargets
    ? unique(manifest.entries.flatMap((entry) => entry.targets)).filter(
        (target) => !environment.targets.includes(target) && builtInAdapterRegistry.has(target),
      )
    : [];
  // Live and retired targets are planned as one run: a file a retired target shares with a live
  // one is kept and re-attributed, and one nobody wants any more is removed.
  const plans =
    environment.targets.length === 0 &&
    staleTargets.length === 0 &&
    input.pruneRemovedTargets === true
      ? []
      : await planInstall({
          targets: environment.targets,
          retiredTargets: staleTargets,
          projectDir: input.cwd,
          skills,
          mcpServers,
          hooks,
          agents,
          manifest,
          prune: input.prune === true,
          force: input.force === true,
        });
  const conflicts = collectInstallConflicts(plans);

  if (conflicts.length > 0 && !input.dryRun) {
    const recorded = manifestEntriesByPath(manifest);
    throw new InstallConflictError(
      conflicts,
      conflicts.filter((path) => recorded.has(path)),
      collectConfigEntryConflicts(plans),
    );
  }

  const snapshot = environment.project === undefined ? null : snapshotOf(environment.project);
  const lockReport = describeLock(input, lock.present, manifest, snapshot !== null, legacy);

  if (!input.dryRun) {
    await applyInstallPlans(plans, {
      manifest,
      projectDir: input.cwd,
      commit:
        snapshot === null
          ? { kind: "v2-incomplete" }
          : { kind: "v2-complete", resolution: snapshot },
    });
  }

  return {
    text: renderText(input, plans, conflicts, lockReport),
    report: buildInstallReport(input, environment, plans, conflicts, lockReport),
    summary: summarizeInstallPlans(plans),
  };
}

/** Frozen is a full-project, non-interactive reproduction; every override and mutation flag is out. */
function assertFrozenFlags(input: InstallCommandInput): void {
  const conflicting = [
    input.packs.length > 0 ? "pack arguments" : undefined,
    input.targets.length > 0 ? "--target" : undefined,
    (input.enable ?? []).length > 0 ? "--enable" : undefined,
    input.skills.length > 0 ? "--skill" : undefined,
    input.mcpServers.length > 0 ? "--mcp" : undefined,
    input.select ? "--select" : undefined,
    input.skillsOnly === true ? "--skills-only" : undefined,
    input.mcpOnly === true ? "--mcp-only" : undefined,
    input.force === true ? "--force" : undefined,
    input.prune === true ? "--prune" : undefined,
    input.pruneRemovedTargets === true ? "removing targets" : undefined,
    input.migrateLock === true ? "--migrate-lock" : undefined,
  ].filter((flag) => flag !== undefined);

  if (conflicting.length > 0) {
    throw new FrozenInstallError(
      "frozen_mode_conflict",
      `--frozen reproduces the whole reviewed project and cannot be combined with ${conflicting.join(", ")}. Only --dry-run and --json are allowed.`,
    );
  }
}

/** The `frozen` section of the install report. No content, hashes or secrets. */
export interface FrozenReport {
  readonly requested: true;
  readonly snapshot: "matching";
  /** Missing managed Skill files that are (dry run) or were restored. */
  readonly restorableSkills: readonly string[];
  readonly lockChanged: false;
}

async function executeFrozenInstall(
  input: InstallCommandInput,
  lockPresent: boolean,
  manifest: InstallManifest,
): Promise<InstallOutcome> {
  if (!lockPresent) {
    throw new FrozenInstallError(
      "frozen_lock_missing",
      ".agentyx.lock.json is missing. Perform a reviewed full config-based agentyx install or agentyx sync first.",
    );
  }

  if (manifest.version === 1) {
    throw new FrozenInstallError(
      "frozen_lock_legacy",
      "This project uses a version-1 lock, which has no reviewed resolution snapshot. Review and migrate it with: agentyx install --migrate-lock",
    );
  }

  if (manifest.resolution === null) {
    throw new FrozenInstallError(
      "frozen_resolution_missing",
      "The lock records no complete resolution snapshot. Run a normal full config-based agentyx sync or agentyx install to recreate it.",
    );
  }

  // Inputs are compared before anything is planned, let alone written.
  const environment = await resolveEnvironment(input);
  const project = environment.project;

  if (project === undefined) {
    throw new InstallCommandError(
      "frozen_project_unavailable",
      "The project could not be resolved.",
    );
  }

  const differences = compareResolutionSnapshots(manifest.resolution, snapshotOf(project));

  if (differences.length > 0) {
    throw new FrozenInstallError(
      "frozen_resolution_mismatch",
      [
        "Current inputs no longer match the locked resolution:",
        ...differences.slice(0, 10).map((difference) => `  - ${describeDifference(difference)}`),
        ...(differences.length > 10 ? [`  - … and ${differences.length - 10} more`] : []),
        "Review the change and run a normal agentyx sync or agentyx install to refresh the lock.",
      ].join("\n"),
      { differences },
    );
  }

  const plans = await planInstall({
    targets: environment.targets,
    projectDir: input.cwd,
    skills: environment.skills.map((name) => environment.skillRegistry.get(name)),
    mcpServers: environment.mcpServers.map((name) => builtInMcpServerRegistry.get(name)),
    hooks: environment.hooks.map((name) => builtInHookRegistry.get(name)),
    agents: environment.agents.map((name) => builtInAgentRegistry.get(name)),
    manifest,
    prune: false,
    force: false,
  });
  const restorable = validateFrozenPlans(plans, manifest);

  if (!input.dryRun) {
    await applyInstallPlans(plans, {
      manifest,
      projectDir: input.cwd,
      commit: { kind: "read-only" },
    });
  }

  const frozen: FrozenReport = {
    requested: true,
    snapshot: "matching",
    restorableSkills: restorable,
    lockChanged: false,
  };
  const lockReport: LockReport = {
    present: true,
    currentVersion: 2,
    nextVersion: 2,
    migration: "none",
    resolution: "complete",
    invalidated: false,
  };

  return {
    text: renderFrozenText(input, restorable),
    report: buildInstallReport(input, environment, plans, [], lockReport, frozen),
    summary: summarizeInstallPlans(plans),
  };
}

function renderFrozenText(input: InstallCommandInput, restorable: readonly string[]): string {
  const count = `${restorable.length} missing managed Skill${restorable.length === 1 ? "" : "s"}`;

  if (restorable.length === 0) {
    return `Frozen: locked resolution matches; installation already satisfied.${
      input.dryRun ? " Nothing was written." : ""
    }`;
  }

  const lines = restorable.map((path) => `  ${path}`).join("\n");

  return input.dryRun
    ? `Frozen dry run: ${count} can be restored. Nothing was written.\n${lines}`
    : `Frozen: restored ${count}. The lock was not changed.\n${lines}`;
}

/** What happens to `.agentyx.lock.json`, without any snapshot content. */
export interface LockReport {
  readonly present: boolean;
  readonly currentVersion: 1 | 2 | null;
  /** The version this run commits; `null` when it only previews and cannot commit. */
  readonly nextVersion: 2 | null;
  readonly migration: "none" | "required" | "planned" | "performed";
  /** `complete` records a reviewed snapshot; `unavailable` records `resolution: null`. */
  readonly resolution: "complete" | "unavailable";
  /** A previously recorded complete snapshot is replaced by `null`. */
  readonly invalidated: boolean;
}

function describeLock(
  input: InstallCommandInput,
  present: boolean,
  manifest: InstallManifest,
  complete: boolean,
  legacy: boolean,
): LockReport {
  const migrating = input.migrateLock === true;
  const requiresMigration = legacy && !migrating;

  return {
    present,
    currentVersion: present ? manifest.version : null,
    nextVersion: requiresMigration ? null : 2,
    migration: migrating
      ? input.dryRun
        ? "planned"
        : "performed"
      : requiresMigration
        ? "required"
        : "none",
    resolution: complete && !requiresMigration ? "complete" : "unavailable",
    invalidated: !complete && manifest.version === 2 && manifest.resolution !== null,
  };
}

function snapshotOf(project: ProjectResolution): ResolutionSnapshot {
  return createCurrentProjectResolutionSnapshot(project);
}

/** The loaded project and the one resolution that drives both planning and the lock snapshot. */
interface ProjectResolution {
  readonly config: AgentyxConfig;
  readonly resolved: ResolvedAgentyxConfig;
  readonly packRegistry: PackRegistry;
  readonly skillRegistry: SkillRegistry;
}

interface ResolvedEnvironment {
  readonly packs: readonly string[];
  readonly skills: readonly string[];
  readonly declaredMcpServers: readonly { readonly name: string; readonly activation: string }[];
  readonly mcpServers: readonly string[];
  readonly declaredTools: readonly { readonly name: string; readonly activation: string }[];
  readonly tools: readonly string[];
  readonly declaredHooks: readonly { readonly name: string; readonly activation: string }[];
  readonly hooks: readonly string[];
  readonly declaredAgents: readonly { readonly name: string; readonly activation: string }[];
  readonly agents: readonly string[];
  readonly enabled: readonly string[];
  readonly targets: readonly string[];
  readonly skillRegistry: SkillRegistry;
  /** Present only for a complete, config-driven install; absent for any override. */
  readonly project?: ProjectResolution;
}

async function resolveEnvironment(input: InstallCommandInput): Promise<ResolvedEnvironment> {
  const selected = input.select ? await promptManualSelection(input) : input;
  const manual = selected.skills.length > 0 || selected.mcpServers.length > 0;

  if (manual) {
    if (selected.packs.length > 0) {
      throw new InstallCommandError(
        "manual_install_with_packs",
        "Manual --skill/--mcp selection cannot be combined with pack arguments.",
      );
    }

    for (const name of selected.skills) {
      builtInSkillRegistry.get(name);
    }

    for (const name of selected.mcpServers) {
      builtInMcpServerRegistry.get(name);
    }

    return {
      packs: [],
      skills: unique(selected.skills),
      declaredMcpServers: unique(selected.mcpServers).map((name) => ({
        name,
        activation: "default",
      })),
      mcpServers: unique(selected.mcpServers),
      declaredTools: [],
      tools: [],
      declaredHooks: [],
      hooks: [],
      declaredAgents: [],
      agents: [],
      enabled: [],
      targets: selected.targets,
      skillRegistry: builtInSkillRegistry,
    };
  }

  if (input.packs.length > 0) {
    const resolved = resolveAgentyxConfig({
      packs: [...input.packs],
      enable: [...(input.enable ?? [])],
      targets: [],
      relations: [],
    });

    return {
      packs: resolved.resolvedPacks,
      skills: resolved.skills,
      declaredMcpServers: resolved.declaredMcpServers,
      mcpServers: resolved.mcpServers,
      declaredTools: resolved.declaredTools,
      tools: resolved.tools,
      declaredHooks: resolved.declaredHooks,
      hooks: resolved.hooks,
      declaredAgents: resolved.declaredAgents,
      agents: resolved.agents,
      enabled: resolved.enabled,
      targets: input.targets,
      skillRegistry: builtInSkillRegistry,
    };
  }

  const project = await loadAgentyxProject(input.cwd);
  const config = project.config;
  const resolved = resolveAgentyxConfig(
    {
      ...config,
      enable: [...unique([...config.enable, ...(input.enable ?? [])])],
    },
    project.packRegistry,
    project.skillRegistry,
  );

  return {
    packs: resolved.resolvedPacks,
    skills: resolved.skills,
    declaredMcpServers: resolved.declaredMcpServers,
    mcpServers: resolved.mcpServers,
    declaredTools: resolved.declaredTools,
    tools: resolved.tools,
    declaredHooks: resolved.declaredHooks,
    hooks: resolved.hooks,
    declaredAgents: resolved.declaredAgents,
    agents: resolved.agents,
    enabled: resolved.enabled,
    targets: input.targets.length > 0 ? input.targets : resolved.targets,
    skillRegistry: project.skillRegistry,
    ...(isCompleteProjectInstall(input)
      ? {
          project: {
            config,
            resolved,
            packRegistry: project.packRegistry,
            skillRegistry: project.skillRegistry,
          },
        }
      : {}),
  };
}

/**
 * Walks the user through a manual selection.
 *
 * Agentyx ships far more skills than fit on a screen, so the skill step is a
 * searchable list rather than a scrollable one, and an optional pack filter
 * runs first to shorten it. The filter only decides what is *shown*: skipping
 * it offers every skill, and the packs chosen here are never written to
 * `.agentyx.json` — a manual selection stays a list of skills.
 *
 * Anything already passed on the command line skips its step.
 */
async function promptManualSelection(input: InstallCommandInput): Promise<InstallCommandInput> {
  const configured = await detectConfiguredTargets(input.cwd);
  const targets =
    input.targets.length > 0
      ? input.targets
      : await promptValue(
          multiselect({
            message: "Targets",
            initialValues: [...configured],
            required: true,
            options: [...targetOptions(configured)],
          }),
        );
  const browsePacks =
    input.skills.length > 0
      ? []
      : await promptValue(
          autocompleteMultiselect({
            message: "Narrow the skill list by pack (optional — leave empty for all)",
            required: false,
            maxItems: 10,
            placeholder: "Type to search packs...",
            options: [...packOptions()],
          }),
        );
  const browsable = skillNamesForPacks(browsePacks);
  const skills =
    input.skills.length > 0
      ? input.skills
      : await promptValue(
          autocompleteMultiselect({
            message:
              browsePacks.length === 0
                ? "Skills"
                : `Skills from ${browsePacks.join(", ")} (${browsable.length})`,
            required: false,
            maxItems: 10,
            placeholder: "Type to search skills...",
            options: [...skillOptions(browsable)],
          }),
        );
  const mcpServers =
    input.mcpServers.length > 0
      ? input.mcpServers
      : await promptValue(
          autocompleteMultiselect({
            message: "MCP servers",
            required: false,
            maxItems: 10,
            placeholder: "Type to search MCP servers...",
            options: [...mcpOptions()],
          }),
        );

  if (skills.length === 0 && mcpServers.length === 0) {
    throw new InstallCommandError(
      "manual_install_empty",
      "Select at least one skill or MCP server to install.",
    );
  }

  return { ...input, targets, skills, mcpServers };
}

async function promptValue<T>(value: Promise<T | typeof CANCEL_SYMBOL>): Promise<T> {
  const resolved = await value;

  if (isCancel(resolved)) {
    throw new InstallCommandError(
      "install_cancelled",
      "Agentyx install cancelled. No files were written.",
    );
  }

  return resolved;
}

/** Plans are reported per target, then summarised. Paths stay project-relative. */
function renderText(
  input: InstallCommandInput,
  plans: readonly InstallPlan[],
  conflicts: readonly string[],
  lock: LockReport,
): string {
  const summary = summarizeInstallPlans(plans);
  const blocks = plans.map((plan) =>
    [
      `${plan.target} -> ${plan.relativeSkillsPath}`,
      section(
        "Skills",
        plan.operations
          .filter((operation) => operation.usedBy[0] === plan.target)
          .map((operation) =>
            renderOperationLine(operation.status, operation.relativePath, operation.usedBy),
          ),
      ),
      section("Agents", [
        ...plan.agentOperations.map((operation) =>
          renderOperationLine(operation.status, operation.relativePath, operation.usedBy),
        ),
        ...plan.unsupportedAgents.map((name) => `unsupported project scope ${name}`),
      ]),
      section("MCP", [
        ...plan.mcpOperations
          .filter((operation) => operation.usedBy[0] === plan.target)
          .map((operation) =>
            renderOperationLine(
              operation.status,
              `${operation.relativePath} (${operation.servers.join(", ")})`,
              operation.usedBy,
            ),
          ),
        ...plan.unsupportedMcp.map((name) => `unsupported project scope ${name}`),
      ]),
      section("Hooks", [
        ...plan.hookOperations
          .filter((operation) => operation.usedBy[0] === plan.target)
          .map((operation) =>
            renderOperationLine(
              operation.status,
              `${operation.relativePath} (${operation.hooks.join(", ")})`,
              operation.usedBy,
            ),
          ),
        // Hooks merged into a provider's shared settings document ride along in that document's
        // own operation; without this the section would report none while four were written.
        ...plan.mcpOperations
          .filter(
            (operation) => operation.usedBy[0] === plan.target && operation.hooks !== undefined,
          )
          .map((operation) =>
            renderOperationLine(
              operation.status,
              `${operation.relativePath} (${(operation.hooks ?? []).join(", ")})`,
              operation.usedBy,
            ),
          ),
      ]),
      ...(plan.deletions.length > 0
        ? [
            section(
              "Removed",
              plan.deletions
                .filter((operation) => operation.usedBy[0] === plan.target)
                .map((operation) =>
                  renderOperationLine(operation.status, operation.relativePath, operation.usedBy),
                ),
            ),
          ]
        : []),
      ...(plan.releases.length > 0
        ? [section("Released", plan.releases.map(renderReleaseLine))]
        : []),
    ].join("\n"),
  );
  const conflictBlock =
    conflicts.length > 0
      ? [
          section("Conflicts", conflicts),
          "These files are not Agentyx's to replace. Move or delete them, or re-run with --force.",
        ]
      : [];
  const footer = input.dryRun
    ? `Dry run: ${summary.create} to create, ${summary.update} to update, ${summary.delete} to remove, ${summary.unchanged} unchanged, ${summary.conflict} blocked. Nothing was written.`
    : `Installed: ${summary.create + summary.update} written, ${summary.delete} removed, ${summary.unchanged} unchanged.`;

  return [
    input.dryRun ? "Agentyx install (dry run)" : "Agentyx install",
    ...blocks,
    ...conflictBlock,
    footer,
    renderLockLine(input, lock, conflicts.length),
  ].join("\n\n");
}

function renderLockLine(input: InstallCommandInput, lock: LockReport, conflicts: number): string {
  if (lock.migration === "required") {
    return "Lock: version 1 requires reviewed migration (agentyx install --migrate-lock) before changes can be applied.";
  }

  if (lock.migration === "planned") {
    return "Lock: version 1 -> version 2 migration planned.";
  }

  if (lock.migration === "performed") {
    return "Lock: migrated to version 2 with a complete resolution snapshot.";
  }

  if (lock.resolution === "unavailable") {
    return `Lock: ${
      lock.invalidated ? "the previous resolution snapshot was invalidated; " : ""
    }reproducible resolution snapshot is unavailable; run a full config-based sync to recreate it.`;
  }

  return input.dryRun || conflicts > 0
    ? "Lock: a complete resolution snapshot will be recorded."
    : "Lock: complete resolution snapshot recorded.";
}

/** A shared file this target let go of: it stays on disk for the targets still named. */
export function renderReleaseLine(operation: ReleaseOperation): string {
  return `${"kept".padEnd(9)} ${operation.relativePath} (still used by: ${operation.remaining.join(", ")})`;
}

function renderOperationLine(status: string, detail: string, usedBy: readonly string[]): string {
  const suffix = usedBy.length > 1 ? ` (used by: ${usedBy.join(", ")})` : "";

  return `${status.padEnd(9)} ${detail}${suffix}`;
}

/**
 * The machine-readable plan. Skill bodies are left out for the same reason
 * `resolve` prints identifiers only: the output stays cheap to pipe, and the
 * instructions have exactly one home.
 */
function buildInstallReport(
  input: InstallCommandInput,
  environment: ResolvedEnvironment,
  plans: readonly InstallPlan[],
  conflicts: readonly string[],
  lock: LockReport,
  frozen?: FrozenReport,
) {
  return {
    dryRun: input.dryRun,
    lock,
    ...(frozen === undefined ? {} : { frozen }),
    conflicts,
    packs: environment.packs,
    skills: environment.skills,
    declaredMcpServers: environment.declaredMcpServers,
    mcpServers: environment.mcpServers,
    declaredTools: environment.declaredTools,
    tools: environment.tools,
    declaredHooks: environment.declaredHooks,
    hooks: environment.hooks,
    declaredAgents: environment.declaredAgents,
    agents: environment.agents,
    enabled: environment.enabled,
    targets: plans.map((plan) => plan.target),
    plans: plans.map((plan) => ({
      target: plan.target,
      name: plan.name,
      skillsPath: plan.relativeSkillsPath,
      operations: plan.operations.map((operation) => ({
        type: operation.type,
        status: operation.status,
        skill: operation.skill,
        path: operation.relativePath,
        usedBy: operation.usedBy,
      })),
      agentOperations: plan.agentOperations.map((operation) => ({
        type: operation.type,
        status: operation.status,
        agent: operation.agent,
        path: operation.relativePath,
        usedBy: operation.usedBy,
      })),
      mcpOperations: plan.mcpOperations.map((operation) => ({
        type: operation.type,
        status: operation.status,
        servers: operation.servers,
        // Present only when the provider keeps MCP servers and hooks in one settings document.
        ...(operation.hooks === undefined ? {} : { hooks: operation.hooks }),
        path: operation.relativePath,
        usedBy: operation.usedBy,
      })),
      hookOperations: plan.hookOperations.map((operation) => ({
        type: operation.type,
        status: operation.status,
        hooks: operation.hooks,
        path: operation.relativePath,
        usedBy: operation.usedBy,
      })),
      deletions: plan.deletions.map((operation) => ({
        type: operation.type,
        status: operation.status,
        kind: operation.kind,
        skill: operation.skill,
        path: operation.relativePath,
        usedBy: operation.usedBy,
      })),
      releases: plan.releases.map(releaseReport),
      unsupportedMcp: plan.unsupportedMcp,
      unsupportedAgents: plan.unsupportedAgents,
    })),
    summary: summarizeInstallPlans(plans),
  };
}

/** One ownership release as machine-readable output: the file stays, `remaining` still own it. */
export function releaseReport(operation: ReleaseOperation) {
  return {
    type: operation.type,
    kind: operation.kind,
    skill: operation.skill,
    ...(operation.agent === undefined ? {} : { agent: operation.agent }),
    path: operation.relativePath,
    remaining: operation.remaining,
  };
}

/**
 * The machine-readable install report, derived from the builder rather than
 * declared twice — the JSON output has exactly one definition.
 */
export type InstallReport = ReturnType<typeof buildInstallReport>;

function collectTarget(value: string, previous: string[]): string[] {
  return [...previous, value];
}

function collectName(value: string, previous: string[]): string[] {
  return [...previous, value];
}

function unique(values: readonly string[]): readonly string[] {
  return [...new Set(values)];
}

export function createInstallCommand(): Command {
  return new Command("install")
    .description("Install the resolved skills, MCP servers and hooks into each target agent.")
    .argument("[packs...]", "install these packs instead of the ones in .agentyx.json")
    .option(
      "--enable <id>",
      "enable an optional capability for this run; repeatable",
      collectName,
      [],
    )
    .option(
      "--target <id>",
      "install into this target instead of the configured ones; repeatable",
      collectTarget,
      [],
    )
    .option("--skill <id>", "install one built-in skill directly; repeatable", collectName, [])
    .option("--mcp <id>", "install one built-in MCP server directly; repeatable", collectName, [])
    .option("--select", "choose targets, skills and MCP servers interactively", false)
    .option("--dry-run", "report the planned changes without writing anything", false)
    .option("--json", "print machine-readable JSON only", false)
    .option("--skills-only", "install skills without MCP configuration", false)
    .option("--mcp-only", "install MCP configuration without skills", false)
    .option("--prune", "remove managed files the current selection no longer resolves", false)
    .option("--force", "overwrite files Agentyx does not manage", false)
    .option(
      "--frozen",
      "require the complete locked resolution and only restore permitted missing managed Skills; never changes the lock",
      false,
    )
    .option(
      "--migrate-lock",
      "migrate an existing version-1 lock through a reviewed full-project install",
      false,
    )
    .action(
      async (
        packs: string[],
        options: {
          target: string[];
          skill: string[];
          mcp: string[];
          enable: string[];
          select: boolean;
          dryRun: boolean;
          json: boolean;
          skillsOnly: boolean;
          mcpOnly: boolean;
          prune: boolean;
          force: boolean;
          migrateLock: boolean;
          frozen: boolean;
        },
      ) => {
        await emit(() =>
          runInstallCommand({
            packs,
            enable: options.enable,
            targets: options.target,
            skills: options.skill,
            mcpServers: options.mcp,
            select: options.select,
            dryRun: options.dryRun,
            json: options.json,
            skillsOnly: options.skillsOnly,
            mcpOnly: options.mcpOnly,
            prune: options.prune,
            force: options.force,
            migrateLock: options.migrateLock,
            frozen: options.frozen,
            cwd: process.cwd(),
          }),
        );
      },
    );
}
