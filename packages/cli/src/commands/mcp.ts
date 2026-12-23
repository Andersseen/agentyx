import { builtInMcpServerRegistry } from "@agentyx/core";
import { Command } from "commander";
import { emit, section, toJsonDocument } from "../output.js";

export function runMcpListCommand(input: { readonly json: boolean } = { json: false }): string {
  if (input.json) {
    return toJsonDocument({ mcpServers: builtInMcpServerRegistry.names.map((name) => ({ name })) });
  }

  return builtInMcpServerRegistry.names.join("\n");
}

export interface McpShowCommandInput {
  readonly name: string;
  readonly json: boolean;
}

export function runMcpShowCommand(input: McpShowCommandInput): string {
  const server = builtInMcpServerRegistry.get(input.name);

  if (input.json) {
    return toJsonDocument(redactedServer(server));
  }

  const common = [
    server.name,
    server.description,
    `transport: ${server.transport}`,
    `context cost: ${server.contextCost ?? "unspecified"}`,
    `runtime: ${runtimeDescription(server.runtime)}`,
  ];

  if (server.transport === "stdio") {
    return [
      ...common,
      `command: ${server.command}`,
      section("args", server.args),
      section(
        "required environment",
        Object.values(server.env).map((reference) => reference.fromEnv),
      ),
    ].join("\n");
  }

  return [
    ...common,
    `url: ${server.url}`,
    section(
      "required environment",
      Object.values(server.headers).map((reference) => reference.fromEnv),
    ),
  ].join("\n");
}

export function createMcpCommand(): Command {
  const mcp = new Command("mcp").description(
    "Inspect MCP servers Agentyx ships with, or serve Skills over MCP.",
  );

  mcp
    .command("list")
    .description("List the built-in MCP server identifiers.")
    .option("--json", "print machine-readable JSON only", false)
    .action(async (options: { json: boolean }) => {
      await emit(() => runMcpListCommand({ json: options.json }));
    });

  mcp
    .command("show")
    .description("Print one MCP server definition without secret values.")
    .argument("<name>", "MCP server identifier, for example context7")
    .option("--json", "print machine-readable JSON only", false)
    .action(async (name: string, options: { json: boolean }) => {
      await emit(() => runMcpShowCommand({ name, json: options.json }));
    });

  mcp
    .command("serve")
    .description(
      "Experimental: serve the Skills of the named packs to an MCP client over stdio. Writes nothing.",
    )
    .requiredOption("--pack <name>", "built-in pack to serve; repeatable", collectPack)
    .option("--tools", "offer tools, for clients without the MCP Skills extension", false)
    .action(async (options: { pack: string[]; tools: boolean }) => {
      // Loaded on demand: no other command needs the MCP SDK.
      const { runMcpServeCommand } = await import("../mcp/serve.js");

      await runMcpServeCommand({
        packs: options.pack,
        tools: options.tools,
        cwd: process.cwd(),
      });
    });

  return mcp;
}

function collectPack(value: string, previous: string[] = []): string[] {
  return [...previous, value];
}

function redactedServer(server: ReturnType<typeof builtInMcpServerRegistry.get>) {
  return server;
}

function runtimeDescription(runtime: string | undefined): string {
  if (runtime === "may-download") {
    return "may-download — launching this server can fetch a package on first use";
  }

  if (runtime === "local") {
    return "local — no package download on launch";
  }

  return "unspecified";
}
