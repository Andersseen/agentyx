#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { agentyxAdaptersName } from "@agentyx/adapters";
import { agentyxCoreName } from "@agentyx/core";
import { Command, CommanderError } from "commander";
import { z } from "zod";
import { createAuditCommand } from "./commands/audit.js";
import { createConfigureCommand } from "./commands/configure.js";
import { createDoctorCommand } from "./commands/doctor.js";
import { createGraphCommand } from "./commands/graph.js";
import { createHookCommand } from "./commands/hook.js";
import { createInitCommand } from "./commands/init.js";
import { createInstallCommand } from "./commands/install.js";
import { createMcpCommand } from "./commands/mcp.js";
import { createOptimizeCommand } from "./commands/optimize.js";
import { createPackCommand } from "./commands/pack.js";
import { createRecommendCommand } from "./commands/recommend.js";
import { createReportCommand } from "./commands/report.js";
import { createResolveCommand } from "./commands/resolve.js";
import { createSkillCommand } from "./commands/skill.js";
import { createSourceCommand } from "./commands/source.js";
import { createSyncCommand } from "./commands/sync.js";
import { createTargetCommand } from "./commands/target.js";
import { createUninstallCommand } from "./commands/uninstall.js";
import { EXIT_CODES, renderFailure } from "./output.js";
import { cliVersion } from "./version.js";

export { cliVersion } from "./version.js";

const cliMetadataSchema = z.object({
  adaptersPackage: z.literal("agentyx-adapters"),
  corePackage: z.literal("agentyx-core"),
});

export function createAgentyxProgram(): Command {
  cliMetadataSchema.parse({
    adaptersPackage: agentyxAdaptersName,
    corePackage: agentyxCoreName,
  });

  return new Command()
    .name("agentyx")
    .description("Agentyx — provider-agnostic tooling for coding agents.")
    .version(cliVersion)
    .addCommand(createInitCommand())
    .addCommand(createGraphCommand())
    .addCommand(createDoctorCommand())
    .addCommand(createAuditCommand())
    .addCommand(createOptimizeCommand())
    .addCommand(createReportCommand())
    .addCommand(createConfigureCommand())
    .addCommand(createSyncCommand())
    .addCommand(createRecommendCommand())
    .addCommand(createResolveCommand())
    .addCommand(createSkillCommand())
    .addCommand(createSourceCommand())
    .addCommand(createMcpCommand())
    .addCommand(createPackCommand())
    .addCommand(createTargetCommand())
    .addCommand(createInstallCommand())
    .addCommand(createUninstallCommand())
    .addCommand(createHookCommand(), { hidden: true });
}

/**
 * Runs one command line and settles its exit code.
 *
 * Every failure ends here, whichever command it came from, so usage errors, domain errors and bugs
 * share one exit code and one `--json` shape.
 */
export async function runAgentyx(args: readonly string[]): Promise<void> {
  const program = createAgentyxProgram();
  const json = requestsJson(args);
  const observer = args[0] === "hook";

  for (const command of [program, ...descendants(program)]) {
    command.exitOverride();

    if (json || observer) {
      // The failure is reported below, or for the observer not at all.
      command.configureOutput({ outputError: () => {} });
    }
  }

  try {
    await program.parseAsync([...args], { from: "user" });
  } catch (error) {
    // `--help` and `--version` also arrive as exceptions, with a successful code.
    if (error instanceof CommanderError && error.exitCode === 0) {
      return;
    }

    // Providers read a hook's exit code: 2 can block the user's action. A command that generated
    // hooks run therefore never reports failure through it, and the observer prints nothing.
    process.exitCode = observer || isDoctorHook(args) ? EXIT_CODES.success : EXIT_CODES.failed;

    if (observer || (error instanceof CommanderError && !json)) {
      // Commander has already printed its own message.
      return;
    }

    process.stderr.write(`${renderFailure(error, json)}\n`);
  }
}

function descendants(command: Command): Command[] {
  return command.commands.flatMap((child) => [child, ...descendants(child)]);
}

/** Read from the raw arguments, because a command line that fails to parse has no options. */
function requestsJson(args: readonly string[]): boolean {
  const end = args.indexOf("--");
  const flags = end === -1 ? args : args.slice(0, end);

  return (
    flags.includes("--json") ||
    flags.includes("--format=json") ||
    flags.some((arg, index) => arg === "--format" && flags[index + 1] === "json")
  );
}

function isDoctorHook(args: readonly string[]): boolean {
  return args[0] === "doctor" && args.includes("--hook");
}

function isMainModule(): boolean {
  const entrypoint = process.argv[1];

  if (!entrypoint) {
    return false;
  }

  return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(entrypoint);
}

if (isMainModule()) {
  await runAgentyx(process.argv.slice(2));
}
