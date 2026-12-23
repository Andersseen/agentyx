import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { builtInSkillRegistry, formatSkillMarkdown, hashContent } from "@agentyx/core";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createSkillServer, selectServedSkills } from "../src/mcp/serve.js";
import { runCli } from "./cli-runner.js";

let cwd: string;
const open: Client[] = [];

beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), "agentyx-mcp-"));
});

afterEach(async () => {
  await Promise.all(open.splice(0).map((client) => client.close()));
  await rm(cwd, { recursive: true, force: true });
});

type Era = "legacy" | "auto";

/** A real client against the real server, through the same stdio entry the command uses. */
async function connect(packs: string[], options: { tools?: boolean; era?: Era } = {}) {
  const factory = await createSkillServer(await selectServedSkills({ packs, cwd }), {
    tools: options.tools ?? false,
  });
  const [near, far] = InMemoryTransport.createLinkedPair();
  const client = new Client(
    { name: "test", version: "1.0.0" },
    { versionNegotiation: { mode: options.era ?? "auto" } },
  );

  serveStdio(factory, { transport: far });
  await client.connect(near);
  open.push(client);

  return client;
}

async function configure(config: object): Promise<void> {
  await writeFile(join(cwd, ".agentyx.json"), JSON.stringify(config), "utf8");
  expect((await runCli(["sync"], cwd)).exitCode).toBe(0);
}

describe("agentyx mcp serve", () => {
  it.each<Era>(["auto", "legacy"])(
    "serves exactly the requested pack, verified by the SDK's own client (%s)",
    async (era) => {
      const client = await connect(["ui-ux"], { era });
      const skills = new SkillsClient(client);
      const { skills: entries } = await skills.list();

      expect(skills.supported).toBe(true);
      expect(client.getServerCapabilities()?.tools).toBeUndefined();
      expect(entries.map((entry) => entry.frontmatter.name).sort()).toEqual([
        "design-system-practice",
        "interaction-design",
        "ui-visual-design",
        "ux-usability",
        "ux-writing",
        "visual-verification",
      ]);

      for (const entry of entries) {
        const file = await skills.read(entry);

        expect(file.verified).toBe(true);
      }
    },
  );

  it("serves the bytes sync would install, references included", async () => {
    const client = await connect(["accessibility"]);
    const skills = new SkillsClient(client);
    const { skill } = await skills.get("skill://aria-patterns/SKILL.md");
    const definition = builtInSkillRegistry.get("aria-patterns");
    const markdown = formatSkillMarkdown(definition);
    const reference = definition.references?.[0];

    expect((await skills.read(skill)).text).toBe(markdown);
    // The digest is the one the lock records for an installed copy.
    expect(skill.resources).toContainEqual(
      expect.objectContaining({ digest: `sha256:${hashContent(markdown)}` }),
    );
    expect((await skills.read(skill, reference?.path)).text).toBe(reference?.content);
  });

  it("does not answer for Skills outside the requested packs", async () => {
    const skills = new SkillsClient(await connect(["ui-ux"]));

    await expect(skills.get("skill://planning/SKILL.md")).rejects.toThrow();
  });

  it("merges packs without repeating a shared Skill", async () => {
    const { skills } = await selectServedSkills({ packs: ["ui-ux", "creative-web"], cwd });
    const names = skills.map((skill) => skill.name);

    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain("creative-direction");
  });

  it("leaves out what the project already installed for every target", async () => {
    await configure({ packs: ["ui-ux"], targets: ["codex", "claude"] });

    const served = await selectServedSkills({ packs: ["ui-ux", "creative-web"], cwd });

    expect(served.installed).toContain("ux-writing");
    expect(served.skills.map((skill) => skill.name)).not.toContain("ux-writing");
    expect(served.skills.map((skill) => skill.name)).toContain("creative-direction");

    const client = await connect(["ui-ux"]);

    expect((await new SkillsClient(client).list()).skills).toEqual([]);
    expect(client.getInstructions()).toContain("already installed");
  });

  it("still serves a Skill that is missing on disk or for one of the targets", async () => {
    await configure({ packs: ["ui-ux"], targets: ["codex", "claude"] });
    await rm(join(cwd, ".claude/skills/ux-writing"), { recursive: true });

    const served = await selectServedSkills({ packs: ["ui-ux"], cwd });

    expect(served.skills.map((skill) => skill.name)).toEqual(["ux-writing"]);
  });

  it("offers two read-only tools instead of the extension with --tools", async () => {
    const client = await connect(["accessibility"], { tools: true, era: "legacy" });
    const { tools } = await client.listTools();
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const result = await client.callTool({ name, arguments: args });
      const [first] = result.content as { type: string; text: string }[];

      return { text: first?.text ?? "", isError: result.isError === true };
    };

    expect(new SkillsClient(client).supported).toBe(false);
    expect(tools.map((tool) => tool.name)).toEqual(["list_skills", "read_skill"]);
    expect(tools.every((tool) => tool.annotations?.readOnlyHint === true)).toBe(true);
    expect(JSON.parse((await call("list_skills")).text)).toContainEqual({
      name: "aria-patterns",
      description: builtInSkillRegistry.get("aria-patterns").description,
      files: ["SKILL.md", "references/widget-contracts.md"],
    });
    expect((await call("read_skill", { name: "aria-patterns" })).text).toBe(
      formatSkillMarkdown(builtInSkillRegistry.get("aria-patterns")),
    );
    expect(await call("read_skill", { name: "planning" })).toMatchObject({ isError: true });
    expect(
      await call("read_skill", { name: "aria-patterns", file: "../../package.json" }),
    ).toMatchObject({ isError: true });
  });

  it("writes nothing", async () => {
    await new SkillsClient(await connect(["ui-ux"])).list();

    expect(await readdir(cwd)).toEqual([]);
  });

  it("refuses to start without a pack, or with an unknown one, and keeps stdout clean", async () => {
    const missing = await runCli(["mcp", "serve"], cwd);
    const unknown = await runCli(["mcp", "serve", "--pack", "nope"], cwd);

    expect(missing).toMatchObject({ exitCode: 2, stdout: "" });
    expect(missing.stderr).toContain("--pack");
    expect(unknown).toMatchObject({ exitCode: 2, stdout: "" });
    expect(unknown.stderr).toContain('Unknown pack "nope"');
  });

  it("can serve every built-in pack", async () => {
    const { builtInPacks } = await import("@agentyx/core");
    const served = await selectServedSkills({ packs: builtInPacks.map((pack) => pack.name), cwd });

    await expect(createSkillServer(served, { tools: false })).resolves.toBeTypeOf("function");
    expect(served.skills).toHaveLength(builtInSkillRegistry.names.length);
  });
});
