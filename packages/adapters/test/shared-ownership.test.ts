import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  builtInSkillRegistry,
  formatInstallManifest,
  formatSkillMarkdown,
  hashContent,
  type InstallManifest,
  loadInstallManifest,
} from "@agentyx/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyInstallPlans } from "../src/executor.js";
import { validateFrozenPlans } from "../src/frozen.js";
import type { InstallPlan } from "../src/plan.js";
import { planInstall, planTargetInstall, planUninstall } from "../src/planner.js";

/**
 * AGX-AUD-001. Codex and Kimi Code share `.agents/skills`, so one file can have several owners.
 *
 * The invariant these tests hold after *every* operation, not just at the end of one example:
 *
 * - each lock entry names exactly the targets that still rely on its file;
 * - a managed file exists if and only if at least one target still owns it, unless conflict
 *   protection deliberately left an edited file in place;
 * - a file Agentyx never recorded is never touched.
 */

const LOCK = ".agentyx.lock.json";
const SKILL_NAMES = ["planning", "code-quality"] as const;
const DIRECTORY: Record<string, string> = {
  codex: ".agents/skills",
  kimi: ".agents/skills",
  claude: ".claude/skills",
  qwen: ".qwen/skills",
};
const USER_SKILL = ".agents/skills/my-own-skill/SKILL.md";
const USER_CONTENT = "---\nname: my-own-skill\ndescription: Written by hand.\n---\n\nMine.\n";

type SkillName = (typeof SKILL_NAMES)[number];

const definitions = (names: readonly SkillName[]) =>
  names.map((name) => builtInSkillRegistry.get(name));
const pathOf = (target: string, skill: string) => `${DIRECTORY[target]}/${skill}/SKILL.md`;
const contentOf = (skill: SkillName) => formatSkillMarkdown(builtInSkillRegistry.get(skill));

let projectDir: string;

beforeEach(async () => {
  projectDir = await mkdtemp(join(tmpdir(), "agentyx-shared-ownership-"));
  await mkdir(dirname(join(projectDir, USER_SKILL)), { recursive: true });
  await writeFile(join(projectDir, USER_SKILL), USER_CONTENT, "utf8");
});

afterEach(async () => {
  await rm(projectDir, { recursive: true, force: true });
});

async function exists(relativePath: string): Promise<boolean> {
  return stat(join(projectDir, relativePath)).then(
    () => true,
    () => false,
  );
}

async function lockBytes(): Promise<string | undefined> {
  return readFile(join(projectDir, LOCK), "utf8").catch(() => undefined);
}

async function owners(): Promise<Record<string, string[]>> {
  const manifest = await loadInstallManifest(projectDir);

  return Object.fromEntries(
    manifest.entries.map((entry) => [entry.path, [...entry.targets].sort()]),
  );
}

/** The expected state, tracked independently of the implementation. */
class Model {
  /** path → targets that should own it. */
  readonly owners = new Map<string, Set<string>>();
  /** Every path Agentyx has ever been expected to manage. */
  readonly known = new Set<string>();

  install(targets: readonly string[], skills: readonly SkillName[], prune: boolean): void {
    for (const target of targets) {
      const wanted = new Set(skills.map((skill) => pathOf(target, skill)));

      for (const path of wanted) {
        this.known.add(path);
        this.owners.set(path, (this.owners.get(path) ?? new Set()).add(target));
      }

      if (prune) {
        this.release(target, (path) => !wanted.has(path));
      }
    }

    this.sweep();
  }

  uninstall(targets: readonly string[]): void {
    for (const target of targets) {
      this.release(target, () => true);
    }

    this.sweep();
  }

  recordedTargets(): string[] {
    return [...new Set([...this.owners.values()].flatMap((targets) => [...targets]))].sort();
  }

  expectedOwners(): Record<string, string[]> {
    return Object.fromEntries(
      [...this.owners].map(([path, targets]) => [path, [...targets].sort()]),
    );
  }

  private release(target: string, when: (path: string) => boolean): void {
    for (const [path, targets] of this.owners) {
      if (when(path)) {
        targets.delete(target);
      }
    }
  }

  private sweep(): void {
    for (const [path, targets] of this.owners) {
      if (targets.size === 0) {
        this.owners.delete(path);
      }
    }
  }
}

async function assertInvariant(model: Model, label: string): Promise<void> {
  expect(await owners(), `${label}: lock owners`).toEqual(model.expectedOwners());

  for (const path of model.known) {
    expect(await exists(path), `${label}: ${path} on disk`).toBe(model.owners.has(path));
  }

  expect(await readFile(join(projectDir, USER_SKILL), "utf8"), `${label}: user skill`).toBe(
    USER_CONTENT,
  );
  expect(await exists(LOCK), `${label}: lock presence`).toBe(model.owners.size > 0);
}

/** Checks the plan against the model before applying it: a dry run must predict the real run. */
async function applyChecked(
  plans: readonly InstallPlan[],
  manifest: InstallManifest,
  before: Model,
  after: Model,
  label: string,
): Promise<void> {
  const lockBefore = await lockBytes();
  const deleted = new Set(
    plans.flatMap((plan) =>
      plan.deletions.filter((op) => op.status === "delete").map((op) => op.relativePath),
    ),
  );
  const expectedDeleted = [...before.owners.keys()].filter((path) => !after.owners.has(path));

  expect([...deleted].sort(), `${label}: planned deletions`).toEqual(expectedDeleted.sort());

  for (const plan of plans) {
    for (const release of plan.releases) {
      // A release keeps the file for owners that really remain, and never names the releaser.
      expect(release.remaining, `${label}: release of ${release.relativePath}`).not.toContain(
        plan.target,
      );
      expect(after.owners.has(release.relativePath), `${label}: released file kept`).toBe(true);
      expect(deleted.has(release.relativePath), `${label}: released, not deleted`).toBe(false);
    }
  }

  // Planning is read-only.
  expect(await lockBytes(), `${label}: planning left the lock alone`).toBe(lockBefore);

  await applyInstallPlans(plans, { manifest, projectDir, commit: { kind: "preserve-version" } });
}

async function install(
  model: Model,
  targets: readonly string[],
  skills: readonly SkillName[],
  options: { prune: boolean; retire?: boolean },
  label: string,
): Promise<void> {
  const manifest = await loadInstallManifest(projectDir);
  const before = structuredCloneModel(model);
  const retired = options.retire
    ? model.recordedTargets().filter((target) => !targets.includes(target))
    : [];

  model.install(targets, skills, options.prune);
  model.uninstall(retired);

  await applyChecked(
    await planInstall({
      targets,
      retiredTargets: retired,
      projectDir,
      skills: definitions(skills),
      manifest,
      prune: options.prune,
    }),
    manifest,
    before,
    model,
    label,
  );
  await assertInvariant(model, label);
}

async function uninstall(model: Model, targets: readonly string[], label: string): Promise<void> {
  const manifest = await loadInstallManifest(projectDir);
  const before = structuredCloneModel(model);

  model.uninstall(targets);

  await applyChecked(
    await planUninstall({ targets, projectDir, manifest }),
    manifest,
    before,
    model,
    label,
  );
  await assertInvariant(model, label);
}

function structuredCloneModel(model: Model): Model {
  const copy = new Model();

  for (const [path, targets] of model.owners) {
    copy.owners.set(path, new Set(targets));
  }

  for (const path of model.known) {
    copy.known.add(path);
  }

  return copy;
}

function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) {
    return [[...items]];
  }

  return items.flatMap((item, index) =>
    permutations([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [
      item,
      ...rest,
    ]),
  );
}

function subsets<T>(items: readonly T[]): T[][] {
  const all: T[][] = [[]];

  for (const item of items) {
    all.push(...all.map((subset) => [...subset, item]));
  }

  return all.filter((subset) => subset.length > 0);
}

describe("shared target ownership (AGX-AUD-001)", () => {
  describe("the audit reproduction", () => {
    it.each([{ order: ["kimi", "codex"] }, { order: ["codex", "kimi"] }])(
      "uninstalls $order one at a time and ends with nothing owned",
      async ({ order }) => {
        const [first, second] = order as [string, string];

        await applyInstallPlans(
          await planInstall({
            targets: ["codex", "kimi"],
            projectDir,
            skills: definitions(SKILL_NAMES),
          }),
          { projectDir, commit: { kind: "v2-incomplete" } },
        );

        const firstManifest = await loadInstallManifest(projectDir);
        const firstPlans = await planUninstall({
          targets: [first],
          projectDir,
          manifest: firstManifest,
        });

        // Removing one owner keeps the bytes and rewrites only the ownership.
        expect(firstPlans[0]?.deletions).toEqual([]);
        expect(firstPlans[0]?.releases.map((op) => [op.relativePath, op.remaining])).toEqual(
          SKILL_NAMES.map((skill) => [pathOf("codex", skill), [second]]).sort(),
        );

        await applyInstallPlans(firstPlans, { manifest: firstManifest, projectDir });

        const afterFirst = await loadInstallManifest(projectDir);

        expect(afterFirst.version).toBe(2);
        expect(afterFirst.entries.map((entry) => entry.targets)).toEqual([[second], [second]]);
        expect(await lockBytes()).toBe(
          formatInstallManifest({
            version: 2,
            resolution: null,
            entries: SKILL_NAMES.map((skill) => ({
              kind: "skill" as const,
              path: pathOf("codex", skill),
              skill,
              targets: [second],
              hash: hashContent(contentOf(skill)),
            })),
          }),
        );

        for (const skill of SKILL_NAMES) {
          expect(await readFile(join(projectDir, pathOf("codex", skill)), "utf8")).toBe(
            contentOf(skill),
          );
        }

        const secondPlans = await planUninstall({
          targets: [second],
          projectDir,
          manifest: afterFirst,
        });

        expect(secondPlans[0]?.releases).toEqual([]);
        expect(secondPlans[0]?.deletions.map((op) => op.status)).toEqual(["delete", "delete"]);

        await applyInstallPlans(secondPlans, { manifest: afterFirst, projectDir });

        expect(await exists(LOCK)).toBe(false);
        expect(await exists(pathOf("codex", "planning"))).toBe(false);
        expect(await exists(pathOf("codex", "code-quality"))).toBe(false);
        // The directory survives because the user's own skill still lives in it.
        expect(await readFile(join(projectDir, USER_SKILL), "utf8")).toBe(USER_CONTENT);
      },
    );
  });

  describe("every removal order", () => {
    const pool = ["codex", "kimi", "claude", "qwen"];

    for (const installed of subsets(pool)) {
      for (const order of permutations(installed)) {
        it(`installs ${installed.join("+")} and removes ${order.join(" → ")}`, async () => {
          const model = new Model();

          await install(model, installed, SKILL_NAMES, { prune: false }, "install");

          for (const target of order) {
            await uninstall(model, [target], `uninstall ${target}`);
          }

          expect(await exists(LOCK)).toBe(false);
        });
      }
    }

    it("removes two of three sharing-and-private targets together", async () => {
      for (const group of [
        ["codex", "claude"],
        ["kimi", "claude"],
        ["codex", "kimi"],
      ]) {
        const model = new Model();

        await install(model, ["codex", "kimi", "claude"], SKILL_NAMES, { prune: false }, "install");
        await uninstall(model, group, `uninstall ${group.join("+")}`);
        await uninstall(model, model.recordedTargets(), "uninstall the rest");
      }
    });
  });

  describe("mixed install, prune, sync and uninstall sequences", () => {
    /** A small deterministic generator: the same seed always walks the same sequence. */
    function generator(seed: number): () => number {
      let state = seed;

      return () => {
        state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;

        return state / 2_147_483_648;
      };
    }

    it.each([1, 7, 42, 2026])(
      "holds the invariant through a seeded walk (seed %i)",
      async (seed) => {
        const random = generator(seed);
        const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
        const pool = ["codex", "kimi", "claude", "qwen"];
        const model = new Model();

        for (let step = 0; step < 40; step += 1) {
          const recorded = model.recordedTargets();
          const kind = pick(["install", "prune", "sync", "uninstall", "uninstall"] as const);
          const label = `seed ${seed} step ${step} ${kind}`;

          if (kind === "uninstall") {
            if (recorded.length === 0) {
              continue;
            }

            await uninstall(model, pick(subsets(recorded)), label);
            continue;
          }

          const targets = pick(subsets(pool));
          const skills = pick(subsets(SKILL_NAMES));

          await install(
            model,
            targets,
            skills,
            { prune: kind !== "install", retire: kind === "sync" },
            label,
          );
        }
      },
    );
  });

  describe("sync with a retired target", () => {
    it("removes a file the live target stopped wanting and the retired target shared", async () => {
      const model = new Model();

      await install(model, ["codex", "kimi"], SKILL_NAMES, { prune: false }, "install");
      // Kimi leaves the configuration and, in the same sync, `code-quality` leaves the selection.
      await install(model, ["codex"], ["planning"], { prune: true, retire: true }, "sync");

      expect(await owners()).toEqual({ [pathOf("codex", "planning")]: ["codex"] });
      expect(await exists(pathOf("codex", "code-quality"))).toBe(false);
    });

    it("keeps a file only the retired target owned when a live target now wants the same path", async () => {
      const shared = pathOf("codex", "planning");

      await applyInstallPlans(
        await planInstall({ targets: ["kimi"], projectDir, skills: definitions(["planning"]) }),
        { projectDir, commit: { kind: "v2-incomplete" } },
      );

      // The configuration swaps Kimi for Codex, which reads the very same file.
      const manifest = await loadInstallManifest(projectDir);
      const plans = await planInstall({
        targets: ["codex"],
        retiredTargets: ["kimi"],
        projectDir,
        skills: definitions(["planning"]),
        manifest,
        prune: true,
      });

      expect(plans.flatMap((plan) => plan.deletions)).toEqual([]);
      expect(plans[1]?.releases.map((op) => op.remaining)).toEqual([["codex"]]);

      await applyInstallPlans(plans, { manifest, projectDir, commit: { kind: "v2-incomplete" } });

      expect(await owners()).toEqual({ [shared]: ["codex"] });
      expect(await readFile(join(projectDir, shared), "utf8")).toBe(contentOf("planning"));
    });
  });

  describe("planning one target alone", () => {
    it("releases a shared file instead of deleting it", async () => {
      await applyInstallPlans(
        await planInstall({
          targets: ["codex", "kimi"],
          projectDir,
          skills: definitions(["planning"]),
        }),
      );

      const manifest = await loadInstallManifest(projectDir);
      const plan = await planTargetInstall({
        target: "codex",
        projectDir,
        skills: [],
        manifest,
        prune: true,
      });

      expect(plan.deletions).toEqual([]);
      expect(plan.releases).toEqual([
        {
          type: "release-ownership",
          kind: "skill",
          path: join(projectDir, ".agents", "skills", "planning", "SKILL.md"),
          relativePath: ".agents/skills/planning/SKILL.md",
          skill: "planning",
          remaining: ["kimi"],
        },
      ]);
    });
  });

  describe("conflict protection", () => {
    const shared = pathOf("codex", "planning");

    beforeEach(async () => {
      await applyInstallPlans(
        await planInstall({
          targets: ["codex", "kimi"],
          projectDir,
          skills: definitions(["planning"]),
        }),
      );
    });

    it("keeps an edited shared skill through both removals and stops claiming it", async () => {
      await writeFile(join(projectDir, shared), "edited by hand\n", "utf8");

      const first = await loadInstallManifest(projectDir);

      await applyInstallPlans(
        await planUninstall({ targets: ["kimi"], projectDir, manifest: first }),
        {
          manifest: first,
          projectDir,
        },
      );

      // Ownership is exact even though the content no longer matches the recorded hash.
      expect(await owners()).toEqual({ [shared]: ["codex"] });
      expect(await readFile(join(projectDir, shared), "utf8")).toBe("edited by hand\n");

      const second = await loadInstallManifest(projectDir);
      const plans = await planUninstall({ targets: ["codex"], projectDir, manifest: second });

      expect(plans[0]?.deletions.map((op) => op.status)).toEqual(["conflict"]);

      await applyInstallPlans(plans, { manifest: second, projectDir });

      // The edit is the user's now: the file stays and Agentyx stops speaking for it.
      expect(await readFile(join(projectDir, shared), "utf8")).toBe("edited by hand\n");
      expect(await exists(LOCK)).toBe(false);
    });

    it("still reports the edit as a conflict to the remaining owner", async () => {
      await writeFile(join(projectDir, shared), "edited by hand\n", "utf8");

      const first = await loadInstallManifest(projectDir);

      await applyInstallPlans(
        await planUninstall({ targets: ["kimi"], projectDir, manifest: first }),
        {
          manifest: first,
          projectDir,
        },
      );

      const plans = await planInstall({
        targets: ["codex"],
        projectDir,
        skills: definitions(["planning"]),
        manifest: await loadInstallManifest(projectDir),
        prune: true,
      });

      expect(plans[0]?.operations.map((op) => op.status)).toEqual(["conflict"]);
    });

    it("never treats a same-named user file as managed", async () => {
      const userPath = pathOf("codex", "code-quality");

      await mkdir(dirname(join(projectDir, userPath)), { recursive: true });
      await writeFile(join(projectDir, userPath), "the user's own code-quality\n", "utf8");

      // Installing over it is refused, so it never enters the lock.
      const manifest = await loadInstallManifest(projectDir);
      const plans = await planInstall({
        targets: ["codex", "kimi"],
        projectDir,
        skills: definitions(SKILL_NAMES),
        manifest,
      });

      expect(plans[0]?.operations.find((op) => op.relativePath === userPath)?.status).toBe(
        "conflict",
      );

      await applyInstallPlans(plans, { manifest, projectDir });

      expect(Object.keys(await owners())).toEqual([shared]);

      for (const target of ["kimi", "codex"]) {
        const current = await loadInstallManifest(projectDir);

        await applyInstallPlans(
          await planUninstall({ targets: [target], projectDir, manifest: current }),
          {
            manifest: current,
            projectDir,
          },
        );
      }

      expect(await exists(shared)).toBe(false);
      expect(await readFile(join(projectDir, userPath), "utf8")).toBe(
        "the user's own code-quality\n",
      );
      expect(await readFile(join(projectDir, USER_SKILL), "utf8")).toBe(USER_CONTENT);
    });
  });

  describe("locks written before this fix", () => {
    /** What 0.27 and earlier left behind after `uninstall --target kimi`: both owners still named. */
    async function writeStaleLock(version: 1 | 2): Promise<void> {
      const entries = SKILL_NAMES.map((skill) => ({
        kind: "skill" as const,
        path: pathOf("codex", skill),
        skill,
        targets: ["codex", "kimi"],
        hash: hashContent(contentOf(skill)),
      }));

      for (const skill of SKILL_NAMES) {
        await mkdir(dirname(join(projectDir, pathOf("codex", skill))), { recursive: true });
        await writeFile(join(projectDir, pathOf("codex", skill)), contentOf(skill), "utf8");
      }

      await writeFile(
        join(projectDir, LOCK),
        formatInstallManifest(
          version === 1 ? { version: 1, entries } : { version: 2, entries, resolution: null },
        ),
        "utf8",
      );
    }

    it.each([1, 2] as const)(
      "repairs a v%i lock by uninstalling the stale target again",
      async (version) => {
        await writeStaleLock(version);

        const manifest = await loadInstallManifest(projectDir);

        await applyInstallPlans(await planUninstall({ targets: ["kimi"], projectDir, manifest }), {
          manifest,
          projectDir,
        });

        const repaired = await loadInstallManifest(projectDir);

        expect(repaired.version).toBe(version);
        expect(await owners()).toEqual({
          [pathOf("codex", "planning")]: ["codex"],
          [pathOf("codex", "code-quality")]: ["codex"],
        });
        expect(await exists(pathOf("codex", "planning"))).toBe(true);
      },
    );

    it.each([1, 2] as const)(
      "removes the files once both v%i owners are uninstalled, in either order",
      async (version) => {
        for (const order of [
          ["codex", "kimi"],
          ["kimi", "codex"],
        ]) {
          await writeStaleLock(version);

          for (const target of order) {
            const manifest = await loadInstallManifest(projectDir);

            await applyInstallPlans(
              await planUninstall({ targets: [target], projectDir, manifest }),
              {
                manifest,
                projectDir,
              },
            );
          }

          expect(await exists(LOCK)).toBe(false);
          expect(await exists(pathOf("codex", "planning"))).toBe(false);
          expect(await readFile(join(projectDir, USER_SKILL), "utf8")).toBe(USER_CONTENT);
        }
      },
    );

    it("repairs the lock on sync when the stale target left the configuration", async () => {
      await writeStaleLock(2);

      const manifest = await loadInstallManifest(projectDir);
      const plans = await planInstall({
        targets: ["codex"],
        retiredTargets: ["kimi"],
        projectDir,
        skills: definitions(SKILL_NAMES),
        manifest,
        prune: true,
      });

      // Nothing is written or removed: the repair is ownership only.
      expect(plans.flatMap((plan) => plan.deletions)).toEqual([]);
      expect(plans.flatMap((plan) => plan.operations.map((op) => op.status))).toEqual([
        "unchanged",
        "unchanged",
      ]);

      await applyInstallPlans(plans, { manifest, projectDir, commit: { kind: "v2-incomplete" } });

      expect(Object.values(await owners())).toEqual([["codex"], ["codex"]]);
    });

    it("does not delete an edited file while repairing", async () => {
      await writeStaleLock(2);
      await writeFile(join(projectDir, pathOf("codex", "planning")), "edited\n", "utf8");

      for (const target of ["kimi", "codex"]) {
        const manifest = await loadInstallManifest(projectDir);

        await applyInstallPlans(await planUninstall({ targets: [target], projectDir, manifest }), {
          manifest,
          projectDir,
        });
      }

      expect(await readFile(join(projectDir, pathOf("codex", "planning")), "utf8")).toBe(
        "edited\n",
      );
      expect(await exists(pathOf("codex", "code-quality"))).toBe(false);
    });

    it("is refused by frozen mode until the lock is repaired", async () => {
      await writeStaleLock(2);

      const manifest = await loadInstallManifest(projectDir);
      const plans = await planInstall({
        targets: ["codex"],
        projectDir,
        skills: definitions(SKILL_NAMES),
        manifest,
        prune: true,
      });

      expect(() => validateFrozenPlans(plans, manifest)).toThrow(/outside the current selection/);
    });
  });
});
