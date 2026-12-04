import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runAuditCommand } from "../src/commands/audit.js";
import { buildReportModel } from "../src/report/model.js";
import { renderReportHtml } from "../src/report/render.js";

const spawned = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", () => ({
  spawn: spawned,
  exec: spawned,
  execFile: spawned,
  fork: spawned,
  spawnSync: spawned,
  execSync: spawned,
  execFileSync: spawned,
}));

const SECRET_LINE = "INSTRUCTION-BODY-MARKER never leaves this file.";
let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "agentyx-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function config(value: unknown): Promise<void> {
  await writeFile(join(dir, ".agentyx.json"), JSON.stringify(value));
}

const audit = async () => JSON.parse(await runAuditCommand({ cwd: dir, json: true }));

async function tree(): Promise<string[]> {
  return (await readdir(dir, { recursive: true })).sort();
}

describe("agentyx audit", () => {
  it("audits a project without configuration or lock", async () => {
    const report = await audit();

    expect(report.schemaVersion).toBe(1);
    expect(report.project).toMatchObject({ configured: false, installation: "not-installed" });
    expect(report.harness.footprint).toBeNull();
    expect(report.providers.map((provider: { id: string }) => provider.id)).toEqual([
      "codex",
      "claude",
      "kimi",
      "qwen",
    ]);
  });

  it("separates metadata from bodies and keeps unavailable measurements unavailable", async () => {
    await config({ packs: ["efficiency", "agentic"], targets: ["codex", "claude"] });
    await writeFile(join(dir, "AGENTS.md"), `# Rules\n\n${SECRET_LINE}\n`.repeat(200));

    const report = await audit();
    const verification = report.skills.items.filter(
      (skill: { name: string }) => skill.name === "verification",
    );

    expect(verification).toHaveLength(1);
    expect(verification[0].packs).toEqual(["efficiency", "agentic"]);
    expect(report.skills.bodies.bytes).toBeGreaterThan(report.skills.metadata.bytes);
    expect(report.providers[0].instructions.residentBytes).toBeGreaterThan(8192);
    expect(report.recommendations.map((item: { code: string }) => item.code)).toContain(
      "large_resident_instructions",
    );
    for (const measurement of report.measurements) {
      expect(measurement).toMatchObject({ evidence: "unavailable", tokens: null });
    }
  });

  it("emits no instruction or Skill bodies and no absolute paths", async () => {
    await config({ packs: ["technical"], targets: ["claude"] });
    await writeFile(join(dir, "AGENTS.md"), SECRET_LINE);

    for (const json of [true, false]) {
      const output = await runAuditCommand({ cwd: dir, json });

      expect(output).not.toContain("INSTRUCTION-BODY-MARKER");
      expect(output).not.toContain("# Engineering principles");
      expect(output).not.toContain(dir);
    }
  });

  it("writes nothing and starts no process", async () => {
    await config({ packs: ["efficiency"], targets: ["codex", "claude", "kimi", "qwen"] });
    await mkdir(join(dir, ".git"));
    const before = await tree();
    const configBefore = await readFile(join(dir, ".agentyx.json"), "utf8");

    await runAuditCommand({ cwd: dir, json: false });

    expect(await tree()).toEqual(before);
    expect(await readFile(join(dir, ".agentyx.json"), "utf8")).toBe(configBefore);
    expect(spawned).not.toHaveBeenCalled();
  });

  it("does not call Skills of an unobservable provider dormant", async () => {
    await config({ packs: ["technical"], targets: ["codex"] });

    const report = await audit();

    expect(
      report.observations.capabilities.every(
        (item: { state: string }) => item.state === "unobservable",
      ),
    ).toBe(true);
  });

  it("refuses an invalid configuration instead of repairing it", async () => {
    await config({ packs: "technical" });

    await expect(runAuditCommand({ cwd: dir, json: true })).rejects.toThrow(/\.agentyx\.json/);
  });

  it("adds a context-efficiency section to the report without instruction bodies", async () => {
    await config({ packs: ["technical"], targets: ["claude"] });
    await writeFile(join(dir, "CLAUDE.md"), SECRET_LINE);

    const html = renderReportHtml(await buildReportModel(dir));

    expect(html).toContain("Context efficiency");
    expect(html).toContain("CLAUDE.md");
    expect(html).toContain("not tokens");
    expect(html).not.toContain("INSTRUCTION-BODY-MARKER");
  });
});
