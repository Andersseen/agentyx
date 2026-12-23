import { readFileSync } from "node:fs";
import { builtInSkillRegistry } from "@agentyx/core";
import { describe, expect, it } from "vitest";
import { relevanceCases, scoreRun, summarizeRuns, validateRelevanceSuite } from "../relevance.mjs";

const suite = JSON.parse(readFileSync(new URL("../fixtures.json", import.meta.url), "utf8"));
const names = [...builtInSkillRegistry.names];
const copy = () => structuredClone(suite);

describe("relevance fixtures", () => {
  it("cover every built-in Skill with positive and negative prompts", () => {
    const counts = validateRelevanceSuite(suite, names);

    expect(counts.skills).toBe(names.length);
    expect(relevanceCases(suite)).toHaveLength(counts.prompts);
  });

  it("reject a Skill without fixtures", () => {
    const broken = copy();
    delete broken.skills.planning;

    expect(() => validateRelevanceSuite(broken, names)).toThrow("planning has no fixtures");
  });

  it("reject a prompt that names a Skill, and a repeated prompt", () => {
    const named = copy();
    named.skills.planning.positive[0] = "Use code-review here.";
    const repeated = copy();
    repeated.skills.planning.positive[0] = repeated.skills.planning.positive[1];

    expect(() => validateRelevanceSuite(named, names)).toThrow("names the Skill code-review");
    expect(() => validateRelevanceSuite(repeated, names)).toThrow("repeats a prompt");
  });

  it("reject unknown Skills in scenarios", () => {
    const broken = copy();
    broken.scenarios[0].irrelevant.push("no-such-skill");

    expect(() => validateRelevanceSuite(broken, names)).toThrow("unknown Skill no-such-skill");
  });
});

describe("scoring", () => {
  const testCase = {
    id: "x",
    kind: "overlap",
    prompt: "x",
    relevant: ["flaky-tests", "e2e-testing"],
    acceptable: ["verification"],
    unwanted: ["planning"],
  };

  it("separates relevant, missed, unnecessary and unjudged activations", () => {
    const calls = [
      { name: "Skill", strings: ["flaky-tests"] },
      { name: "Read", strings: [".claude/skills/planning/SKILL.md"] },
      { name: "Read", strings: [".claude/skills/aria-patterns/references/widget-contracts.md"] },
      { name: "Read", strings: ["src/index.ts"] },
    ];

    expect(scoreRun(testCase, calls, names)).toEqual({
      opened: ["aria-patterns", "flaky-tests", "planning"],
      relevant: ["flaky-tests"],
      acceptable: [],
      unnecessary: ["planning"],
      unjudged: ["aria-patterns"],
      missed: ["e2e-testing"],
      skillReads: 3,
      referenceReads: 1,
    });
  });

  it("keeps runs that never completed out of every total", () => {
    const score = scoreRun(testCase, [], names);
    const summary = summarizeRuns([
      { completed: true, durationSeconds: 10, score },
      { completed: false, durationSeconds: 1, score },
    ]);

    expect(summary).toMatchObject({
      runs: 2,
      completed: 1,
      blocked: 1,
      relevantExpected: 2,
      missedActivations: 2,
      medianDurationSeconds: 10,
    });
  });
});
