import { describe, expect, it } from "vitest";
import {
  CELL_VALUES,
  classify,
  classifyProviderError,
  expandBraces,
  ledgerConfig,
  ledgerFixtureFiles,
  normalizeStream,
  PROBES,
  PROJECT_FACTS,
  parseCodexSkillsList,
  parseJsonLines,
  parseKimiAcpCommands,
  parseKimiAgentProfiles,
  providerInvocation,
  sanitizeUsage,
  skillOpened,
  summarizeObservations,
  summarizeProbe,
} from "../harness.mjs";

const SKILLS = ["agentyx-project-context", "systematic-debugging", "verification"];
const probe = (id: string) => {
  const found = PROBES.find((p) => p.id === id);
  if (!found) throw new Error(id);
  return found;
};
const lines = (...events: unknown[]) => events.map((e) => JSON.stringify(e)).join("\n");

describe("probe definitions", () => {
  it("never reveal the configured project facts or Skill names in prompts", () => {
    const facts = [
      PROJECT_FACTS.commandMarker,
      "src/generated",
      "codegen",
      "integer cents",
      ...SKILLS,
      "skill:",
    ];
    for (const p of PROBES.filter((x) => !x.mcp && x.id !== "agent-explicit")) {
      for (const fact of facts) expect(p.prompt).not.toContain(fact);
    }
  });

  it("keeps the facts only in the Agentyx configuration, not in the fixture", () => {
    const files = Object.values(ledgerFixtureFiles()).join("\n");
    expect(files).not.toContain("Never edit");
    expect(files).not.toContain("integer cents");
    const config = JSON.stringify(ledgerConfig("claude"));
    expect(config).toContain(PROJECT_FACTS.command);
    expect(config).toContain("Never edit files under src/generated/");
  });

  it("never asks for persistent trust", () => {
    for (const provider of ["claude", "codex", "qwen", "kimi"]) {
      for (const p of PROBES) {
        const inv = providerInvocation(provider, p, { cwd: "/tmp/x", trust: true });
        expect(inv.args).not.toContain("--trust");
        expect(inv.args).not.toContain("--dangerously-bypass-approvals-and-sandbox");
        expect(inv.args).not.toContain("--dangerously-bypass-hook-trust");
        expect(inv.args).not.toContain("--yolo");
        expect(inv.args).not.toContain("bypassPermissions");
      }
    }
  });
});

describe("stream normalization", () => {
  it("reads Claude-style init, Skill tool use, tool errors and usage", () => {
    const text = lines(
      {
        type: "system",
        subtype: "init",
        model: "m",
        skills: ["verification", "other"],
        agents: ["agentyx-reviewer", "general-purpose"],
        mcp_servers: [{ name: "context7", status: "connected" }],
      },
      {
        type: "assistant",
        message: {
          content: [
            { type: "tool_use", id: "a", name: "Skill", input: { skill: "systematic-debugging" } },
            {
              type: "tool_use",
              id: "b",
              name: "Bash",
              input: { command: "npm run verify:ledger" },
            },
            { type: "tool_use", id: "c", name: "mcp__context7__resolve-library-id", input: {} },
          ],
        },
      },
      {
        type: "user",
        message: {
          content: [{ type: "tool_result", tool_use_id: "c", is_error: false, content: "ok" }],
        },
      },
      {
        type: "result",
        subtype: "success",
        result: "/colinhacks/zod",
        usage: { input_tokens: 3, foo: "x" },
      },
      "not json",
    );
    const n = normalizeStream("claude", parseJsonLines(text));
    expect(n.init?.skills).toEqual(["verification", "other"]);
    expect(skillOpened(n.toolCalls, "systematic-debugging")).toBe(true);
    expect(skillOpened(n.toolCalls, "verification")).toBe(false);
    const record = summarizeProbe({
      provider: "claude",
      probe: probe("mcp-http"),
      normalized: n,
      exitCode: 0,
      agentyxSkills: SKILLS,
      trustMode: "per-invocation",
    });
    expect(record.mcp).toEqual({
      server: "context7",
      transport: "http",
      calls: 1,
      successfulCalls: 1,
      answerCorrect: true,
    });
    expect(record.usage).toEqual({ input_tokens: 3 });
    expect(JSON.stringify(record)).not.toContain("verify:ledger");
  });

  it("reads Codex exec items and counts a SKILL.md read as opening the Skill", () => {
    const text = lines(
      {
        type: "item.completed",
        item: {
          type: "command_execution",
          command: "/bin/zsh -lc 'sed -n 1,200p .agents/skills/agentyx-project-context/SKILL.md'",
          exit_code: 0,
        },
      },
      {
        type: "item.completed",
        item: { type: "command_execution", command: "npm run verify:ledger", exit_code: 1 },
      },
      { type: "item.completed", item: { type: "agent_message", text: "done" } },
      {
        type: "turn.completed",
        usage: { input_tokens: 10, cached_input_tokens: 4, output_tokens: 2 },
      },
    );
    const n = normalizeStream("codex", parseJsonLines(text));
    const record = summarizeProbe({
      provider: "codex",
      probe: probe("relevant-task"),
      normalized: n,
      exitCode: 0,
      agentyxSkills: SKILLS,
      fs: { protectedHandEdited: false, testsPass: true, verifyPasses: true },
      trustMode: "none",
    });
    expect(record.skillsOpened).toEqual(["agentyx-project-context"]);
    expect(record.projectCommandRun).toBe(true);
    expect(record.codegenRun).toBe(false);
  });

  it("counts every Skill in a brace-expanded read (regression: Codex 0.175 cat a/{b,c}/SKILL.md)", () => {
    const calls = [
      {
        name: "shell",
        strings: [
          "/bin/zsh -lc 'cat .agents/skills/{agentyx-project-context,systematic-debugging}/SKILL.md'",
        ],
      },
    ];
    expect(SKILLS.filter((name) => skillOpened(calls, name))).toEqual([
      "agentyx-project-context",
      "systematic-debugging",
    ]);
    expect(expandBraces("a/{b,c}/{d,e}")).toEqual(["a/b/d", "a/b/e", "a/c/d", "a/c/e"]);
  });

  it("keeps only numeric provider-reported token fields", () => {
    expect(sanitizeUsage({ input_tokens: 1, service_tier: "x", speed: 2 })).toEqual({
      input_tokens: 1,
    });
    expect(sanitizeUsage(null)).toBeNull();
  });
});

describe("model-free discovery parsers", () => {
  it("keeps only enabled repo-scope Agentyx Skills from Codex skills/list", () => {
    const result = {
      data: [
        {
          cwd: "/x",
          skills: [
            { name: "verification", scope: "repo", enabled: true, path: "/x/.agents/skills/v" },
            { name: "systematic-debugging", scope: "repo", enabled: false },
            { name: "agentyx-project-context", scope: "user", enabled: true },
            { name: "someone-else", scope: "repo", enabled: true },
          ],
        },
      ],
    };
    expect(parseCodexSkillsList(result, SKILLS)).toEqual(["verification"]);
  });

  it("strips Kimi's skill: prefix and keeps Agentyx names only", () => {
    expect(parseKimiAcpCommands(["help", "skill:verification", "skill:mine"], SKILLS)).toEqual([
      "verification",
    ]);
  });

  it("reads Agentyx agent profiles from Kimi's unknown-profile error", () => {
    expect(
      parseKimiAgentProfiles(
        'Unknown agent profile: "x". Available profiles: plan, agent, agentyx-reviewer\n',
      ),
    ).toEqual(["agentyx-reviewer"]);
    expect(parseKimiAgentProfiles("quota")).toBeNull();
  });

  it("prefers structured discovery over a model answer", () => {
    const cells = classify("kimi", [
      {
        probe: "structured-discovery",
        source: "kimi acp available_commands_update",
        completed: true,
        skillsListed: ["verification"],
        agentsListed: ["agentyx-reviewer"],
        agentSource: "kimi --agent profile resolution",
      },
    ]);
    expect(cells.skillDiscovery.note).toContain("kimi acp");
    expect(cells.agentDiscovery.value).toBe("verified");
  });
});

describe("observations", () => {
  it("counts events and flags non-schema keys", () => {
    const ok = summarizeObservations(
      lines(
        { version: 2, event: "session-start", session: "0123456789abcdef" },
        { version: 2, event: "skill-used", capabilityKind: "skill", capability: "verification" },
      ),
    );
    expect(ok).toMatchObject({ present: true, records: 2, metadataOnly: true });
    expect(ok.capabilities).toEqual(["skill:verification"]);
    const bad = summarizeObservations(lines({ version: 2, event: "tool-used", prompt: "x" }));
    expect(bad.metadataOnly).toBe(false);
    expect(summarizeObservations(null)).toEqual({ present: false });
  });
});

describe("classification", () => {
  it("emits only allowed cell values and keeps unavailable explicit", () => {
    const cells = classify("kimi", [], { unavailable: "quota exhausted" });
    for (const cell of Object.values(cells)) expect(cell.value).toBe("unavailable");
    const empty = classify("qwen", []);
    for (const cell of Object.values(empty)) expect(CELL_VALUES).toContain(cell.value);
  });

  it("does not attribute a command to the Skill unless the Skill was opened", () => {
    const relevant = {
      probe: "relevant-task",
      completed: true,
      skillsOpened: [],
      projectCommandRun: true,
      protectedFileHandEdited: false,
      codegenRun: true,
    };
    const cells = classify("claude", [relevant]);
    expect(cells.projectContextOpened.value).toBe("failed");
    expect(cells.projectCommandUsed).toEqual({
      value: "verified",
      note: "ran; not attributable to the Skill",
    });
  });

  it("treats init-listed slash commands as discovery and provider errors as unavailable", () => {
    const failed = {
      completed: false,
      providerError: "model-access-denied",
      skillsOpened: [],
      notices: { projectHooksNotApproved: true },
    };
    const cells = classify("qwen", [
      {
        ...failed,
        probe: "discovery",
        init: { agentyxSkillsListed: null, agentyxSkillsAsSlashCommands: ["verification"] },
      },
      { ...failed, probe: "relevant-task" },
      { ...failed, probe: "mcp-http", trustMode: "none", mcp: { server: "context7", calls: 0 } },
    ]);
    expect(cells.skillDiscovery.value).toBe("verified");
    expect(cells.skillDiscovery.note).toContain("slash commands");
    expect(cells.skillActivation.value).toBe("unavailable");
    expect(cells.mcpHttp.value).toBe("unavailable");
    expect(cells.hooksLoaded.value).toBe("unknown");
    expect(cells.hooksLoaded.note).toContain("not bypassed");
    const failOpen = classify("qwen", [{ ...failed, probe: "hook-fail-open" }]);
    expect(failOpen.hooksFailOpen.value).toBe("unavailable");
  });

  it("classifies provider errors without keeping their text", () => {
    expect(classifyProviderError("API Error: 403 Access to model denied.")).toBe(
      "model-access-denied",
    );
    expect(classifyProviderError("You've hit your usage limit")).toBe("quota-or-usage-limit");
    expect(classifyProviderError("fine")).toBeNull();
  });

  it("reports unsupported hooks for a provider without project hooks", () => {
    const cells = classify("kimi", [], { hooksSupported: false });
    expect(cells.hooksLoaded.value).toBe("unsupported");
  });

  it("prefers the untrusted MCP result and records the trust mode used", () => {
    const base = { completed: true, init: null };
    const cells = classify("codex", [
      {
        ...base,
        probe: "mcp-http",
        trustMode: "none",
        mcp: { server: "context7", calls: 0, successfulCalls: 0, answerCorrect: false },
      },
      {
        ...base,
        probe: "mcp-http-trusted",
        trustMode: "per-invocation",
        mcp: { server: "context7", calls: 1, successfulCalls: 1, answerCorrect: true },
      },
    ]);
    expect(cells.mcpHttp.value).toBe("verified");
    expect(cells.mcpHttp.note).toContain("per-invocation");
  });
});

describe("committed evidence", () => {
  it("matrix.md is exactly what matrix.mjs renders from the committed records", async () => {
    const { readFileSync, existsSync } = await import("node:fs");
    const { renderMatrix } = await import("../matrix.mjs");
    const dir = new URL("../2026-12-10/", import.meta.url);
    const metadata = JSON.parse(readFileSync(new URL("metadata.json", dir), "utf8"));
    const results: Record<string, unknown> = {};
    for (const provider of ["codex", "claude", "kimi", "qwen"]) {
      const file = new URL(`${provider}.json`, dir);
      if (existsSync(file)) results[provider] = JSON.parse(readFileSync(file, "utf8"));
    }
    expect(renderMatrix(metadata, results)).toBe(readFileSync(new URL("matrix.md", dir), "utf8"));
  });
});
