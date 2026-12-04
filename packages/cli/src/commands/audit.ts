import { builtInAdapterRegistry, planInstall, summarizeInstallPlans } from "@agentyx/adapters";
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
import { type AuditReport, buildAuditModel } from "../audit/model.js";
import { renderAuditText } from "../audit/text.js";
import { emit, toJson } from "../output.js";
import { buildHarnessReports } from "./doctor-harness.js";

export interface AuditCommandInput {
  readonly cwd: string;
  readonly json: boolean;
}

/**
 * Collects the audit. Offline and read-only: no model call, no provider CLI, no project command,
 * no write, and nothing outside the project except the Git directory observations live in.
 */
export async function buildAuditReport(cwd: string): Promise<AuditReport> {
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

  return buildAuditModel({ cwd, project, resolved, recommendedPacks, installation, harness });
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

export async function runAuditCommand(input: AuditCommandInput): Promise<string> {
  const report = await buildAuditReport(input.cwd);

  return input.json ? toJson(report) : renderAuditText(report);
}

export function createAuditCommand(): Command {
  return new Command("audit")
    .description(
      "Show the context footprint of this project's harness. Read-only and offline; sizes are not tokens.",
    )
    .option("--json", "print the versioned JSON report", false)
    .action(async (options: { json: boolean }) => {
      await emit(() => runAuditCommand({ cwd: process.cwd(), json: options.json }));
    });
}
