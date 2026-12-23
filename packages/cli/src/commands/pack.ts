import { builtInMcpServerRegistry, builtInPackRegistry, UnknownPackError } from "@agentyx/core";
import { Command } from "commander";
import { emit, section, toJsonDocument } from "../output.js";

export function runPackListCommand(input: { readonly json: boolean } = { json: false }): string {
  if (input.json) {
    return toJsonDocument({
      packs: [...builtInPackRegistry.values()].map(({ name, category, description }) => ({
        name,
        category,
        description,
      })),
    });
  }

  return [...builtInPackRegistry.values()]
    .map((pack) => `${pack.name.padEnd(14)} ${pack.category}`)
    .join("\n");
}

export interface PackShowCommandInput {
  readonly name: string;
  readonly json: boolean;
}

export function runPackShowCommand(input: PackShowCommandInput): string {
  const pack = builtInPackRegistry.get(input.name);

  if (pack === undefined) {
    throw new UnknownPackError(input.name, undefined, [...builtInPackRegistry.keys()]);
  }

  if (input.json) {
    return toJsonDocument(pack);
  }

  return [
    pack.name,
    pack.description ?? "",
    `category: ${pack.category}`,
    section("Skills", pack.skills),
    section(
      "MCP",
      pack.mcpServers.map(
        (server) => `${server.name}    ${server.activation}${mayDownloadHint(server.name)}`,
      ),
    ),
    section(
      "Tools",
      pack.tools.map((tool) => `${tool.name}    ${tool.activation}`),
    ),
    section(
      "Hooks",
      pack.hooks.map((hook) => `${hook.name}    ${hook.activation}`),
    ),
    section(
      "Agents",
      pack.agents.map((agent) => `${agent.name}    ${agent.activation}`),
    ),
  ].join("\n");
}

export function createPackCommand(): Command {
  const pack = new Command("pack").description("Inspect Agentyx capability packs.");

  pack
    .command("list")
    .description("List built-in pack identifiers and categories.")
    .option("--json", "print machine-readable JSON only", false)
    .action(async (options: { json: boolean }) => {
      await emit(() => runPackListCommand({ json: options.json }));
    });

  pack
    .command("show")
    .description("Print one pack definition.")
    .argument("<name>", "pack identifier, for example efficiency")
    .option("--json", "print machine-readable JSON only", false)
    .action(async (name: string, options: { json: boolean }) => {
      await emit(() => runPackShowCommand({ name, json: options.json }));
    });

  return pack;
}

/** A short warning for an MCP capability whose launch can fetch a package on first use. */
function mayDownloadHint(name: string): string {
  if (!builtInMcpServerRegistry.has(name)) {
    return "";
  }

  return builtInMcpServerRegistry.get(name).runtime === "may-download"
    ? " (runtime may fetch a package on first launch)"
    : "";
}
