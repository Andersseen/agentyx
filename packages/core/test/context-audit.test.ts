import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  discoverInstructionFiles,
  findTextOverlaps,
  type InstructionSurface,
  measureText,
  type ProviderContextLoading,
  RESIDENT_INSTRUCTION_REVIEW_BYTES,
  recommendContextChanges,
  UNKNOWN_CONTEXT_LOADING,
} from "../src/index.js";

let dir: string;
let outside: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "agentyx-"));
  outside = await mkdtemp(join(tmpdir(), "agentyx-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
  await rm(outside, { recursive: true, force: true });
});

async function put(path: string, content: string): Promise<void> {
  await mkdir(dirname(join(dir, path)), { recursive: true });
  await writeFile(join(dir, path), content);
}

const surface = (extra: Partial<InstructionSurface> = {}): InstructionSurface => ({
  root: [["AGENTS.md"]],
  imports: false,
  loading: "resident",
  nested: ["AGENTS.md"],
  nestedLoading: "on-demand",
  ...extra,
});

const paragraph = "Always run the complete verification gate before handing any work back. ".repeat(
  3,
);

describe("measureText", () => {
  it("counts bytes, characters and lines separately", () => {
    expect(measureText("é\nb\n")).toEqual({ bytes: 5, characters: 4, lines: 2 });
    expect(measureText("")).toEqual({ bytes: 0, characters: 0, lines: 0 });
  });
});

describe("discoverInstructionFiles", () => {
  it("reads only the first file of a precedence group", async () => {
    await put("OVERRIDE.md", "a");
    await put("AGENTS.md", "bb");

    const { files } = await discoverInstructionFiles({
      projectDir: dir,
      providers: [{ id: "one", surface: surface({ root: [["OVERRIDE.md", "AGENTS.md"]] }) }],
    });

    expect(files.map((file) => file.path)).toEqual(["OVERRIDE.md"]);
  });

  it("reads the fallback only when no primary file exists, and follows imports", async () => {
    const providers = [
      {
        id: "one",
        surface: surface({ root: [["OWN.md"]], fallback: ["AGENTS.md"], imports: true }),
      },
    ];
    await put("AGENTS.md", "shared");

    const fallback = await discoverInstructionFiles({ projectDir: dir, providers });
    await put("OWN.md", "# own\n@docs/extra.md\nSee @not-an-import.md inline.\n");
    await put("docs/extra.md", "extra");
    const primary = await discoverInstructionFiles({ projectDir: dir, providers });

    expect(fallback.files.map((file) => file.path)).toEqual(["AGENTS.md"]);
    expect(primary.files.map((file) => [file.path, file.providers[0]?.scope])).toEqual([
      ["docs/extra.md", "imported"],
      ["OWN.md", "root"],
    ]);
  });

  it("classifies nested and path-scoped files as scoped, never resident", async () => {
    await put("src/AGENTS.md", "nested");
    await put("rules/scoped.md", "---\npaths:\n  - src/**\n---\nx");
    await put("rules/always.md", "y");
    await put("ignored/AGENTS.md", "never listed");

    const { files } = await discoverInstructionFiles({
      projectDir: dir,
      providers: [{ id: "one", surface: surface({ rulesDirectory: "rules" }) }],
      directories: ["src", "..", "."],
    });

    expect(files.map((file) => [file.path, file.providers[0]?.loading])).toEqual([
      ["rules/always.md", "resident"],
      ["rules/scoped.md", "scoped"],
      ["src/AGENTS.md", "scoped"],
    ]);
  });

  it("keeps unknown loading unknown", async () => {
    await put("AGENTS.md", "x");

    const { files } = await discoverInstructionFiles({
      projectDir: dir,
      providers: [{ id: "one", surface: surface({ loading: "unknown" }) }],
    });

    expect(files[0]?.providers[0]?.loading).toBe("unknown");
  });

  it("never opens a file outside the project", async () => {
    await writeFile(join(outside, "secret.md"), "secret");
    await symlink(join(outside, "secret.md"), join(dir, "AGENTS.md"));

    const result = await discoverInstructionFiles({
      projectDir: dir,
      providers: [{ id: "one", surface: surface() }],
    });

    expect(result.files).toEqual([]);
    expect(result.contents.size).toBe(0);
  });
});

describe("findTextOverlaps", () => {
  it("reports identical blocks without returning their text", () => {
    const overlaps = findTextOverlaps([
      { id: "b", text: `# B\n\n${paragraph}` },
      { id: "a", text: `${paragraph.toUpperCase()}\n\nother` },
    ]);

    expect(overlaps).toEqual([
      {
        kind: "repeated-block",
        sources: ["a", "b"],
        characters: paragraph.trim().length,
        removableBytes: paragraph.trim().length,
      },
    ]);
  });

  it("reports substantial line overlap and ignores weak similarity", () => {
    const lines = [1, 2, 3, 4].map(
      (n) => `Rule number ${n} says to keep the change small and checked.`,
    );
    const strong = findTextOverlaps([
      { id: "a", text: lines.join("\n") },
      {
        id: "b",
        text: [...lines, "something else entirely, long enough to count as a line"].join("\n"),
      },
    ]);
    const weak = findTextOverlaps([
      { id: "a", text: lines.join("\n") },
      { id: "b", text: lines[0] ?? "" },
    ]);

    expect(strong.map((overlap) => overlap.kind)).toContain("substantial-overlap");
    expect(weak).toEqual([]);
  });
});

describe("recommendContextChanges", () => {
  const loading: ProviderContextLoading = {
    ...UNKNOWN_CONTEXT_LOADING,
    skillCatalogLimit: { totalCharacters: 10, entryCharacters: 5 },
  };
  const base = {
    providers: [{ id: "one", name: "One", loading }],
    instructions: [],
    skills: [],
    overlaps: [],
    utilization: undefined,
    additionalPacks: [],
  };

  it("says nothing without evidence", () => {
    expect(recommendContextChanges(base)).toEqual([]);
  });

  it("states the evidence for large resident instructions and catalog limits", () => {
    const bytes = RESIDENT_INSTRUCTION_REVIEW_BYTES;
    const result = recommendContextChanges({
      ...base,
      instructions: [
        {
          path: "AGENTS.md",
          bytes,
          characters: bytes,
          lines: 1,
          providers: [{ id: "one", scope: "root", loading: "resident" }],
        },
      ],
      skills: [{ name: "long", descriptionCharacters: 20 }],
    });

    expect(result.map((item) => item.code)).toEqual([
      "large_resident_instructions",
      "skill_catalog_over_documented_budget",
      "skill_description_over_provider_limit",
    ]);
    expect(result.every((item) => item.evidence.class === "exact-static")).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/token/i);
  });

  it("recommends review only for a dormant candidate, never an unobservable capability", () => {
    const capability = (name: string, state: "dormant-candidate" | "unobservable") => ({
      kind: "skill" as const,
      name,
      packs: [],
      contextCost: undefined,
      state,
      observedSessions: 0,
      eligibleSessions: state === "dormant-candidate" ? 14 : 0,
      observedSessionRate: null,
      observedCalls: 0,
    });
    const result = recommendContextChanges({
      ...base,
      utilization: {
        sessions: 14,
        observation: {
          totalSessions: 14,
          currentBaselineSessions: 14,
          ignoredHistoricalSessions: 0,
          unbaselinedSessions: 0,
        },
        negativeEvidence: "enabled",
        minSessionsForDormancy: 10,
        packs: [],
        capabilities: [
          capability("seen-never", "dormant-candidate"),
          capability("hidden", "unobservable"),
        ],
      },
    });

    expect(result).toHaveLength(1);
    expect(result[0]?.message).toContain("14 eligible sessions");
    expect(result[0]?.message).not.toContain("hidden");
  });
});
