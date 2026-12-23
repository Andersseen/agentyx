import { describe, expect, it } from "vitest";
import { contextBudgetSchema } from "../src/config/schema.js";
import { evaluateContextBudget } from "../src/context/budget.js";
import { suggestOptimizations } from "../src/context/optimize.js";
import { findInternalRepeats, findVerificationOverlaps } from "../src/context/overlap.js";
import { measureSkillFile, measureText } from "../src/context/text.js";

describe("contextBudgetSchema", () => {
  it("defaults to warning and accepts a single limit", () => {
    expect(contextBudgetSchema.parse({ catalogBytes: 1 })).toEqual({
      catalogBytes: 1,
      onExceeded: "warn",
    });
  });

  it.each([
    [{}],
    [{ onExceeded: "fail" }],
    [{ catalogBytes: 0 }],
    [{ catalogBytes: -1 }],
    [{ catalogBytes: 1.5 }],
    [{ catalogBytes: "5000" }],
    [{ catalogBytes: 1, onExceeded: "ignore" }],
    [{ catalogTokens: 1 }],
  ])("refuses %j", (value) => {
    expect(contextBudgetSchema.safeParse(value).success).toBe(false);
  });
});

describe("evaluateContextBudget", () => {
  const evaluate = (items: { name: string; bytes: number | null }[]) =>
    evaluateContextBudget({ catalogBytes: 10, onExceeded: "warn" }, [
      { metric: "catalogBytes", provider: "p", basis: "installed", items },
      { metric: "skillBodyBytes", provider: "p", basis: "installed", items },
    ]).checks;

  it("skips metrics without a limit", () => {
    expect(evaluate([]).map((check) => check.metric)).toEqual(["catalogBytes"]);
  });

  it("treats an unknown size as neither zero nor a pass", () => {
    expect(
      evaluate([
        { name: "a", bytes: 10 },
        { name: "b", bytes: null },
      ])[0],
    ).toMatchObject({ status: "unknown", actualBytes: null, undetermined: ["b"] });
    // Known bytes alone can still prove the violation.
    expect(
      evaluate([
        { name: "a", bytes: 11 },
        { name: "b", bytes: null },
      ])[0],
    ).toMatchObject({ status: "exceeded", overBytes: 1 });
  });
});

describe("measureSkillFile", () => {
  it("leaves what it cannot interpret unknown", () => {
    expect(measureSkillFile("no frontmatter")).toMatchObject({ metadata: null, body: null });
    expect(measureSkillFile("---\nname: a\ndescription: |\n  long\n---\nBody\n")).toMatchObject({
      metadata: null,
      body: { bytes: 4 },
    });
    expect(
      measureSkillFile('---\r\nname: a\r\ndescription: "b: c"\r\nextra: 1\r\n---\r\nBody\r\n'),
    ).toMatchObject({ metadata: measureText("a\nb: c"), body: { bytes: 4 } });
  });
});

describe("overlap that matters", () => {
  const commands = "```sh\npnpm lint\npnpm typecheck  # types\npnpm test\n```";

  it("reports identical verification commands, not shared vocabulary", () => {
    const prose =
      "Before handing work back, run the tests, check the types, lint, and build. Verify the result.";

    expect(
      findVerificationOverlaps([
        { id: "a", text: `Verify:\n\n${commands}` },
        { id: "b", text: "Run `pnpm test`, then `pnpm lint` and `pnpm typecheck`." },
        { id: "c", text: prose },
        { id: "d", text: prose },
        { id: "e", text: "Only `pnpm test` and `pnpm lint` here." },
      ]),
    ).toEqual([{ sources: ["a", "b"], commands: 3 }]);
  });

  it("finds a long paragraph repeated inside one document", () => {
    const paragraph = `${"Keep every change small and reviewed. ".repeat(4)}`.trim();

    expect(
      findInternalRepeats([
        { id: "a", text: [paragraph, "## Next", paragraph].join("\n\n") },
        { id: "b", text: "## Verify\n\nShort.\n\n## Verify\n\nShort." },
      ]),
    ).toEqual([{ id: "a", copies: 1, removableBytes: paragraph.length }]);
  });
});

describe("suggestOptimizations", () => {
  const empty = {
    recommendations: [],
    skills: [],
    packCapabilities: new Map<string, readonly string[]>(),
    internalRepeats: [],
    verificationOverlaps: [],
    installed: [],
    budget: null,
    utilization: undefined,
  };

  it("calls a pack redundant only when others contribute everything it does", () => {
    const { recommendations } = suggestOptimizations({
      ...empty,
      packCapabilities: new Map([
        ["a", ["skill:x"]],
        ["b", ["skill:x", "skill:y"]],
      ]),
    });

    expect(recommendations).toHaveLength(1);
    expect(recommendations[0]).toMatchObject({
      id: "redundant_pack:a",
      estimatedReduction: { bytes: 0 },
    });
  });

  it("suggests references for a large body, without inventing a saving", () => {
    const skill = {
      name: "big",
      packs: [],
      descriptionCharacters: 10,
      metadata: measureText("big"),
      body: measureText("x".repeat(9000)),
    };
    const codes = (references: number) =>
      suggestOptimizations({ ...empty, skills: [{ ...skill, references }] }).recommendations.map(
        (item) => [item.code, item.estimatedReduction],
      );

    expect(codes(0)).toEqual([["progressive_disclosure_candidate", null]]);
    expect(codes(2)).toEqual([["large_skill_body", null]]);
  });
});
