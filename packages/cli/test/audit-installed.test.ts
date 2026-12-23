import { appendFile, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runAuditCommand } from "../src/commands/audit.js";
import { runDoctorCommand } from "../src/commands/doctor.js";
import { buildReportModel } from "../src/report/model.js";
import { renderReportHtml } from "../src/report/render.js";
import { runCli } from "./cli-runner.js";
import { cleanupProjects, reportProject, sync, tree } from "./report-helpers.js";

const MARKER = "HAND-EDIT-MARKER";
const EDIT = `\n${MARKER}${"x".repeat(10 * 1024 - MARKER.length - 1)}`;
const CLAUDE_COPY = ".claude/skills/ux-writing/SKILL.md";

afterEach(cleanupProjects);

const audit = async (cwd: string) => JSON.parse(await runAuditCommand({ cwd, json: true }));
type Entry = { id: string; path: string; skill: string; status: string };
const byId = (items: Entry[], id: string) => items.find((item) => item.id === id) as never;
const byPath = (items: Entry[], path: string) => items.find((item) => item.path === path) as never;

async function installed(config: Record<string, unknown> = {}): Promise<string> {
  const cwd = await reportProject({ packs: ["ui-ux"], targets: ["codex", "claude"], ...config });
  await sync(cwd);
  return cwd;
}

describe("installed context accounting", () => {
  it("sees 10 KB added to one installed Skill without changing what is expected", async () => {
    const cwd = await installed();
    const before = await audit(cwd);

    await appendFile(join(cwd, CLAUDE_COPY), EDIT);
    const after = await audit(cwd);

    // The documented fields describe the resolved configuration and keep doing so.
    expect(after.skills).toEqual(before.skills);
    expect(before.installed.files.every((file: Entry) => file.status === "matching")).toBe(true);
    expect(byPath(after.installed.files, CLAUDE_COPY)).toMatchObject({
      status: "modified",
      ownership: "managed",
      targets: ["claude"],
    });
    expect(after.installed.physical.bytes - before.installed.physical.bytes).toBe(EDIT.length);
    // Only the provider that reads the edited copy grows.
    expect(byId(after.installed.providers, "claude")).toMatchObject({
      // The file's final newline is now inside the body.
      difference: { metadataBytes: 0, bodyBytes: EDIT.length + 1 },
      runtimeContext: "unknown",
    });
    expect(byId(after.installed.providers, "codex")).toMatchObject({
      difference: { metadataBytes: 0, bodyBytes: 0 },
    });
    expect(after.installed.divergentSkills).toEqual(["ux-writing"]);
    // Doctor and audit agree on what drifted.
    const doctor = await runDoctorCommand({ cwd, json: false });
    expect(doctor.installation.manifest.drifted).toEqual([CLAUDE_COPY]);
  });

  it("shows the difference in text and HTML, never the edited content", async () => {
    const cwd = await installed();
    await appendFile(join(cwd, CLAUDE_COPY), EDIT);

    const text = await runAuditCommand({ cwd, json: false });
    const html = renderReportHtml(await buildReportModel(cwd));
    const json = await runAuditCommand({ cwd, json: true });

    expect(text).toContain(`modified: ${CLAUDE_COPY} (+${EDIT.length} bytes)`);
    expect(html).toContain("Expected and installed Skills");
    expect(html).toContain(`+${EDIT.length} bytes`);
    for (const output of [text, html, json]) expect(output).not.toContain(MARKER);
  });

  it("counts a directory two providers share once", async () => {
    const shared = await audit(await installed({ targets: ["codex", "kimi"] }));
    const single = await audit(await installed({ targets: ["codex"] }));
    const separate = await audit(await installed());

    expect(shared.installed.physical).toEqual(single.installed.physical);
    expect(shared.installed.files[0].targets).toEqual(["codex", "kimi"]);
    // Two directories hold twice the bytes of the same distinct content.
    expect(separate.installed.physical.bytes).toBe(2 * single.installed.physical.bytes);
    expect(separate.installed.distinct).toEqual(single.installed.distinct);
  });

  it("tells missing, outdated, stale, unmanaged and unreadable files apart", async () => {
    const cwd = await installed({ packs: ["ui-ux", "git"], targets: ["claude"] });
    const skills = join(cwd, ".claude", "skills");
    const lockPath = join(cwd, ".agentyx.lock.json");
    const outdated = join(skills, "ux-usability", "SKILL.md");
    const original = await readFile(outdated, "utf8");
    const changed = original.replace("---\n\n", "---\n\nOlder release.\n");
    const { hashContent } = await import("@agentyx/core");

    await rm(join(skills, "ux-writing"), { recursive: true });
    await writeFile(outdated, changed);
    await writeFile(
      lockPath,
      (await readFile(lockPath, "utf8")).replaceAll(hashContent(original), hashContent(changed)),
    );
    await rm(join(skills, "interaction-design", "SKILL.md"));
    await symlink(outdated, join(skills, "interaction-design", "SKILL.md"));
    await mkdir(join(skills, "mine"));
    await writeFile(
      join(skills, "mine", "SKILL.md"),
      "---\nname: mine\ndescription: >\n  Folded.\n---\n\nBody.\n",
    );
    await writeFile(
      join(cwd, ".agentyx.json"),
      JSON.stringify({ packs: ["ui-ux"], targets: ["claude"] }),
    );

    const { installed: result } = await audit(cwd);
    const status = (name: string) =>
      byPath(result.files, `.claude/skills/${name}/SKILL.md`) as Entry & { installed: unknown };

    expect(status("ux-writing")).toMatchObject({ status: "missing", installed: null });
    expect(status("ux-usability").status).toBe("outdated");
    expect(status("commit-hygiene")).toMatchObject({ status: "stale", expected: null });
    expect(status("mine")).toMatchObject({
      status: "extra",
      ownership: "unmanaged",
      installed: { metadataBytes: null, bodyBytes: 5 },
    });
    expect(status("interaction-design")).toMatchObject({
      status: "unreadable",
      reason: "symbolic-link",
      installed: null,
    });
    // Two sizes are unknown, so the totals say so and no difference is computed.
    expect(result.providers[0].metadata.complete).toBe(false);
    expect(result.providers[0].bodies.complete).toBe(false);
    expect(result.providers[0].difference).toBeNull();
    expect(result.physical.complete).toBe(false);
  });

  it("does not guess ownership when the lock is unreadable", async () => {
    const cwd = await installed({ targets: ["claude"] });
    await appendFile(join(cwd, CLAUDE_COPY), EDIT);
    await writeFile(join(cwd, ".agentyx.lock.json"), "{");

    const report = await audit(cwd);

    expect(report.project.installation).toBe("unreadable-lock");
    expect(byPath(report.installed.files, CLAUDE_COPY)).toMatchObject({
      ownership: "unknown",
      status: "differs",
    });
  });
});

describe("agentyx audit --check", () => {
  const budget = (value: Record<string, unknown>) => ({ contextBudget: value });

  it("exits 1 only with --check and onExceeded fail, and keeps stdout machine-readable", async () => {
    const failing = await installed(budget({ skillBodyBytes: 10, onExceeded: "fail" }));
    const warning = await installed(budget({ skillBodyBytes: 10 }));
    const none = await installed();

    const run = async (cwd: string, ...args: string[]) => {
      const result = await runCli(["audit", "--json", ...args], cwd);
      return { exit: result.exitCode, report: JSON.parse(result.stdout), stderr: result.stderr };
    };

    expect((await run(failing)).exit).toBe(0);
    const failed = await run(failing, "--check");
    expect(failed).toMatchObject({ exit: 1, stderr: "" });
    expect(failed.report.budget.status).toBe("exceeded");
    expect((await run(warning, "--check")).exit).toBe(0);
    expect(await run(none, "--check")).toMatchObject({ exit: 0, report: { budget: null } });
  });

  it("passes at the exact limit and fails one byte below it", async () => {
    const { skills } = await audit(await reportProject({ packs: ["ui-ux"], targets: ["codex"] }));
    const largest = Math.max(
      ...skills.items.map((item: { body: { bytes: number } }) => item.body.bytes),
    );
    const checkWith = async (limits: Record<string, number>) => {
      const cwd = await reportProject({
        packs: ["ui-ux"],
        targets: ["codex"],
        ...budget({ ...limits, onExceeded: "fail" }),
      });
      return (await runCli(["audit", "--check"], cwd)).exitCode;
    };

    expect(
      await checkWith({
        catalogBytes: skills.metadata.bytes,
        skillBodyBytes: largest,
        totalSkillBodyBytes: skills.bodies.bytes,
      }),
    ).toBe(0);
    expect(await checkWith({ catalogBytes: skills.metadata.bytes - 1 })).toBe(1);
    expect(await checkWith({ skillBodyBytes: largest - 1 })).toBe(1);
    expect(await checkWith({ totalSkillBodyBytes: skills.bodies.bytes - 1 })).toBe(1);
  });

  it("names the provider and file that broke the budget, and what to do", async () => {
    const cwd = await installed(budget({ skillBodyBytes: 5000 }));
    await appendFile(join(cwd, CLAUDE_COPY), EDIT);

    const { checks } = (await audit(cwd)).budget;
    const exceeded = checks.filter((check: { status: string }) => check.status === "exceeded");

    expect(exceeded).toHaveLength(1);
    expect(exceeded[0]).toMatchObject({
      id: "skillBodyBytes:installed:claude",
      provider: "claude",
    });
    expect(exceeded[0].affected).toEqual([{ name: CLAUDE_COPY, bytes: expect.any(Number) }]);
    expect(exceeded[0].action).toContain("agentyx sync");
  });

  it("reports resident instructions per provider and never passes an unknown as zero", async () => {
    const cwd = await reportProject({
      targets: ["codex", "kimi"],
      ...budget({ residentInstructionBytes: 100, onExceeded: "fail" }),
    });
    await writeFile(join(cwd, "AGENTS.md"), "x".repeat(101));

    const { checks } = (await audit(cwd)).budget;

    expect(byId(checks, "residentInstructionBytes:project:codex")).toMatchObject({
      status: "exceeded",
      overBytes: 1,
    });
    expect(byId(checks, "residentInstructionBytes:project:kimi")).toMatchObject({
      status: "unknown",
      actualBytes: null,
      undetermined: ["AGENTS.md"],
    });
  });

  it("does not make a reviewed lock stale when only the budget changes", async () => {
    const cwd = await installed();
    await writeFile(
      join(cwd, ".agentyx.json"),
      JSON.stringify({
        packs: ["ui-ux"],
        targets: ["codex", "claude"],
        ...budget({ catalogBytes: 1 }),
      }),
    );

    expect((await runCli(["install", "--frozen"], cwd)).exitCode).toBe(0);
    expect((await runCli(["doctor", "--locked"], cwd)).exitCode).toBe(0);
  });
});

describe("agentyx optimize", () => {
  it("is read-only and gives evidence, an action and a static estimate", async () => {
    const cwd = await installed({ contextBudget: { catalogBytes: 100 } });
    await appendFile(join(cwd, CLAUDE_COPY), EDIT);
    const before = await tree(cwd);

    const json = JSON.parse((await runCli(["optimize", "--json"], cwd)).stdout);
    const text = (await runCli(["optimize"], cwd)).stdout;

    expect(await tree(cwd)).toEqual(before);
    expect(new Set(json.recommendations.map((item: Entry) => item.id)).size).toBe(
      json.recommendations.length,
    );
    expect(
      byId(json.recommendations, "context_budget_exceeded:catalogBytes:expected"),
    ).toBeDefined();
    expect(
      byId(json.recommendations, `installed_skill_larger_than_expected:${CLAUDE_COPY}`),
    ).toMatchObject({ estimatedReduction: { bytes: EDIT.length, surface: "static" } });
    for (const item of json.recommendations) {
      expect(item).toMatchObject({
        reason: expect.stringMatching(/\S/),
        action: expect.stringMatching(/\S/),
        evidence: { class: expect.any(String) },
        confidence: expect.stringMatching(/^(high|medium|low)$/),
      });
    }
    // Claude can show Skill use, but no session was recorded: no Skill is called unused.
    expect(json.notEvaluated.map((item: { analysis: string }) => item.analysis)).toContain(
      "skill-usage",
    );
    expect(JSON.stringify(json)).not.toMatch(/dormant_/);
    for (const output of [text, JSON.stringify(json)]) expect(output).not.toContain(MARKER);
  });
});
