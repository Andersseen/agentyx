import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Command } from "commander";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAgentyxProgram } from "../src/index.js";
import { runCli } from "./cli-runner.js";

/**
 * The machine-output contract (AGX-AUD-002): a successful command that advertises `--json` prints
 * exactly one parseable JSON value on stdout and nothing else.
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
    expect(Object.keys(document as object)).toEqual(expect.arrayContaining([...item.keys]));
    // One value: re-serializing what was parsed accounts for every non-whitespace byte printed.
    expect(result.stdout.trim()).toBe(JSON.stringify(document, null, 2));
  });

  it("keeps a failing --json command's message on stderr and stdout empty", async () => {
    await configureProject();

    for (const args of [
      ["graph", "show", "missing", "--json"],
      ["skill", "show", "no-such-skill", "--json"],
      ["uninstall", "--target", "claude", "--json"],
    ]) {
      const result = await runCli(args, projectDir);

      expect(result.exitCode, args.join(" ")).toBe(1);
      expect(result.stdout, args.join(" ")).toBe("");
      expect(result.stderr.trim().length, args.join(" ")).toBeGreaterThan(0);
    }
  });
});
