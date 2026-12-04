import { describe, expect, it } from "vitest";
import { builtInAdapterRegistry } from "../src/index.js";

const loading = (id: string) => {
  const context = builtInAdapterRegistry.get(id).capabilities.context;
  if (context === undefined) throw new Error(`${id} declares no context loading`);
  return context;
};

describe("provider context loading", () => {
  it("cites official references and a review date for every built-in provider", () => {
    for (const id of builtInAdapterRegistry.ids) {
      expect(loading(id).references.length, id).toBeGreaterThan(0);
      expect(
        loading(id).references.every((url) => url.startsWith("https://")),
        id,
      ).toBe(true);
      expect(loading(id).reviewed, id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("keeps undocumented Kimi behaviour unknown despite supporting Skills", () => {
    expect(builtInAdapterRegistry.get("kimi").capabilities.skills).toBe(true);
    expect(loading("kimi")).toMatchObject({
      skillCatalog: "unknown",
      skillBody: "unknown",
      visibility: "unknown",
      instructions: { loading: "unknown" },
    });
  });

  it("records the documented differences between providers", () => {
    expect(loading("codex").instructions.maxBytes).toBe(32768);
    expect(loading("codex").mcpDefinitions).toBe("unknown");
    expect(loading("claude").mcpDefinitions).toBe("deferred");
    expect(loading("claude").instructions.fallback).toContain("AGENTS.md");
    expect(loading("qwen").skillCatalog).toBe("metadata-resident");
  });

  it("only gives hook context meaning to a provider whose hook value Agentyx records", () => {
    for (const id of builtInAdapterRegistry.ids) {
      const records = builtInAdapterRegistry.get(id).capabilities.observability?.contextTokens;

      expect(loading(id).hookContextMeaning !== undefined, id).toBe(records === true);
    }
  });
});
