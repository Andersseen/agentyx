import { cp, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createDoctorCommand,
  doctorExitCode,
  renderDoctorHookOutput,
  renderDoctorQuietReport,
  renderDoctorReport,
  runDoctorCommand,
} from "../src/commands/doctor.js";
import { runInstallCommand } from "../src/commands/install.js";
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

const fixturesPath = fileURLToPath(
  new URL("../../../packages/core/test/fixtures", import.meta.url),
);

let projectDir: string;

beforeEach(async () => {
  projectDir = await mkdtemp(join(tmpdir(), "agentyx-doctor-"));
});

afterEach(async () => {
  await rm(projectDir, { recursive: true, force: true });
});

async function writeConfig(config: Record<string, unknown>): Promise<void> {
  await writeFile(
    join(projectDir, ".agentyx.json"),
    `${JSON.stringify(config, null, 2)}\n`,
    "utf8",
  );
}

describe("agentyx doctor", () => {
  it("warns that a resolvable configuration is not yet installed", async () => {
    await cp(join(fixturesPath, "typescript-project"), projectDir, { recursive: true });
    await writeConfig({ packs: ["technical", "typescript"], targets: ["codex"] });

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.status).toBe("warnings");
    expect(report.readiness).toEqual({
      configuration: { state: "ready" },
      installation: { state: "not-ready" },
      localPrerequisites: { state: "ready" },
    });
    expect(report.diagnostics).toContainEqual({
      level: "warning",
      code: "installation_pending",
      message:
        "7 file(s) to create, 0 to update and 0 to remove are not yet installed. Run agentyx sync to apply them.",
    });
    expect(report.project).toMatchObject({
      packageManager: "pnpm",
      detectedPacks: ["typescript"],
      recommendedPacks: ["technical", "typescript"],
      config: { present: true, valid: true },
    });
    expect(report.resolution).toMatchObject({
      resolvedPacks: ["technical", "typescript"],
      skillsCount: 7,
    });
    expect(report.installation.summary).toEqual({
      create: 7,
      update: 0,
      unchanged: 0,
      conflict: 0,
      delete: 0,
    });
    expect(await readdir(projectDir)).not.toContain(".agents");
  });

  it("warns when config is missing", async () => {
    await writeFile(join(projectDir, "package.json"), "{}\n", "utf8");

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.status).toBe("warnings");
    expect(report.readiness).toMatchObject({
      configuration: { state: "not-ready" },
      installation: { state: "unknown" },
      localPrerequisites: { state: "unknown" },
    });
    expect(report.diagnostics).toContainEqual({
      level: "warning",
      code: "agentyx_config_missing",
      message: ".agentyx.json is missing. Run agentyx init to create it.",
    });
  });

  it("reports malformed config as an error", async () => {
    await writeFile(join(projectDir, ".agentyx.json"), "{", "utf8");

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.status).toBe("errors");
    expect(report.readiness).toMatchObject({
      configuration: { state: "not-ready" },
      installation: { state: "unknown" },
      localPrerequisites: { state: "unknown" },
    });
    expect(
      report.diagnostics.some((diagnostic) => diagnostic.code === "agentyx_config_parse_error"),
    ).toBe(true);
  });

  it("reports unknown targets as errors", async () => {
    await writeConfig({ packs: ["typescript"], targets: ["opencode"] });

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.status).toBe("errors");
    expect(report.targets).toContainEqual({
      id: "opencode",
      known: false,
      name: undefined,
      skillsPath: undefined,
      skillsPathExists: undefined,
      mcpPath: undefined,
      mcpPathExists: undefined,
    });
  });

  it("warns when no targets are configured", async () => {
    await writeConfig({ packs: ["technical"], targets: [] });

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.status).toBe("warnings");
    expect(report.diagnostics).toContainEqual({
      level: "warning",
      code: "no_targets_configured",
      message: "No targets are configured. Add a target to .agentyx.json, or pass --target.",
    });
  });

  it("warns when a selected tool's executable is not on PATH", async () => {
    await writeConfig({ packs: ["efficiency"], enable: ["rtk"], targets: ["codex"] });
    const originalPath = process.env.PATH;
    process.env.PATH = "";

    try {
      const report = await runDoctorCommand({ json: false, cwd: projectDir });

      expect(report.resolution.tools).toContainEqual({
        name: "rtk",
        activation: "optional",
        active: true,
        available: false,
      });
      expect(report.status).toBe("warnings");
      expect(report.diagnostics).toContainEqual({
        level: "warning",
        code: "required_tool_missing",
        message:
          'Tool "rtk" is selected but its executable was not found on PATH. Install from the rtk-ai/rtk project if your local workflow benefits from it.',
      });
    } finally {
      if (originalPath === undefined) {
        delete process.env.PATH;
      } else {
        process.env.PATH = originalPath;
      }
    }
  });

  it("does not warn about a disabled optional tool that is absent", async () => {
    await writeConfig({ packs: ["efficiency"], targets: ["codex"] });

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(
      report.diagnostics.some((diagnostic) => diagnostic.code === "required_tool_missing"),
    ).toBe(false);
  });

  it("explains when a provider could observe activity but no observer hooks are selected", async () => {
    await writeConfig({ packs: ["technical"], targets: ["codex"] });

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.diagnostics).toContainEqual(
      expect.objectContaining({
        level: "info",
        code: "observation_not_enabled",
        message: expect.stringContaining("Select the efficiency pack and sync"),
      }),
    );
  });

  it("asks Codex users to review project hooks before expecting activity", async () => {
    await writeConfig({ packs: ["efficiency"], targets: ["codex"] });
    await runInstallCommand({ ...installInput, cwd: projectDir });
    await mkdir(join(projectDir, "node_modules", ".bin"), { recursive: true });
    await writeFile(join(projectDir, "node_modules", ".bin", "agentyx"), "", "utf8");

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.diagnostics).toContainEqual(
      expect.objectContaining({
        level: "info",
        code: "observer_hooks_review_required",
        message: expect.stringContaining("review and trust the configured project hooks in /hooks"),
      }),
    );
  });

  it("checks active stdio MCP commands without executing them", async () => {
    await writeConfig({ packs: ["efficiency"], enable: ["codebase-memory"], targets: ["codex"] });
    const originalPath = process.env.PATH;
    process.env.PATH = "";

    try {
      const report = await runDoctorCommand({ json: false, cwd: projectDir });

      expect(report.readiness.localPrerequisites.state).toBe("not-ready");
      expect(report.diagnostics).toContainEqual(
        expect.objectContaining({
          code: "mcp_command_missing",
          capability: { kind: "mcp", name: "codebase-memory" },
          requirement: { kind: "command", name: "codebase-memory-mcp" },
        }),
      );
    } finally {
      if (originalPath === undefined) delete process.env.PATH;
      else process.env.PATH = originalPath;
    }
  });

  it("does not check disabled or excluded MCP servers", async () => {
    await writeConfig({ packs: ["testing", "ui-ux"], targets: ["codex"] });
    const originalPath = process.env.PATH;
    process.env.PATH = "";

    try {
      const disabled = await runDoctorCommand({ json: false, cwd: projectDir });
      expect(
        disabled.diagnostics.some((diagnostic) => diagnostic.code === "mcp_command_missing"),
      ).toBe(false);

      await writeConfig({
        packs: ["testing", "ui-ux"],
        exclude: { mcpServers: ["playwright"] },
        targets: ["codex"],
      });
      const excluded = await runDoctorCommand({ json: false, cwd: projectDir });
      expect(
        excluded.diagnostics.some((diagnostic) => diagnostic.code === "mcp_command_missing"),
      ).toBe(false);
      expect(excluded.readiness.localPrerequisites.state).toBe("ready");
    } finally {
      if (originalPath === undefined) delete process.env.PATH;
      else process.env.PATH = originalPath;
    }
  });

  it("checks MCP environment names without exposing secret values", async () => {
    await writeConfig({ packs: ["data"], enable: ["supabase"], targets: ["codex"] });
    const original = process.env.SUPABASE_ACCESS_TOKEN;
    process.env.SUPABASE_ACCESS_TOKEN = "agentyx-test-secret-do-not-print";

    try {
      const report = await runDoctorCommand({ json: false, cwd: projectDir });
      const text = renderDoctorReport(report, false);
      const json = renderDoctorReport(report, true);

      expect(
        report.diagnostics.some((diagnostic) => diagnostic.code === "mcp_environment_missing"),
      ).toBe(false);
      expect(text).not.toContain("agentyx-test-secret-do-not-print");
      expect(json).not.toContain("agentyx-test-secret-do-not-print");
    } finally {
      if (original === undefined) delete process.env.SUPABASE_ACCESS_TOKEN;
      else process.env.SUPABASE_ACCESS_TOKEN = original;
    }
  });

  it("reports missing and empty MCP environment references", async () => {
    await writeConfig({ packs: ["data"], enable: ["supabase"], targets: ["codex"] });
    const original = process.env.SUPABASE_ACCESS_TOKEN;

    try {
      delete process.env.SUPABASE_ACCESS_TOKEN;
      const missing = await runDoctorCommand({ json: false, cwd: projectDir });
      expect(missing.diagnostics).toContainEqual(
        expect.objectContaining({
          code: "mcp_environment_missing",
          capability: { kind: "mcp", name: "supabase" },
          requirement: { kind: "environment", name: "SUPABASE_ACCESS_TOKEN" },
        }),
      );

      process.env.SUPABASE_ACCESS_TOKEN = "";
      const empty = await runDoctorCommand({ json: false, cwd: projectDir });
      expect(
        empty.diagnostics.some((diagnostic) => diagnostic.code === "mcp_environment_missing"),
      ).toBe(true);
    } finally {
      if (original === undefined) delete process.env.SUPABASE_ACCESS_TOKEN;
      else process.env.SUPABASE_ACCESS_TOKEN = original;
    }
  });

  it("turns malformed provider MCP configuration into a diagnostic", async () => {
    await writeConfig({ packs: ["testing"], enable: ["playwright"], targets: ["claude"] });
    await writeFile(join(projectDir, ".mcp.json"), "{\n", "utf8");

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.diagnostics).toContainEqual(
      expect.objectContaining({ code: "provider_config_parse_error" }),
    );
    expect(report.readiness.installation.state).toBe("unknown");
    expect(await readdir(projectDir)).toContain(".mcp.json");
  });

  it("warns when Angular is detected but only TypeScript is configured", async () => {
    await cp(join(fixturesPath, "angular-project"), projectDir, { recursive: true });
    await writeConfig({ packs: ["technical", "typescript"], targets: ["codex"] });

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.status).toBe("warnings");
    expect(report.diagnostics).toContainEqual({
      level: "warning",
      code: "detected_angular_configured_typescript",
      message: "Angular detected but project config uses only `typescript`.",
    });
  });

  it("suggests a detected but unconfigured pack as info, not a warning", async () => {
    await cp(join(fixturesPath, "angular-project"), projectDir, { recursive: true });
    await writeConfig({ packs: ["technical", "typescript"], targets: ["codex"] });

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.recommendations.missingPacks.map((pack) => pack.name)).toContain("angular");
    expect(report.diagnostics).toContainEqual(
      expect.objectContaining({ level: "info", code: "recommended_pack_available" }),
    );
    expect(renderDoctorReport(report, false)).toContain("Suggestions");
  });

  it("does not suggest a pack that is already configured", async () => {
    await cp(join(fixturesPath, "typescript-project"), projectDir, { recursive: true });
    await writeConfig({ packs: ["technical", "typescript"], targets: ["codex"] });

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.recommendations.missingPacks).toEqual([]);
    expect(
      report.diagnostics.some((diagnostic) => diagnostic.code === "recommended_pack_available"),
    ).toBe(false);
  });

  it("warns when the session-doctor-bootstrap hook has no local agentyx binary to run", async () => {
    await writeConfig({ packs: ["efficiency"], targets: ["codex"] });

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.diagnostics).toContainEqual(
      expect.objectContaining({ level: "warning", code: "hook_runtime_unavailable" }),
    );
  });

  it("still warns when only an unrelated package provides an agentyx binary", async () => {
    await writeConfig({ packs: ["efficiency"], targets: ["codex"] });
    await mkdir(join(projectDir, "node_modules", ".bin"), { recursive: true });
    await writeFile(join(projectDir, "node_modules", ".bin", "agentyx"), "", "utf8");

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.diagnostics).toContainEqual(
      expect.objectContaining({ code: "hook_runtime_unavailable" }),
    );
  });

  it("does not warn about the hook runtime when a local @agentyx/cli exists", async () => {
    await writeConfig({ packs: ["efficiency"], targets: ["codex"] });
    await mkdir(join(projectDir, "node_modules", "@agentyx", "cli"), { recursive: true });
    await writeFile(join(projectDir, "node_modules", "@agentyx", "cli", "package.json"), "{}");
    await mkdir(join(projectDir, "node_modules", ".bin"), { recursive: true });
    await writeFile(
      join(projectDir, "node_modules", ".bin", "agentyx"),
      "#!/usr/bin/env node\n",
      "utf8",
    );

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(
      report.diagnostics.some((diagnostic) => diagnostic.code === "hook_runtime_unavailable"),
    ).toBe(false);
  });

  it("reports optional efficiency capabilities", async () => {
    await writeConfig({
      packs: ["efficiency"],
      enable: ["codebase-memory"],
      targets: ["codex"],
    });

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.resolution.mcp).toEqual([
      { name: "codebase-memory", activation: "optional", active: true },
    ]);
    expect(report.resolution.tools[0]).toMatchObject({
      name: "rtk",
      activation: "optional",
      active: false,
    });
    expect(report.resolution.hooks.map((hook) => hook.name)).toEqual([
      "session-doctor-bootstrap",
      "observe-session-start",
      "observe-session-end",
      "observe-tool-use",
    ]);
    expect(report.efficiency.codebaseMemory).toBe("enabled");
  });

  it("renders stable JSON output", async () => {
    await writeConfig({ packs: ["technical"], targets: ["claude"] });

    const report = await runDoctorCommand({ json: true, cwd: projectDir });
    const output = renderDoctorReport(report, true);

    const parsed = JSON.parse(output);

    expect(parsed).toMatchObject({
      status: "warnings",
      configuration: {
        packs: ["technical"],
        enable: [],
        targets: ["claude"],
      },
    });
    expect(parsed.targets).toContainEqual({
      id: "claude",
      known: true,
      name: "Claude Code",
      skillsPath: ".claude/skills",
      skillsPathExists: false,
      mcpPath: ".mcp.json",
      mcpPathExists: false,
    });
  });

  it("does not write during installability checks", async () => {
    await writeConfig({ packs: ["technical"], targets: ["codex", "kimi"] });

    await runDoctorCommand({ json: false, cwd: projectDir });

    expect(await readdir(projectDir)).toEqual([".agentyx.json"]);
  });
});

describe("agentyx doctor install manifest", () => {
  it("reports no managed files before the first install", async () => {
    await writeConfig({ packs: ["technical"], targets: ["codex"] });

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.installation.manifest).toEqual({
      present: false,
      entries: 0,
      stale: [],
      drifted: [],
      conflicts: [],
    });
  });

  it("counts what an installation recorded, and stays healthy", async () => {
    await cp(join(fixturesPath, "typescript-project"), projectDir, { recursive: true });
    await writeConfig({ packs: ["technical", "typescript"], targets: ["codex"] });
    await runInstallCommand({ ...installInput, cwd: projectDir });

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.installation.manifest.present).toBe(true);
    expect(report.installation.manifest.entries).toBe(7);
    expect(report.status).toBe("healthy");
  });

  it("warns about installed skills the configuration no longer resolves", async () => {
    await writeConfig({ packs: ["technical", "typescript"], targets: ["codex"] });
    await runInstallCommand({ ...installInput, cwd: projectDir });
    await writeConfig({ packs: ["technical"], targets: ["codex"] });

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.installation.manifest.stale).toContain(
      ".agents/skills/typescript-strict/SKILL.md",
    );
    expect(report.diagnostics.map((diagnostic) => diagnostic.code)).toContain(
      "stale_managed_files",
    );
    expect(report.status).toBe("warnings");
  });

  it("warns about a managed skill edited since installation", async () => {
    await writeConfig({ packs: ["technical"], targets: ["codex"] });
    await runInstallCommand({ ...installInput, cwd: projectDir });
    await writeFile(
      join(projectDir, ".agents", "skills", "code-quality", "SKILL.md"),
      "edited\n",
      "utf8",
    );

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.installation.manifest.drifted).toEqual([".agents/skills/code-quality/SKILL.md"]);
    expect(report.diagnostics.map((diagnostic) => diagnostic.code)).toContain(
      "drifted_managed_file",
    );
  });

  it("errors on a destination Agentyx does not manage", async () => {
    await writeConfig({ packs: ["technical"], targets: ["codex"] });
    await mkdir(join(projectDir, ".agents", "skills", "code-quality"), { recursive: true });
    await writeFile(
      join(projectDir, ".agents", "skills", "code-quality", "SKILL.md"),
      "mine\n",
      "utf8",
    );

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.installation.manifest.conflicts).toEqual([
      ".agents/skills/code-quality/SKILL.md",
    ]);
    expect(report.status).toBe("errors");
    expect(renderDoctorReport(report, false)).toContain("not managed by Agentyx");
  });

  it("reports a damaged manifest instead of crashing", async () => {
    await writeConfig({ packs: ["technical"], targets: ["codex"] });
    await writeFile(join(projectDir, ".agentyx.lock.json"), "{ not json", "utf8");

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.status).toBe("errors");
    expect(report.diagnostics.map((diagnostic) => diagnostic.code)).toContain(
      "agentyx_manifest_parse_error",
    );
  });
});

describe("renderDoctorHookOutput", () => {
  it("is empty for a healthy project — zero tokens added to session context", async () => {
    await cp(join(fixturesPath, "typescript-project"), projectDir, { recursive: true });
    await writeConfig({ packs: ["technical", "typescript"], targets: ["codex"] });
    await runInstallCommand({ ...installInput, cwd: projectDir });

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.status).toBe("healthy");
    expect(renderDoctorHookOutput(report)).toBe("");
  });

  it("is one line pointing at `agentyx doctor`, never the full report", async () => {
    await writeFile(join(projectDir, "package.json"), "{}\n", "utf8");

    const report = await runDoctorCommand({ json: false, cwd: projectDir });
    const output = renderDoctorHookOutput(report);

    expect(report.status).toBe("warnings");
    expect(output.split("\n")).toHaveLength(1);
    expect(output).toBe("Agentyx: 1 warning — run `agentyx doctor` for details.");
  });
});

describe("renderDoctorQuietReport", () => {
  it("hides info diagnostics and keeps warnings", async () => {
    await writeFile(join(projectDir, "package.json"), "{}\n", "utf8");

    const base = await runDoctorCommand({ json: false, cwd: projectDir });
    const report = {
      ...base,
      diagnostics: [
        ...base.diagnostics,
        { level: "info" as const, code: "observation_not_enabled", message: "noise" },
      ],
    };
    const output = renderDoctorQuietReport(report);
    const warning = report.diagnostics.find((diagnostic) => diagnostic.level === "warning");

    expect(warning).toBeDefined();
    expect(output.startsWith("Agentyx doctor: warnings\n")).toBe(true);
    expect(output).toContain(`WARNING: ${warning?.message}`);
    expect(output).not.toContain("INFO:");
    expect(output).not.toContain("Readiness");
  });

  it("is only the status line for a healthy project with observation not enabled", async () => {
    await cp(join(fixturesPath, "typescript-project"), projectDir, { recursive: true });
    await writeConfig({ packs: ["technical", "typescript"], targets: ["claude"] });
    await runInstallCommand({ ...installInput, cwd: projectDir, targets: ["claude"] });

    const report = await runDoctorCommand({ json: false, cwd: projectDir });

    expect(report.status).toBe("healthy");
    expect(report.diagnostics.map((diagnostic) => diagnostic.code)).toContain(
      "observation_not_enabled",
    );
    expect(renderDoctorReport(report, false)).toContain("INFO: Runtime activity observation");
    expect(renderDoctorQuietReport(report)).toBe("Agentyx doctor: healthy");
  });
});

describe("doctor command wiring", () => {
  it("is part of the top-level program", () => {
    expect(createAgentyxProgram().commands.map((command) => command.name())).toContain("doctor");
  });

  it("has stable output and CI options", () => {
    expect(createDoctorCommand().options.map((option) => option.long)).toEqual([
      "--json",
      "--check",
      "--locked",
      "--hook",
      "--quiet",
    ]);
  });

  it("keeps warnings non-fatal unless check mode is enabled", () => {
    const report = {
      status: "warnings",
    } as Parameters<typeof doctorExitCode>[0];

    expect(doctorExitCode(report, false)).toBeUndefined();
    expect(doctorExitCode(report, true)).toBe(1);
  });

  it("always fails on errors", () => {
    const report = {
      status: "errors",
    } as Parameters<typeof doctorExitCode>[0];

    expect(doctorExitCode(report, false)).toBe(1);
  });
});
