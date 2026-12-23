import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { agentyxConfigSchema } from "@agentyx/core";
import { describe, expect, it } from "vitest";
import { buildAuditReport } from "../src/commands/audit.js";

const root = fileURLToPath(new URL("../../..", import.meta.url));

function markdown(dir: string): string[] {
  return readdirSync(join(root, dir), { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(".md"))
    .map((path) => join(dir, path));
}

const pages = [
  "README.md",
  "packages/cli/README.md",
  "packages/core/README.md",
  "packages/adapters/README.md",
  "docs/audit.md",
  "docs/reproducibility.md",
  "docs/stability.md",
  ...markdown("apps/web/src/content/docs"),
];

describe("documentation examples", () => {
  it("show only configurations that Agentyx accepts", () => {
    let checked = 0;

    for (const page of pages) {
      for (const [, block] of readFileSync(join(root, page), "utf8").matchAll(
        /```json\n([\s\S]*?)```/g,
      )) {
        const value: unknown = JSON.parse(block ?? "");

        if (typeof value !== "object" || value === null || !("packs" in value)) continue;
        expect(agentyxConfigSchema.safeParse(value).error, `${page}: ${block}`).toBeUndefined();
        checked += 1;
      }
    }

    expect(checked).toBeGreaterThan(5);
  });

  it("never run the unrelated unscoped npm package", () => {
    for (const page of pages) {
      const text = readFileSync(join(root, page), "utf8");

      // `npx --no-install agentyx` and `pnpm exec agentyx` name the project's own binary.
      expect(text, page).not.toMatch(
        /(?:npx|pnpm dlx|(?<!p)npm exec|bunx|yarn dlx)(?: -y)? agentyx\b/,
      );
      expect(text, page).not.toMatch(
        /(?:\bnpm i|\bnpm install|pnpm add|yarn add)(?: -\S+)* agentyx\b/,
      );
    }
  });

  it("list exactly the error codes the packages can raise", () => {
    const raised = new Set(["usage_error", "internal_error"]);

    for (const name of ["core", "adapters", "cli"]) {
      const src = `packages/${name}/src`;

      for (const path of readdirSync(join(root, src), { recursive: true, encoding: "utf8" })) {
        if (!path.endsWith(".ts")) continue;
        const source = readFileSync(join(root, src, path), "utf8");

        // Every domain error passes its code as the first literal argument.
        for (const [, code] of source.matchAll(
          /(?:\bsuper|\bnew \w*Error)\(\s*"([a-z]+(?:_[a-z]+)+)"/g,
        )) {
          raised.add(code ?? "");
        }
      }
    }

    const page = readFileSync(join(root, "apps/web/src/content/docs/reference/cli.md"), "utf8");
    const table = page.slice(
      page.indexOf("| Area | Codes |"),
      page.indexOf("\nDiagnostics inside"),
    );
    const documented = [...table.matchAll(/`([a-z_]+)`/g)].map(([, code]) => code ?? "");

    expect(documented.sort()).toEqual([...raised].sort());
  });

  it("ship a budget example that is within its own limits", async () => {
    const report = await buildAuditReport(join(root, "examples/context-budget"));

    expect(report.budget?.checks.filter((check) => check.basis === "expected")).toHaveLength(3);
    expect(report.budget?.status).toBe("within");
  });
});
