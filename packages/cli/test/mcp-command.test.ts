import { UnknownMcpServerError } from "@agentyx/core";
import { describe, expect, it } from "vitest";
import { createMcpCommand, runMcpListCommand, runMcpShowCommand } from "../src/commands/mcp.js";
import { createAgentyxProgram } from "../src/index.js";

describe("agentyx mcp list", () => {
  it("lists built-in MCP server identifiers", () => {
    expect(runMcpListCommand()).toBe(
      [
        "context7",
        "playwright",
        "codebase-memory",
        "github",
        "sentry",
        "chrome-devtools",
        "supabase",
      ].join("\n"),
    );
  });
});

describe("agentyx mcp show", () => {
  it("shows HTTP MCP server data without secrets", () => {
    expect(runMcpShowCommand({ name: "context7", json: false })).toBe(
      [
        "context7",
        "Fetch up-to-date library documentation from Context7.",
        "transport: http",
        "context cost: medium",
        "runtime: local — no package download on launch",
        "url: https://mcp.context7.com/mcp",
        "required environment",
        "  (none)",
      ].join("\n"),
    );
  });

  it("shows stdio MCP server data", () => {
    const output = runMcpShowCommand({ name: "playwright", json: false });

    expect(output).toContain("transport: stdio");
    expect(output).toContain("context cost: high");
    expect(output).toContain(
      "runtime: may-download — launching this server can fetch a package on first use",
    );
    expect(output).toContain("command: npx");
    expect(output).toContain("  @playwright/mcp@0.0.81");
  });

  it("prints JSON", () => {
    expect(JSON.parse(runMcpShowCommand({ name: "context7", json: true }))).toEqual({
      schemaVersion: 1,
      name: "context7",
      description: "Fetch up-to-date library documentation from Context7.",
      transport: "http",
      contextCost: "medium",
      runtime: "local",
      url: "https://mcp.context7.com/mcp",
      headers: {},
    });
  });

  it("fails cleanly for unknown MCP servers", () => {
    expect(() => runMcpShowCommand({ name: "nope", json: false })).toThrow(UnknownMcpServerError);
  });
});

describe("mcp command wiring", () => {
  it("declares list, show and serve", () => {
    expect(createMcpCommand().commands.map((command) => command.name())).toEqual([
      "list",
      "show",
      "serve",
    ]);
  });

  it("is registered on the agentyx program", () => {
    expect(createAgentyxProgram().commands.map((command) => command.name())).toContain("mcp");
  });
});
