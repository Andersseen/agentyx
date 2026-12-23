import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  detectConfiguredTargets,
  IncompleteInstallError,
  StaleInstallPlanError,
} from "@agentyx/adapters";
import {
  type AgentyxConfig,
  type AgentyxConfigInput,
  type AgentyxConfigMutations,
  AgentyxConfigNotFoundError,
  AgentyxError,
  builtInMcpServerRegistry,
  type CapabilitySelection,
  detectProject,
  formatAgentyxConfig,
  loadAgentyxProject,
  mutateAgentyxConfig,
  recommendCapabilities,
  resolveAgentyxConfig,
} from "@agentyx/core";
import { type CANCEL_SYMBOL, confirm, isCancel, multiselect } from "@clack/prompts";
import { Command } from "commander";
import { emit, toJsonDocument } from "../output.js";
import { targetOptions } from "../prompts.js";
import { runDoctorCommand } from "./doctor.js";
import { runSyncCommand } from "./sync.js";

export interface ConfigureCommandInput extends AgentyxConfigMutations {
  readonly cwd: string;
  readonly dryRun: boolean;
  readonly json: boolean;
  readonly yes: boolean;
  readonly sync: boolean;
  readonly interactive?: boolean;
  readonly exclude?: readonly string[];
  readonly include?: readonly string[];
}

export class ConfigureCommandError extends AgentyxError {
  constructor(code: string, message: string) {
    super(code, message);
    this.name = "ConfigureCommandError";
  }
}

/**
 * `.agentyx.json` keeps the new desired state whatever happens to sync. A stale or partly applied
 * sync keeps its own code, because what to do next differs from resolving a plain conflict.
 */
function syncFailure(cause: AgentyxError): ConfigureCommandError {
  if (cause instanceof StaleInstallPlanError || cause instanceof IncompleteInstallError) {
    return new ConfigureCommandError(
      cause.code,
      `Configuration updated: .agentyx.json keeps the new desired state. Sync did not finish.\n${cause.message}\nThen run agentyx sync again.`,
    );
  }

  if (cause.code === "legacy_lock_requires_migration") {
    return new ConfigureCommandError(
      cause.code,
      `Configuration updated: .agentyx.json keeps the new desired state. Sync did not run and nothing was installed.\n${cause.message}\nThen run agentyx sync.`,
    );
  }

  return new ConfigureCommandError(
    "configure_sync_failed",
    `Configuration updated. Sync blocked: ${cause.message}\nResolve the conflict and run agentyx sync.`,
  );
}

export async function runConfigureCommand(input: ConfigureCommandInput): Promise<string> {
  let project: Awaited<ReturnType<typeof loadAgentyxProject>>;
  try {
    project = await loadAgentyxProject(input.cwd);
  } catch (cause) {
    if (cause instanceof AgentyxConfigNotFoundError) {
      throw new ConfigureCommandError(
        "configure_config_not_found",
        `No .agentyx.json exists here. Run agentyx init first. (${cause.filePath})`,
      );
    }
    throw cause;
  }
  const mutations = hasExplicitMutations(input) ? pickMutations(input) : undefined;
  const selected =
    mutations === undefined && input.interactive === true
      ? await promptConfiguration(
          project.config,
          input.cwd,
          project.packRegistry,
          project.skillRegistry,
        )
      : (mutations ?? {});
  const result = mutateAgentyxConfig(
    project.config,
    selected,
    project.packRegistry,
    project.skillRegistry,
  );
  const changed = JSON.stringify(result.config) !== JSON.stringify(project.config);
  const preview = renderChanges(result.changes, changed);
  const doctorReport = input.json
    ? await runDoctorCommand({ cwd: input.cwd, json: true })
    : undefined;
  let confirmed = input.yes;

  if (changed && !input.dryRun && !input.yes && input.interactive !== true) {
    throw new ConfigureCommandError(
      "configure_confirmation_required",
      "Use --yes to apply explicit configuration changes without an interactive confirmation.",
    );
  }

  if (input.interactive === true && changed && !input.dryRun && !input.yes) {
    const accepted = await confirm({ message: `${preview}\n\nWrite this configuration?` });
    if (isCancel(accepted) || !accepted) {
      throw new ConfigureCommandError(
        "configure_cancelled",
        "Configure cancelled. No files were written.",
      );
    }
    confirmed = true;
  }

  const shouldWrite = changed && !input.dryRun && confirmed;

  if (shouldWrite) {
    const raw = JSON.parse(await readFile(join(input.cwd, ".agentyx.json"), "utf8")) as Record<
      string,
      unknown
    >;
    await writeConfig(input.cwd, preserveRawConfigShape(raw, project.config, result.config));
  }

  const report = {
    changed,
    config: { before: project.config, after: result.config },
    changes: result.changes,
    doctor: {
      reviewedDormantCapabilities:
        doctorReport === undefined
          ? []
          : doctorReport.utilization.capabilities
              .filter(
                (capability) =>
                  result.config.enable.includes(capability.name) &&
                  capability.state === "dormant-candidate" &&
                  (capability.contextCost === "high" || capability.contextCost === "medium"),
              )
              .map((capability) => capability.name),
    },
    written: shouldWrite,
    dryRun: input.dryRun,
  };
  if (input.json) {
    const output = { ...report, sync: undefined };
    if (shouldWrite && input.sync) {
      try {
        const syncOutput = await runSyncCommand({
          cwd: input.cwd,
          dryRun: false,
          force: false,
          json: true,
        });
        return toJsonDocument({ ...report, sync: JSON.parse(syncOutput) });
      } catch (cause) {
        if (cause instanceof AgentyxError) {
          throw syncFailure(cause);
        }
        throw cause;
      }
    }
    return toJsonDocument(output);
  }

  let text = changed ? preview : "No configuration changes.";
  if (input.dryRun)
    text += "\n\nDry run: .agentyx.json and installed provider state were not changed.";
  else if (shouldWrite) text += "\n\nConfiguration updated.";
  else if (input.interactive !== true)
    text += "\n\nNothing was written. Use explicit mutation flags and --yes to apply changes.";
  if (shouldWrite && input.sync) {
    try {
      text += `\n\n${await runSyncCommand({ cwd: input.cwd, dryRun: false, force: false, json: false })}`;
      text += "\n\nNext: agentyx doctor";
    } catch (cause) {
      if (cause instanceof AgentyxError) {
        throw syncFailure(cause);
      }
      throw cause;
    }
  }
  return text;
}

async function promptConfiguration(
  config: Awaited<ReturnType<typeof loadAgentyxProject>>["config"],
  cwd: string,
  registry: Awaited<ReturnType<typeof loadAgentyxProject>>["packRegistry"],
  skillRegistry: Awaited<ReturnType<typeof loadAgentyxProject>>["skillRegistry"],
): Promise<AgentyxConfigMutations> {
  const detection = await detectProject(cwd);
  const recommendations = recommendCapabilities(detection.signals, {
    configuredPacks: config.packs,
  });
  const packHints = new Map(
    recommendations.packs.map((pack) => [pack.name, pack.reasons.join(" ")]),
  );
  const packs = await promptValues(
    multiselect({
      message: "Packs",
      initialValues: [...config.packs],
      required: false,
      options: [...registry.keys()].map((name) => ({
        value: name,
        label: `${name}${config.packs.includes(name) && !packHints.has(name) ? " · selected" : ""}`,
        ...(packHints.has(name) ? { hint: `recommended: ${packHints.get(name)}` } : {}),
      })),
    }),
  );
  const base = mutateAgentyxConfig(
    config,
    {
      addPacks: packs.filter((name) => !config.packs.includes(name)),
      removePacks: config.packs.filter((name) => !packs.includes(name)),
    },
    registry,
    skillRegistry,
  ).config;
  const declared = resolveAgentyxConfig({ ...base, enable: [] }, registry, skillRegistry);
  const optional = [
    ...declared.declaredMcpServers
      .filter((item) => item.activation === "optional")
      .map((item) => ({ name: item.name, kind: "MCP" })),
    ...declared.declaredTools
      .filter((item) => item.activation === "optional")
      .map((item) => ({ name: item.name, kind: "tool" })),
    ...declared.declaredHooks
      .filter((item) => item.activation === "optional")
      .map((item) => ({ name: item.name, kind: "hook" })),
    ...declared.declaredAgents
      .filter((item) => item.activation === "optional")
      .map((item) => ({ name: item.name, kind: "agent" })),
  ];
  const doctor = await runDoctorCommand({ cwd, json: false });
  const selectedCaps = new Set(
    config.enable.filter((name) => optional.some((item) => item.name === name)),
  );
  const capOptions = optional.map(({ name, kind }) => {
    const usage = doctor.utilization.capabilities.find((item) => item.name === name);
    const mcp = builtInMcpServerRegistry.listMetadata().find((item) => item.name === name);
    const details = usageHint(usage, mcp?.contextCost);
    return {
      value: name,
      label: `${name} · ${kind}${details.length > 0 ? ` · ${details.join(" · ")}` : ""}`,
      ...(usage?.state === "dormant-candidate" &&
      (mcp?.contextCost === "high" || mcp?.contextCost === "medium")
        ? { hint: "Doctor suggests reviewing this capability" }
        : {}),
    };
  });
  const enable = await promptValues(
    multiselect({
      message: "Optional capabilities",
      initialValues: [...selectedCaps],
      required: false,
      options: capOptions,
    }),
  );
  const detectedTargets = await detectConfiguredTargets(cwd);
  const standardTargets = targetOptions(detectedTargets).map((option) => ({
    ...option,
    label: `${option.label}${config.targets.includes(option.value) ? " · selected" : ""}`,
  }));
  const targets = await promptValues(
    multiselect({
      message: "Targets",
      initialValues: [...config.targets],
      required: false,
      options: [
        ...standardTargets,
        ...config.targets
          .filter((name) => !standardTargets.some((option) => option.value === name))
          .map((name) => ({ value: name, label: `${name} · selected` })),
      ],
    }),
  );
  const currentExclusions = [
    ...(config.exclude?.skills ?? []).map((name) => `skill:${name}`),
    ...(config.exclude?.mcpServers ?? []).map((name) => `mcp:${name}`),
    ...(config.exclude?.tools ?? []).map((name) => `tool:${name}`),
    ...(config.exclude?.hooks ?? []).map((name) => `hook:${name}`),
    ...(config.exclude?.agents ?? []).map((name) => `agent:${name}`),
  ];
  const capabilityOrigins = new Map<string, string[]>();
  for (const pack of base.packs) {
    const definition = registry.get(pack);
    if (definition === undefined) continue;
    for (const name of definition.skills) addOrigin(capabilityOrigins, `skill:${name}`, pack);
    for (const item of definition.mcpServers)
      addOrigin(capabilityOrigins, `mcp:${item.name}`, pack);
    for (const item of definition.tools) addOrigin(capabilityOrigins, `tool:${item.name}`, pack);
    for (const item of definition.hooks) addOrigin(capabilityOrigins, `hook:${item.name}`, pack);
    for (const item of definition.agents) addOrigin(capabilityOrigins, `agent:${item.name}`, pack);
  }
  const selectedExclusions = await promptValues(
    multiselect({
      message: "Excluded capabilities",
      initialValues: currentExclusions,
      required: false,
      options: [...capabilityOrigins].map(([value, origins]) => ({
        value,
        label: `${value.replace(":", " · ")} · ${origins.join(", ")}`,
      })),
    }),
    currentExclusions,
  );
  return {
    addPacks: packs.filter((name) => !config.packs.includes(name)),
    removePacks: config.packs.filter((name) => !packs.includes(name)),
    enable: enable.filter((name) => !config.enable.includes(name)),
    disable: config.enable.filter((name) => !enable.includes(name)),
    addTargets: targets.filter((name) => !config.targets.includes(name)),
    removeTargets: config.targets.filter((name) => !targets.includes(name)),
    addExclusions: selectedExclusions
      .filter((value) => !currentExclusions.includes(value))
      .map(parseSelector),
    removeExclusions: currentExclusions
      .filter((value) => !selectedExclusions.includes(value))
      .map(parseSelector),
  };
}

function addOrigin(origins: Map<string, string[]>, key: string, pack: string): void {
  const values = origins.get(key) ?? [];
  if (!values.includes(pack)) values.push(pack);
  origins.set(key, values);
}

function usageHint(
  usage: { state: string; observedSessions: number; eligibleSessions: number } | undefined,
  contextCost: string | undefined,
): string[] {
  const parts: string[] = [];
  if (contextCost !== undefined) parts.push(`${contextCost} context`);
  if (usage?.state === "dormant-candidate")
    parts.push(`0 / ${usage.eligibleSessions} current-harness observable sessions`);
  else if (usage?.state === "observed")
    parts.push(
      usage.eligibleSessions > 0
        ? `observed in ${usage.observedSessions} / ${usage.eligibleSessions} current-harness sessions`
        : "observed use",
    );
  else if (usage?.state === "insufficient-sample") parts.push("insufficient observation sample");
  return parts;
}

async function promptValues<T>(
  prompt: Promise<T | typeof CANCEL_SYMBOL>,
  fallback?: T,
): Promise<T> {
  const value = await prompt;
  if (isCancel(value))
    throw new ConfigureCommandError(
      "configure_cancelled",
      "Configure cancelled. No files were written.",
    );
  return (value === undefined ? fallback : value) as T;
}

async function writeConfig(cwd: string, config: AgentyxConfigInput): Promise<void> {
  const path = join(cwd, ".agentyx.json");
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, formatAgentyxConfig(config), { encoding: "utf8", flag: "wx" });
    await rename(temporary, path);
  } catch (cause) {
    await rm(temporary, { force: true });
    throw cause;
  }
}

function preserveRawConfigShape(
  raw: Record<string, unknown>,
  before: AgentyxConfig,
  after: AgentyxConfig,
): AgentyxConfigInput {
  const next: Record<string, unknown> = { ...raw };
  for (const key of ["packs", "enable", "targets"] as const) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      next[key] = after[key];
    }
  }
  if (JSON.stringify(before.exclude) !== JSON.stringify(after.exclude)) {
    if (after.exclude === undefined) delete next.exclude;
    else next.exclude = after.exclude;
  }
  return next as AgentyxConfigInput;
}

function hasExplicitMutations(input: ConfigureCommandInput): boolean {
  return [
    input.addPacks,
    input.removePacks,
    input.enable,
    input.disable,
    input.addTargets,
    input.removeTargets,
    input.exclude,
    input.include,
    input.addExclusions,
    input.removeExclusions,
  ].some((items) => (items?.length ?? 0) > 0);
}

function pickMutations(input: ConfigureCommandInput): AgentyxConfigMutations {
  return {
    ...(input.addPacks === undefined ? {} : { addPacks: input.addPacks }),
    ...(input.removePacks === undefined ? {} : { removePacks: input.removePacks }),
    ...(input.enable === undefined ? {} : { enable: input.enable }),
    ...(input.disable === undefined ? {} : { disable: input.disable }),
    ...(input.addTargets === undefined ? {} : { addTargets: input.addTargets }),
    ...(input.removeTargets === undefined ? {} : { removeTargets: input.removeTargets }),
    addExclusions: [...(input.addExclusions ?? []), ...(input.exclude ?? []).map(parseSelector)],
    removeExclusions: [
      ...(input.removeExclusions ?? []),
      ...(input.include ?? []).map(parseSelector),
    ],
  };
}

function renderChanges(
  changes: ReturnType<typeof mutateAgentyxConfig>["changes"],
  changed: boolean,
): string {
  if (!changed) return "No configuration changes.";
  const rows = (added: readonly string[], removed: readonly string[]) => [
    ...added.map((name) => `    + ${name}`),
    ...removed.map((name) => `    - ${name}`),
  ];
  return [
    "Configuration changes",
    "",
    "  Packs",
    ...(rows(changes.packs.added, changes.packs.removed).length
      ? rows(changes.packs.added, changes.packs.removed)
      : ["    (none)"]),
    "  Optional capabilities",
    ...(rows(changes.capabilities.enabled, [
      ...changes.capabilities.disabled,
      ...changes.capabilities.orphaned,
    ]).length
      ? rows(changes.capabilities.enabled, [
          ...changes.capabilities.disabled,
          ...changes.capabilities.orphaned,
        ])
      : ["    (none)"]),
    "  Targets",
    ...(rows(changes.targets.added, changes.targets.removed).length
      ? rows(changes.targets.added, changes.targets.removed)
      : ["    (none)"]),
    ...(changes.capabilities.orphaned.length
      ? [
          "  Consequences",
          ...changes.capabilities.orphaned.map(
            (name) => `    - ${name} disabled because no selected pack declares it`,
          ),
        ]
      : []),
    "  Exclusions",
    ...(changes.exclusions.added.length || changes.exclusions.removed.length
      ? [
          ...changes.exclusions.added.map((selection) => `    + ${selectionKey(selection)}`),
          ...changes.exclusions.removed.map((selection) => `    - ${selectionKey(selection)}`),
        ]
      : ["    (none)"]),
    ...(changes.exclusions.orphaned.length
      ? [
          "  Consequences",
          ...changes.exclusions.orphaned.map(
            (selection) =>
              `    - ${selectionKey(selection)} exclusion removed because no selected pack declares it`,
          ),
        ]
      : []),
  ].join("\n");
}

function parseSelector(value: string): CapabilitySelection {
  const match = /^(skill|mcp|tool|hook|agent):([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(value);
  if (match === null) {
    throw new ConfigureCommandError(
      "invalid_capability_selector",
      `Invalid capability selector "${value}". Use skill:name, mcp:name, tool:name, hook:name, or agent:name.`,
    );
  }
  return { kind: match[1] as CapabilitySelection["kind"], name: match[2] as string };
}

function selectionKey(selection: CapabilitySelection): string {
  return `${selection.kind}:${selection.name}`;
}

function collect(value: string, previous: string[]): string[] {
  return [...previous, value];
}

export function createConfigureCommand(): Command {
  return new Command("configure")
    .description("Edit an existing Agentyx desired configuration.")
    .option("--add-pack <name>", "add a pack", collect, [])
    .option("--remove-pack <name>", "remove a pack", collect, [])
    .option("--enable <capability>", "enable an optional capability", collect, [])
    .option("--disable <capability>", "disable an optional capability", collect, [])
    .option("--exclude <kind:name>", "exclude a typed capability", collect, [])
    .option("--include <kind:name>", "remove a typed capability exclusion", collect, [])
    .option("--add-target <id>", "add a provider target", collect, [])
    .option("--remove-target <id>", "remove a provider target", collect, [])
    .option("--dry-run", "preview changes without writing", false)
    .option("--json", "print machine-readable JSON only", false)
    .option("--yes", "apply explicit mutations without confirmation", false)
    .option("--sync", "sync provider state after updating configuration", false)
    .action(async (options) => {
      await emit(() =>
        runConfigureCommand({
          addPacks: options.addPack,
          removePacks: options.removePack,
          enable: options.enable,
          disable: options.disable,
          addTargets: options.addTarget,
          removeTargets: options.removeTarget,
          exclude: options.exclude,
          include: options.include,
          dryRun: options.dryRun,
          json: options.json,
          yes: options.yes,
          sync: options.sync,
          cwd: process.cwd(),
          interactive: process.stdin.isTTY === true && !options.json && !options.dryRun,
        }),
      );
    });
}
