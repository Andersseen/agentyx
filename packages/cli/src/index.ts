#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { agentyxAdaptersName } from "@agentyx/adapters";
import { agentyxCoreName } from "@agentyx/core";
import { Command } from "commander";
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

function isMainModule(): boolean {
  const entrypoint = process.argv[1];

  if (!entrypoint) {
    return false;
  }

  return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(entrypoint);
}

if (isMainModule()) {
  await createAgentyxProgram().parseAsync(process.argv);
}
