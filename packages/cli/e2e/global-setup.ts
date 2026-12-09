import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { FIXTURE_ENV, LONG_SKILL, reportFile } from "./fixture.js";

const cli = fileURLToPath(new URL("../dist/index.mjs", import.meta.url));

/**
 * Builds one fixture project with the built CLI and writes its report.
 *
 * The project has four providers, a long local Skill name, installed files and a Doctor
 * diagnostic (there is deliberately no package.json), so every dense table has real rows.
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  if (!existsSync(cli)) {
    throw new Error("packages/cli/dist/index.mjs is missing. Run `pnpm build` first.");
  }

  const fixtureDir = await mkdtemp(join(tmpdir(), "agentyx-report-e2e-"));

  process.env[FIXTURE_ENV] = fixtureDir;
  await mkdir(join(fixtureDir, "local-skills", LONG_SKILL), { recursive: true });
  await mkdir(join(fixtureDir, ".git"));
  await writeFile(
    join(fixtureDir, "local-skills", LONG_SKILL, "SKILL.md"),
    `---\nname: ${LONG_SKILL}\ndescription: Local fixture with a deliberately long name.\n---\n\nFixture.\n`,
  );
  await writeFile(
    join(fixtureDir, ".agentyx.json"),
    JSON.stringify({
      packs: ["technical", "efficiency", "typescript", "local-pack"],
      targets: ["codex", "claude", "kimi", "qwen"],
      skillDirectories: ["local-skills"],
      localPacks: [{ name: "local-pack", skills: [LONG_SKILL] }],
      project: { id: "report-web", name: "Report Web", owns: ["frontend"] },
      relations: [{ id: "report-api", name: "Report API", type: "consumes", role: "backend-api" }],
    }),
  );

  const run = (...args: string[]) =>
    execFileSync(process.execPath, [cli, ...args], { cwd: fixtureDir, stdio: "pipe" });

  run("sync");
  run("report");

  if (!existsSync(reportFile())) {
    throw new Error("The fixture report was not written.");
  }

  return async () => {
    await rm(fixtureDir, { recursive: true, force: true });
  };
}
