import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runDoctorCommand } from "../src/commands/doctor.js";
import { runInstallCommand } from "../src/commands/install.js";
import { runSyncCommand } from "../src/commands/sync.js";
import {
  createUninstallCommand,
  runUninstallCommand,
  UninstallCommandError,
} from "../src/commands/uninstall.js";
import { createAgentyxProgram } from "../src/index.js";

const installInput = {
  packs: [],
  enable: [],
  targets: [],
  skills: [],
  mcpServers: [],
  select: false,
  dryRun: false,
  json: false,
};

let projectDir: string;

beforeEach(async () => {
  projectDir = await mkdtemp(join(tmpdir(), "agentyx-uninstall-"));
});

afterEach(async () => {
  await rm(projectDir, { recursive: true, force: true });
});

async function writeConfig(config: Record<string, unknown>): Promise<void> {
  await writeFile(join(projectDir, ".agentyx.json"), JSON.stringify(config), "utf8");
}

describe("agentyx uninstall", () => {
  it("removes everything it installed and leaves the configuration in place", async () => {
    await writeConfig({ packs: ["technical"], targets: ["codex", "claude"] });
    await runInstallCommand({ ...installInput, cwd: projectDir });

    const output = await runUninstallCommand({
      targets: [],
      dryRun: false,
      json: false,
      cwd: projectDir,
    });

    expect(output).toContain("Agentyx uninstall");
    expect(output).toContain("delete    .agents/skills/code-quality/SKILL.md");
    expect(await readdir(projectDir)).toEqual([".agentyx.json"]);
  });

  it("changes nothing on a dry run", async () => {
    await writeConfig({ packs: ["technical"], targets: ["codex"] });
    await runInstallCommand({ ...installInput, cwd: projectDir });

    const output = await runUninstallCommand({
      targets: [],
      dryRun: true,
      json: false,
      cwd: projectDir,
    });

    expect(output).toContain("Agentyx uninstall (dry run)");
    expect(output).toContain("Nothing was removed.");
    expect((await readdir(projectDir)).sort()).toEqual([
      ".agents",
      ".agentyx.json",
      ".agentyx.lock.json",
    ]);
  });

  it("keeps a managed file that was edited after installation", async () => {
    await writeConfig({ packs: ["technical"], targets: ["codex"] });
    await runInstallCommand({ ...installInput, cwd: projectDir });

    const path = join(projectDir, ".agents", "skills", "code-quality", "SKILL.md");
    await writeFile(path, "my own notes\n", "utf8");

    const output = await runUninstallCommand({
      targets: [],
      dryRun: false,
      json: false,
      cwd: projectDir,
    });

    expect(output).toContain("Kept");
    expect(await readFile(path, "utf8")).toBe("my own notes\n");
  });

  it("never removes files it did not install", async () => {
    await writeConfig({ packs: ["technical"], targets: ["codex"] });
    await runInstallCommand({ ...installInput, cwd: projectDir });
    await mkdir(join(projectDir, ".agents", "skills", "my-own"), { recursive: true });
    await writeFile(join(projectDir, ".agents", "skills", "my-own", "SKILL.md"), "mine\n", "utf8");

    await runUninstallCommand({ targets: [], dryRun: false, json: false, cwd: projectDir });

    expect(await readdir(join(projectDir, ".agents", "skills"))).toEqual(["my-own"]);
  });

  it("takes back only its own MCP entries", async () => {
    await writeFile(
      join(projectDir, ".mcp.json"),
      `${JSON.stringify({ mcpServers: { mine: { type: "stdio", command: "mine", args: [] } } }, null, 2)}\n`,
      "utf8",
    );
    await writeConfig({ packs: ["angular"], targets: ["claude"] });
    await runInstallCommand({ ...installInput, cwd: projectDir });

    await runUninstallCommand({ targets: [], dryRun: false, json: false, cwd: projectDir });

    const config = JSON.parse(await readFile(join(projectDir, ".mcp.json"), "utf8"));

    expect(config.mcpServers.context7).toBeUndefined();
    expect(config.mcpServers.mine).toEqual({ type: "stdio", command: "mine", args: [] });
  });

  it.each([
    ["claude", ".claude/settings.json"],
    ["qwen", ".qwen/settings.json"],
  ])("keeps no lock for %s settings that are the user's again", async (target, path) => {
    const mine = { permissions: { allow: ["Bash(ls)"] } };
    await writeConfig({ packs: ["efficiency"], targets: [target] });
    await mkdir(join(projectDir, path, ".."), { recursive: true });
    await writeFile(join(projectDir, path), JSON.stringify(mine));
    await runInstallCommand({ ...installInput, cwd: projectDir });
    await runUninstallCommand({ targets: [], dryRun: false, json: false, cwd: projectDir });

    expect(JSON.parse(await readFile(join(projectDir, path), "utf8"))).toEqual(mine);
    expect(await readdir(projectDir)).not.toContain(".agentyx.lock.json");
  });

  it("uninstalls a single target and keeps the rest recorded", async () => {
    await writeConfig({ packs: ["technical"], targets: ["codex", "claude"] });
    await runInstallCommand({ ...installInput, cwd: projectDir });

    await runUninstallCommand({
      targets: ["claude"],
      dryRun: false,
      json: false,
      cwd: projectDir,
    });

    expect((await readdir(projectDir)).sort()).toEqual([
      ".agents",
      ".agentyx.json",
      ".agentyx.lock.json",
    ]);
    expect(await readdir(join(projectDir, ".agents", "skills"))).toHaveLength(4);
  });

  it("fails when the project has no recorded installation", async () => {
    await writeConfig({ packs: ["technical"], targets: ["codex"] });

    await expect(
      runUninstallCommand({ targets: [], dryRun: false, json: false, cwd: projectDir }),
    ).rejects.toThrow(UninstallCommandError);
  });

  it("fails when a named target was never installed", async () => {
    await writeConfig({ packs: ["technical"], targets: ["codex"] });
    await runInstallCommand({ ...installInput, cwd: projectDir });

    await expect(
      runUninstallCommand({ targets: ["claude"], dryRun: false, json: false, cwd: projectDir }),
    ).rejects.toThrow(UninstallCommandError);
  });

  it("emits machine-readable JSON", async () => {
    await writeConfig({ packs: ["technical"], targets: ["codex"] });
    await runInstallCommand({ ...installInput, cwd: projectDir });

    const document = JSON.parse(
      await runUninstallCommand({ targets: [], dryRun: true, json: true, cwd: projectDir }),
    );

    expect(document).toMatchObject({ dryRun: true, targets: ["codex"], kept: [] });
    expect(document.summary.delete).toBe(4);
  });
});

describe("targeted uninstall of targets that share a directory (AGX-AUD-001)", () => {
  const shared = [
    ".agents/skills/api-design/SKILL.md",
    ".agents/skills/code-quality/SKILL.md",
    ".agents/skills/code-review/SKILL.md",
    ".agents/skills/engineering-principles/SKILL.md",
  ];

  async function lock(): Promise<{ entries: Array<{ path: string; targets: string[] }> }> {
    return JSON.parse(await readFile(join(projectDir, ".agentyx.lock.json"), "utf8"));
  }

  async function uninstall(target: string, options: { dryRun?: boolean } = {}) {
    return JSON.parse(
      await runUninstallCommand({
        targets: [target],
        dryRun: options.dryRun === true,
        json: true,
        cwd: projectDir,
      }),
    );
  }

  beforeEach(async () => {
    await writeConfig({ packs: ["technical"], targets: ["codex", "kimi"] });
    await runInstallCommand({ ...installInput, cwd: projectDir });
  });

  it.each([
    ["kimi", "codex"],
    ["codex", "kimi"],
  ])("removes %s then %s and leaves nothing owned", async (first, second) => {
    expect((await lock()).entries.map((entry) => entry.path)).toEqual(shared);

    const partial = await uninstall(first);

    expect(partial.plans[0].deletions).toEqual([]);
    expect(partial.plans[0].releases).toEqual(
      shared.map((path) => ({
        type: "release-ownership",
        kind: "skill",
        skill: path.split("/")[2],
        path,
        remaining: [second],
      })),
    );
    expect(partial.summary.delete).toBe(0);
    expect((await lock()).entries.map((entry) => entry.targets)).toEqual(
      shared.map(() => [second]),
    );
    expect((await readdir(join(projectDir, ".agents/skills"))).sort()).toEqual([
      "api-design",
      "code-quality",
      "code-review",
      "engineering-principles",
    ]);

    const final = await uninstall(second);

    expect(final.plans[0].releases).toEqual([]);
    expect(final.summary.delete).toBe(4);
    expect(await readdir(projectDir)).toEqual([".agentyx.json"]);
  });

  it("predicts the real run exactly on a dry run, and writes nothing", async () => {
    const before = await readFile(join(projectDir, ".agentyx.lock.json"), "utf8");
    const preview = await uninstall("kimi", { dryRun: true });

    expect(await readFile(join(projectDir, ".agentyx.lock.json"), "utf8")).toBe(before);

    const real = await uninstall("kimi");

    expect({ ...real, dryRun: true }).toEqual(preview);
  });

  it("says in text that the shared files stay for the other target", async () => {
    const output = await runUninstallCommand({
      targets: ["kimi"],
      dryRun: false,
      json: false,
      cwd: projectDir,
    });

    expect(output).toContain(
      "kept      .agents/skills/code-quality/SKILL.md (still used by: codex)",
    );
    expect(output).toContain(
      "Uninstalled: 0 removed, 0 kept. 4 shared file(s) stay for other targets.",
    );
  });

  it("refuses to repeat a completed targeted uninstall and changes nothing", async () => {
    await uninstall("kimi");

    const before = await readFile(join(projectDir, ".agentyx.lock.json"), "utf8");

    await expect(uninstall("kimi")).rejects.toThrow(UninstallCommandError);
    expect(await readFile(join(projectDir, ".agentyx.lock.json"), "utf8")).toBe(before);
    expect((await readdir(join(projectDir, ".agents/skills"))).length).toBe(4);
  });

  it("keeps an edited shared skill and an unrelated user skill", async () => {
    await mkdir(join(projectDir, ".agents/skills/mine"), { recursive: true });
    await writeFile(join(projectDir, ".agents/skills/mine/SKILL.md"), "mine\n", "utf8");
    await writeFile(join(projectDir, shared[0] as string), "edited\n", "utf8");

    await uninstall("kimi");

    const final = await uninstall("codex");

    expect(final.kept).toEqual([shared[0]]);
    expect(final.summary).toMatchObject({ delete: 3, conflict: 1 });
    expect((await readdir(join(projectDir, ".agents/skills"))).sort()).toEqual([
      "api-design",
      "mine",
    ]);
    expect(await readFile(join(projectDir, shared[0] as string), "utf8")).toBe("edited\n");
    expect(await readFile(join(projectDir, ".agents/skills/mine/SKILL.md"), "utf8")).toBe("mine\n");
  });

  it("leaves a third target's private files and ownership alone", async () => {
    await writeConfig({ packs: ["technical"], targets: ["codex", "kimi", "claude"] });
    await runInstallCommand({ ...installInput, cwd: projectDir });
    await uninstall("codex");

    const owners = Object.fromEntries(
      (await lock()).entries.map((entry) => [entry.path, entry.targets]),
    );

    expect(owners[".agents/skills/code-review/SKILL.md"]).toEqual(["kimi"]);
    expect(owners[".claude/skills/code-review/SKILL.md"]).toEqual(["claude"]);

    await uninstall("kimi");

    expect(await readdir(projectDir)).toEqual(
      expect.arrayContaining([".agentyx.json", ".agentyx.lock.json", ".claude"]),
    );
    expect(await readdir(projectDir)).not.toContain(".agents");
    expect((await lock()).entries.every((entry) => entry.targets.join() === "claude")).toBe(true);
  });

  describe("a lock an earlier release left naming both targets", () => {
    /** 0.27 and earlier kept `["codex", "kimi"]` after `uninstall --target kimi`. */
    async function writeStaleLock(): Promise<void> {
      const current = await lock();

      expect(current.entries.every((entry) => entry.targets.join() === "codex,kimi")).toBe(true);
      await writeConfig({ packs: ["technical"], targets: ["codex"] });
    }

    it("is reported by doctor and corrected by sync without touching the files", async () => {
      await writeStaleLock();

      const report = await runDoctorCommand({ json: true, cwd: projectDir });
      const diagnostic = report.diagnostics.find((item) => item.code === "stale_lock_ownership");

      expect(diagnostic?.level).toBe("warning");
      expect(diagnostic?.message).toContain("kimi");
      expect(diagnostic?.message).toContain("agentyx sync");

      const preview = JSON.parse(
        await runSyncCommand({ cwd: projectDir, dryRun: true, json: true, force: false }),
      );

      expect(preview.summary).toMatchObject({ create: 0, update: 0, delete: 0, conflict: 0 });
      expect(
        preview.plans.find((plan: { target: string }) => plan.target === "kimi").releases,
      ).toHaveLength(4);

      await runSyncCommand({ cwd: projectDir, dryRun: false, json: true, force: false });

      expect((await lock()).entries.map((entry) => entry.targets)).toEqual(
        shared.map(() => ["codex"]),
      );
      expect(
        (await runDoctorCommand({ json: true, cwd: projectDir })).diagnostics.map(
          (item) => item.code,
        ),
      ).not.toContain("stale_lock_ownership");

      const final = await uninstall("codex");

      expect(final.summary.delete).toBe(4);
      expect(await readdir(projectDir)).toEqual([".agentyx.json"]);
    });
  });
});

describe("uninstall command wiring", () => {
  it("declares its flags", () => {
    const command = createUninstallCommand();

    expect(command.name()).toBe("uninstall");
    expect(command.options.map((option) => option.long).sort()).toEqual([
      "--dry-run",
      "--json",
      "--target",
    ]);
  });

  it("is registered on the agentyx program", () => {
    expect(createAgentyxProgram().commands.map((command) => command.name())).toContain("uninstall");
  });
});
