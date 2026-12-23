import { access, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runCli } from "./cli-runner.js";
import { addLocalSkill, cleanupProjects, reportProject } from "./report-helpers.js";

afterEach(cleanupProjects);

const REFERENCE = "local-skills/guide/references/details.md";
const INSTALLED = [".agents/skills", ".claude/skills"].map(
  (root) => `${root}/guide/references/details.md`,
);

async function project(): Promise<string> {
  const cwd = await reportProject({
    packs: ["mine"],
    targets: ["codex", "claude"],
    skillDirectories: ["local-skills"],
    localPacks: [{ name: "mine", description: "Mine.", category: "workflow", skills: ["guide"] }],
  });
  await addLocalSkill(cwd, "guide");
  await mkdir(join(cwd, "local-skills/guide/references/nested"), { recursive: true });
  await writeFile(join(cwd, REFERENCE), "# Details\n\n\nVerbatim.  \n");
  await writeFile(join(cwd, "local-skills/guide/references/run.sh"), "exit 1\n");
  await writeFile(join(cwd, "outside.md"), "outside");
  await symlink(join(cwd, "outside.md"), join(cwd, "local-skills/guide/references/link.md"));
  return cwd;
}

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

describe("Skill references", () => {
  it("installs only Markdown references, verbatim, and records each one", async () => {
    const cwd = await project();
    const result = await runCli(["sync"], cwd);
    expect(result.exitCode, result.stderr).toBe(0);

    for (const path of INSTALLED) {
      expect(await readFile(join(cwd, path), "utf8")).toBe("# Details\n\n\nVerbatim.  \n");
      expect(await exists(join(cwd, path, "../run.sh"))).toBe(false);
      expect(await exists(join(cwd, path, "../link.md"))).toBe(false);
    }

    const lock = JSON.parse(await readFile(join(cwd, ".agentyx.lock.json"), "utf8"));
    expect(lock.version).toBe(2);
    expect(lock.entries.map((entry: { path: string }) => entry.path)).toEqual(
      expect.arrayContaining(INSTALLED),
    );
    expect(JSON.parse((await runCli(["sync", "--json"], cwd)).stdout).summary).toMatchObject({
      create: 0,
      update: 0,
    });
  });

  it("restores a missing reference in frozen mode and refuses a changed source", async () => {
    const cwd = await project();
    await runCli(["sync"], cwd);
    const [first = ""] = INSTALLED;
    await rm(join(cwd, first));

    expect((await runCli(["install", "--frozen"], cwd)).exitCode).toBe(0);
    expect(await exists(join(cwd, first))).toBe(true);

    await writeFile(join(cwd, REFERENCE), "changed\n");
    expect((await runCli(["install", "--frozen"], cwd)).exitCode).toBe(2);
  });

  it("protects an edited reference and removes the rest on uninstall", async () => {
    const cwd = await project();
    await runCli(["sync"], cwd);
    const [edited = "", clean = ""] = INSTALLED;
    await writeFile(join(cwd, edited), "mine now\n");

    const audit = JSON.parse((await runCli(["audit", "--json"], cwd)).stdout);
    expect(
      audit.installed.files.find((file: { path: string }) => file.path === edited),
    ).toMatchObject({ role: "reference", status: "modified" });
    expect((await runCli(["sync"], cwd)).exitCode).toBe(2);

    await runCli(["uninstall", "--target", "claude"], cwd);
    expect(await exists(join(cwd, clean))).toBe(false);
    expect(await exists(join(cwd, ".claude/skills"))).toBe(false);
    expect(await readFile(join(cwd, edited), "utf8")).toBe("mine now\n");
  });
});
