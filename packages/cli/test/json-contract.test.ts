import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { builtInHookNames, builtInHookRegistry } from "@agentyx/core";
import type { Command } from "commander";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAgentyxProgram } from "../src/index.js";
import { runCli } from "./cli-runner.js";

/**
 * The machine-output contract (AGX-AUD-002, `docs/stability.md`): a successful command that
 * advertises `--json` prints exactly one versioned JSON document on stdout and nothing else; a
 * failing one prints exactly one error document on stderr.
 *
 * Each case runs through the real Commander program, because the defect that prompted this was a
 * flag Commander stored where the action did not look — invisible to a test that calls the
 * command's `run*` function with `json: true`.
 */

const CONFIG = {
  project: { id: "web", name: "Web", owns: ["ui"] },
  relations: [
    { id: "api", name: "API", type: "consumes", role: "backend-api", owns: ["data-access"] },
  ],
  packs: ["technical"],
  targets: ["codex", "kimi"],
  trustedSources: [{ name: "superpowers", path: ".agentyx/sources/superpowers", ref: "v5.1.0" }],
};

interface Case {
  /** The command path the invocation exercises, as Commander names it. */
  readonly command: string;
  readonly args: readonly string[];
  /** Runs before the invocation, with the project already configured and installed. */
  readonly empty?: boolean;
  /** Top-level keys the JSON document must have. */
  readonly keys: readonly string[];
}

const cases: readonly Case[] = [
  {
    command: "init",
    args: ["init", "--yes", "--pack", "technical", "--target", "codex", "--json"],
    empty: true,
    keys: ["path", "packs", "targets"],
  },
  { command: "recommend", args: ["recommend", "--json"], keys: ["packs"] },
  {
    command: "resolve",
    args: ["resolve", "--json"],
    keys: ["requestedPacks", "resolvedPacks", "skills"],
  },
  {
    command: "resolve",
    args: ["resolve", "--explain", "--json"],
    keys: ["resolution", "explanation"],
  },
  {
    command: "configure",
    args: ["configure", "--add-pack", "typescript", "--dry-run", "--json"],
    keys: ["dryRun"],
  },
  { command: "sync", args: ["sync", "--dry-run", "--json"], keys: ["plans", "summary"] },
  { command: "sync", args: ["sync", "--json"], keys: ["plans", "summary"] },
  { command: "install", args: ["install", "--dry-run", "--json"], keys: ["plans", "summary"] },
  { command: "install", args: ["install", "--json"], keys: ["plans", "summary"] },
  {
    command: "uninstall",
    args: ["uninstall", "--dry-run", "--json"],
    keys: ["dryRun", "plans", "summary"],
  },
  {
    command: "uninstall",
    args: ["uninstall", "--target", "kimi", "--json"],
    keys: ["dryRun", "plans", "summary"],
  },
  { command: "doctor", args: ["doctor", "--json"], keys: ["diagnostics", "targets"] },
  { command: "audit", args: ["audit", "--json"], keys: ["schemaVersion", "providers"] },
  { command: "audit", args: ["audit", "--check", "--json"], keys: ["installed", "budget"] },
  {
    command: "optimize",
    args: ["optimize", "--json"],
    keys: ["schemaVersion", "recommendations", "notEvaluated"],
  },
  { command: "graph", args: ["graph", "--json"], keys: ["project", "relations"] },
  { command: "graph", args: ["graph", "--format", "json"], keys: ["project", "relations"] },
  { command: "graph show", args: ["graph", "show", "api", "--json"], keys: ["id", "name", "type"] },
  {
    command: "graph owner",
    args: ["graph", "owner", "data-access", "--json"],
    keys: ["capability", "currentProject", "relatedProjects"],
  },
  { command: "skill list", args: ["skill", "list", "--json"], keys: ["skills"] },
  { command: "pack list", args: ["pack", "list", "--json"], keys: ["packs"] },
  { command: "mcp list", args: ["mcp", "list", "--json"], keys: ["mcpServers"] },
  { command: "target list", args: ["target", "list", "--json"], keys: ["targets"] },
  { command: "source list", args: ["source", "list", "--json"], keys: ["sources"] },
  { command: "skill show", args: ["skill", "show", "planning", "--json"], keys: ["name"] },
  { command: "pack show", args: ["pack", "show", "technical", "--json"], keys: ["name"] },
  { command: "mcp show", args: ["mcp", "show", "context7", "--json"], keys: ["name"] },
  { command: "target show", args: ["target", "show", "codex", "--json"], keys: ["id"] },
  { command: "source show", args: ["source", "show", "superpowers", "--json"], keys: ["name"] },
  {
    command: "source inspect",
    args: ["source", "inspect", "superpowers", "--json"],
    keys: ["definition", "skills"],
  },
];

/** Every command path in the program that declares `--json`. */
function advertisingJson(command: Command, path: readonly string[] = []): string[] {
  const own = command.options.some((option) => option.long === "--json") ? [path.join(" ")] : [];

  return [
    ...own,
    ...command.commands.flatMap((child) => advertisingJson(child, [...path, child.name()])),
  ];
}

let projectDir: string;

beforeEach(async () => {
  projectDir = await mkdtemp(join(tmpdir(), "agentyx-json-contract-"));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(projectDir, { recursive: true, force: true });
});

async function configureProject(): Promise<void> {
  const source = join(projectDir, ".agentyx", "sources", "superpowers");

  await writeFile(join(projectDir, ".agentyx.json"), JSON.stringify(CONFIG), "utf8");
  await writeFile(join(projectDir, "package.json"), JSON.stringify({ name: "web" }), "utf8");
  await mkdir(join(source, ".codex-plugin"), { recursive: true });
  await mkdir(join(source, "skills", "using-superpowers"), { recursive: true });
  await writeFile(
    join(source, ".codex-plugin", "plugin.json"),
    JSON.stringify({
      name: "superpowers",
      version: "5.1.0",
      description: "Planning, TDD, debugging and delivery workflows.",
      repository: "https://github.com/obra/superpowers",
      license: "MIT",
      skills: "../skills/",
    }),
    "utf8",
  );
  await writeFile(
    join(source, "skills", "using-superpowers", "SKILL.md"),
    "---\nname: using-superpowers\ndescription: Use when starting a conversation.\n---\n\nFind and use relevant skills.\n",
    "utf8",
  );

  const installed = await runCli(["sync", "--json"], projectDir);

  expect(installed.exitCode, installed.stderr).toBe(0);
}

describe("machine-readable output contract", () => {
  it("has a case for every command that advertises --json", () => {
    expect([...new Set(cases.map((item) => item.command))].sort()).toEqual(
      advertisingJson(createAgentyxProgram()).sort(),
    );
  });

  it.each(cases)("agentyx $args prints one JSON value and nothing else", async (item) => {
    if (item.empty !== true) {
      await configureProject();
    }

    const result = await runCli(item.args, projectDir);

    expect(result.exitCode, result.stderr).toBe(0);
    expect(result.stderr).toBe("");

    const document: unknown = JSON.parse(result.stdout);

    expect(document).toBeTypeOf("object");
    expect(document).not.toBeNull();
    expect(document).toHaveProperty("schemaVersion", 1);
    expect(Object.keys(document as object)).toEqual(expect.arrayContaining([...item.keys]));
    // One value: re-serializing what was parsed accounts for every non-whitespace byte printed.
    expect(result.stdout.trim()).toBe(JSON.stringify(document, null, 2));
  });

  it.each([
    [["graph", "show", "missing", "--json"], "project_graph_output_error"],
    [["skill", "show", "no-such-skill", "--json"], "unknown_skill"],
    [["resolve", "no-such-pack", "--json"], "unknown_pack"],
    [["uninstall", "--target", "claude", "--json"], "target_not_installed"],
    [["resolve", "--json", "--no-such-flag"], "usage_error"],
    [["skill", "show", "--json"], "usage_error"],
  ])("reports a failing agentyx %j as one error document on stderr", async (args, code) => {
    await configureProject();

    const result = await runCli(args, projectDir);

    expect(result.exitCode).toBe(2);
    expect(result.stdout).toBe("");
    expect(JSON.parse(result.stderr)).toEqual({
      schemaVersion: 1,
      error: { code, message: expect.stringMatching(/./) },
    });
  });

  it("reports invalid configuration with its code", async () => {
    await writeFile(join(projectDir, ".agentyx.json"), "{ not json", "utf8");

    for (const command of ["resolve", "sync", "audit"]) {
      const result = await runCli([command, "--json"], projectDir);

      expect(result.exitCode, command).toBe(2);
      expect(JSON.parse(result.stderr).error.code, command).toBe("agentyx_config_parse_error");
    }
  });
});

describe("exit codes", () => {
  it("separates a failed check from a command that could not run", async () => {
    const budget = { skillBodyBytes: 1, onExceeded: "fail" };
    const config = { packs: ["technical"], targets: ["claude"], contextBudget: budget };

    await writeFile(join(projectDir, ".agentyx.json"), JSON.stringify(config), "utf8");
    expect((await runCli(["audit", "--check"], projectDir)).exitCode).toBe(1);
    expect((await runCli(["doctor", "--check"], projectDir)).exitCode).toBe(1);

    await writeFile(join(projectDir, ".agentyx.json"), "{ not json", "utf8");
    expect((await runCli(["audit", "--check"], projectDir)).exitCode).toBe(2);
    expect((await runCli(["audit", "--no-such-flag"], projectDir)).exitCode).toBe(2);
    // Doctor's job is to report a broken configuration, so finding one is its answer.
    expect((await runCli(["doctor"], projectDir)).exitCode).toBe(1);
  });

  it("prints a readable message once, without --json", async () => {
    const usage = await runCli(["resolve", "--no-such-flag"], projectDir);
    const domain = await runCli(["resolve"], projectDir);

    expect(usage.stderr.match(/unknown option/g)).toHaveLength(1);
    expect(domain.stderr).toMatch(/^Agentyx configuration file not found/);
  });

  it("treats --help and --version as success", async () => {
    expect(await runCli(["--help"], projectDir)).toMatchObject({ exitCode: 0, stderr: "" });
    expect(await runCli(["--version"], projectDir)).toMatchObject({ exitCode: 0, stderr: "" });
  });
});

/**
 * These exact command lines are written into users' provider files and stay there until the next
 * `sync`, so a CLI upgrade must keep accepting them. Add a line when a release changes what it
 * writes; never remove one.
 */
describe("generated hook command lines", () => {
  const released = [
    ["doctor", "--hook"],
    ["hook", "observe", "--provider", "claude"],
    ["hook", "observe", "--provider", "codex"],
    ["hook", "observe", "--provider", "qwen"],
  ];

  it("covers what the built-in hooks generate today", () => {
    const generated = builtInHookNames.flatMap((name) => {
      const args = builtInHookRegistry.get(name).args;
      const own = args.slice(args.indexOf("agentyx") + 1);

      return own.includes("{provider}")
        ? ["claude", "codex", "qwen"].map((id) => own.map((arg) => arg.replace("{provider}", id)))
        : [own];
    });

    for (const args of generated) {
      expect(released).toContainEqual(args);
    }
  });

  it("never fails the session, even in a broken project or from another version", async () => {
    await writeFile(join(projectDir, ".agentyx.json"), "{ not json", "utf8");
    // No provider payload is piped in, and the test runner's own stdin never ends.
    vi.spyOn(process, "stdin", "get").mockReturnValue({ isTTY: true } as typeof process.stdin);

    for (const args of released) {
      expect((await runCli(args, projectDir)).exitCode, args.join(" ")).toBe(0);
    }

    for (const args of [
      ["hook", "observe"],
      ["hook", "observe", "--provider", "claude", "--from-the-future", "x"],
      ["hook", "no-such-command"],
    ]) {
      expect(await runCli(args, projectDir), args.join(" ")).toEqual({
        exitCode: 0,
        stdout: "",
        stderr: "",
      });
    }
  });
});
