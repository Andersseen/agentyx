import {
  builtInAdapterRegistry,
  inspectInstalledSkills,
  planInstall,
  summarizeInstallPlans,
} from "@agentyx/adapters";
import {
  AgentyxConfigNotFoundError,
  AgentyxError,
  AgentyxManifestParseError,
  AgentyxManifestValidationError,
  type AgentyxProject,
  builtInAgentRegistry,
  builtInHookRegistry,
  builtInMcpServerRegistry,
  detectProject,
  emptyInstallManifest,
  type InstallManifest,
  loadAgentyxProject,
  loadInstallManifest,
  type ResolvedAgentyxConfig,
  recommendCapabilities,
  resolveAgentyxConfig,
} from "@agentyx/core";
import { Command } from "commander";
import { type AuditAnalysis, type AuditReport, buildAuditModel } from "../audit/model.js";
import { renderAuditText } from "../audit/text.js";
import { EXIT_CODES, emit, toJson } from "../output.js";
import { buildHarnessReports } from "./doctor-harness.js";

export interface AuditCommandInput {
  readonly cwd: string;
  readonly json: boolean;
  /** Enforce the project's context budget. */
  readonly check?: boolean;
}

export async function buildAuditReport(cwd: string): Promise<AuditReport> {
  return (await analyzeProject(cwd)).report;
}

/**
 * Collects the audit. Offline and read-only: no model call, no provider CLI, no project command,
 * no write, and nothing outside the project except the Git directory observations live in.
 */
export async function analyzeProject(cwd: string): Promise<AuditAnalysis> {
  const project = await loadOptionalProject(cwd);
  const resolved =
    project === undefined
      ? undefined
      : resolveAgentyxConfig(project.config, project.packRegistry, project.skillRegistry);
  const detected = await detectProject(cwd);
  const recommendedPacks = recommendCapabilities(detected.signals, {
    configuredPacks: project?.config.packs,
  }).packs.map((pack) => pack.name);
  const lock = await readLock(cwd);
  const manifest = lock ?? emptyInstallManifest();
  const installation =
    lock === undefined
      ? "unreadable-lock"
      : manifest.entries.length === 0
        ? "not-installed"
        : (await isPending(cwd, project, resolved, manifest))
          ? "pending"
          : "installed";
  const harness = await buildHarnessReports({
    cwd,
    resolved,
    configuredPacks: project?.config.packs ?? [],
    recommendedPacks,
    targets: resolved?.targets ?? [],
    packRegistry: project?.packRegistry,
    // Doctor's health findings are Doctor's to report.
    diagnostics: [],
    manifest,
    installationPending: installation !== "installed",
  });

  const inspection = await inspectInstalledSkills({
    projectDir: cwd,
    targets: (resolved?.targets ?? []).filter((target) => builtInAdapterRegistry.has(target)),
    skills:
      project === undefined || resolved === undefined
        ? []
        : resolved.skills.map((name) => project.skillRegistry.get(name)),
    manifest: lock,
    registry: builtInAdapterRegistry,
  });

  return buildAuditModel({
    cwd,
    project,
    resolved,
    recommendedPacks,
    installation,
    harness,
    inspection,
  });
}

/** `undefined` for a damaged lock: audit reports that state and draws nothing from it. */
async function readLock(cwd: string): Promise<InstallManifest | undefined> {
  try {
    return await loadInstallManifest(cwd);
  } catch (cause) {
    if (
      cause instanceof AgentyxManifestParseError ||
      cause instanceof AgentyxManifestValidationError
    ) {
      return undefined;
    }
    throw cause;
  }
}

async function loadOptionalProject(cwd: string): Promise<AgentyxProject | undefined> {
  try {
    return await loadAgentyxProject(cwd);
  } catch (cause) {
    // A project without configuration can still be audited; an invalid one is never papered over.
    if (cause instanceof AgentyxConfigNotFoundError) return undefined;
    throw cause;
  }
}

/** Plans (without writing) to learn whether installed files trail the configuration. */
async function isPending(
  cwd: string,
  project: AgentyxProject | undefined,
  resolved: ResolvedAgentyxConfig | undefined,
  manifest: InstallManifest,
): Promise<boolean> {
  if (project === undefined || resolved === undefined) return true;
  if (!resolved.targets.every((target) => builtInAdapterRegistry.has(target))) return true;

  try {
    const summary = summarizeInstallPlans(
      await planInstall({
        targets: resolved.targets,
        projectDir: cwd,
        skills: resolved.skills.map((name) => project.skillRegistry.get(name)),
        mcpServers: resolved.mcpServers.map((name) => builtInMcpServerRegistry.get(name)),
        hooks: resolved.hooks.map((name) => builtInHookRegistry.get(name)),
        agents: resolved.agents.map((name) => builtInAgentRegistry.get(name)),
        manifest,
        prune: true,
      }),
    );

    return summary.create + summary.update + summary.delete > 0;
  } catch (cause) {
    // Unknown installation state must not produce negative usage evidence.
    if (cause instanceof AgentyxError) return true;
    throw cause;
  }
}

export interface AuditCommandResult {
  readonly output: string;
  readonly exitCode: 0 | 1;
}

/** The output, which `--check` never changes, and the exit code, which only `--check` changes. */
export async function runAudit(input: AuditCommandInput): Promise<AuditCommandResult> {
  const report = await buildAuditReport(input.cwd);
  const failed = report.budget?.status === "exceeded" && report.budget.onExceeded === "fail";

  return {
    output: input.json ? toJson(report) : renderAuditText(report),
    exitCode: input.check === true && failed ? EXIT_CODES.checkFailed : EXIT_CODES.success,
  };
}

export async function runAuditCommand(input: AuditCommandInput): Promise<string> {
  return (await runAudit(input)).output;
}

export function createAuditCommand(): Command {
  return new Command("audit")
    .description(
      "Show the context footprint of this project's harness. Read-only and offline; sizes are not tokens.",
    )
    .option("--json", "print the versioned JSON report", false)
    .option(
      "--check",
      'exit with code 1 when contextBudget is exceeded and its onExceeded is "fail"',
      false,
    )
    .action(async (options: { json: boolean; check: boolean }) => {
      await emit(async () => {
        const result = await runAudit({ cwd: process.cwd(), ...options });

        if (result.exitCode !== 0) process.exitCode = result.exitCode;

        return result.output;
      });
    });
}
