import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  runGraphCommand,
  runGraphOwnerCommand,
  runGraphShowCommand,
} from "../src/commands/graph.js";
import { runCli } from "./cli-runner.js";

describe("graph command", () => {
  let directory: string;
  afterEach(async () => {
    if (directory) await rm(directory, { recursive: true, force: true });
  });
  async function project(config: unknown): Promise<string> {
    directory = await mkdtemp(join(tmpdir(), "agentyx-graph-"));
    await writeFile(join(directory, ".agentyx.json"), JSON.stringify(config));
    return directory;
  }

  it("renders text, JSON, and Mermaid from the same graph", async () => {
    const cwd = await project({
      project: { id: "web", name: "Web" },
      relations: [{ id: "api", name: "API", type: "consumes", role: "backend-api" }],
    });
    expect(await runGraphCommand({ cwd, format: "text" })).toContain(
      "consumes [backend-api] → API",
    );
    expect(await runGraphCommand({ cwd, format: "json" })).toContain('"id": "api"');
    expect(await runGraphCommand({ cwd, format: "mermaid" })).toContain("graph LR");
  });

  it("writes SVG only to a new path inside the project", async () => {
    const cwd = await project({ project: { id: "web", name: "Web" }, relations: [] });
    await expect(runGraphCommand({ cwd, format: "svg" })).rejects.toThrow(/requires --output/);
    await expect(runGraphCommand({ cwd, format: "svg", output: "../escape.svg" })).rejects.toThrow(
      /inside the project/,
    );
    await runGraphCommand({ cwd, format: "svg", output: "graph.svg" });
    expect(await readFile(join(cwd, "graph.svg"), "utf8")).toContain("<svg");
    await expect(runGraphCommand({ cwd, format: "svg", output: "graph.svg" })).rejects.toThrow(
      /already exists/,
    );
    await expect(
      runGraphCommand({ cwd, format: "svg", output: join(cwd, "absolute.svg") }),
    ).rejects.toThrow(/project-relative/);
    const outside = await mkdtemp(join(tmpdir(), "agentyx-graph-outside-"));
    await symlink(outside, join(cwd, "linked"));
    await expect(
      runGraphCommand({ cwd, format: "svg", output: "linked/graph.svg" }),
    ).rejects.toThrow(/inside the project/);
    await rm(outside, { recursive: true, force: true });
  });

  it("requires graph metadata", async () => {
    const cwd = await project({ packs: ["technical"] });
    await expect(runGraphCommand({ cwd, format: "text" })).rejects.toThrow(
      /requires a project object/,
    );
  });

  describe("subcommand JSON (AGX-AUD-002)", () => {
    const config = {
      project: { id: "web", name: "Web", owns: ["ui", "data-access"] },
      relations: [
        {
          id: "api",
          name: 'API "v2" <core> & más — 日本語 🚀',
          type: "consumes",
          role: "backend-api",
          owns: ["data-access", "billing"],
          repository: "https://example.com/api?x=1&y=2",
          guidance: ['Quote "it" & <tag>', "back\\slash"],
        },
        { id: "auth", name: "Auth", type: "uses", role: "identity", owns: ["data-access"] },
      ],
    };

    it.each([
      ["graph", "show", "api", "--json"],
      ["graph", "show", "--json", "api"],
      ["graph", "--json", "show", "api"],
    ])("prints the relation as JSON for agentyx %s %s %s %s", async (...args) => {
      const cwd = await project(config);
      const result = await runCli(args, cwd);

      expect(result).toMatchObject({ exitCode: 0, stderr: "" });
      // The configured relation, special characters intact.
      expect(JSON.parse(result.stdout)).toMatchObject(config.relations[0] as object);
    });

    it.each([
      ["graph", "owner", "billing", "--json"],
      ["graph", "owner", "--json", "billing"],
      ["graph", "--json", "owner", "billing"],
    ])("prints owners as JSON for agentyx %s %s %s %s", async (...args) => {
      const cwd = await project(config);
      const result = await runCli(args, cwd);

      expect(result).toMatchObject({ exitCode: 0, stderr: "" });
      expect(JSON.parse(result.stdout)).toMatchObject({
        capability: "billing",
        currentProject: [],
        relatedProjects: [{ id: "api" }],
      });
    });

    it("reports no owner, the current project, and several related projects as JSON", async () => {
      const cwd = await project(config);
      const owner = async (capability: string) =>
        JSON.parse(await runGraphOwnerCommand({ cwd, capability, json: true }));

      expect(await owner("nobody-owns-this")).toEqual({
        schemaVersion: 1,
        capability: "nobody-owns-this",
        currentProject: [],
        relatedProjects: [],
      });
      expect(await owner("ui")).toMatchObject({
        currentProject: [{ id: "web" }],
        relatedProjects: [],
      });

      const several = await owner("data-access");

      expect(several.currentProject.map((item: { id: string }) => item.id)).toEqual(["web"]);
      expect(several.relatedProjects.map((item: { id: string }) => item.id)).toEqual([
        "api",
        "auth",
      ]);
    });

    it("leaves the text renderings unchanged", async () => {
      const cwd = await project(config);

      expect(await runGraphShowCommand({ cwd, id: "auth", json: false })).toBe(
        [
          "Auth",
          "",
          "Relationship",
          "  uses",
          "",
          "Role",
          "  identity",
          "",
          "Owns",
          "  data-access",
        ].join("\n"),
      );
      expect(await runGraphOwnerCommand({ cwd, capability: "ui", json: false })).toBe(
        "ui\n\nWeb\n  current project",
      );
      expect(await runGraphOwnerCommand({ cwd, capability: "none", json: false })).toBe(
        "none\nNo configured project declares ownership.",
      );

      const text = await runCli(["graph", "show", "auth"], cwd);

      expect(text.stdout.startsWith("Auth\n")).toBe(true);
    });

    it("keeps errors off stdout", async () => {
      const cwd = await project(config);
      const unknown = await runCli(["graph", "show", "nope", "--json"], cwd);

      expect(unknown).toMatchObject({ exitCode: 2, stdout: "" });
      expect(unknown.stderr).toContain('Unknown related project \\"nope\\"');

      const bare = await project({ packs: ["technical"] });
      const unconfigured = await runCli(["graph", "owner", "ui", "--json"], bare);

      expect(unconfigured).toMatchObject({ exitCode: 2, stdout: "" });
      expect(unconfigured.stderr).toContain("requires a project object");
    });

    it("keeps the root formats", async () => {
      const cwd = await project(config);
      const viaFormat = await runCli(["graph", "--format", "json"], cwd);
      const viaFlag = await runCli(["graph", "--json"], cwd);

      expect(JSON.parse(viaFormat.stdout)).toMatchObject({ project: { id: "web" } });
      expect(viaFlag.stdout).toBe(viaFormat.stdout);
      expect((await runCli(["graph", "--format", "mermaid"], cwd)).stdout).toContain("graph LR");
      expect((await runCli(["graph"], cwd)).stdout).toContain("Web");
    });
  });
});
