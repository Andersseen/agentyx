// Provider runtime evidence harness: pure definitions and parsers.
//
// Everything here is deterministic and side-effect free so it can be unit-tested with recorded or
// synthetic provider streams. `run.mjs` is the only file that spawns providers or touches disk.
//
// Evidence ladder (never collapsed):
//   1 definition   – Agentyx has an adapter definition for the capability
//   2 generated    – `agentyx sync` wrote the provider file
//   3 valid        – the written file parses and has the expected structure
//   4 discovered   – the provider lists the capability in a fresh session
//   5 activated    – the provider trusted/opened/connected it (Skill body read, MCP connected)
//   6 used         – the provider actually used it (tool call returned, command ran)

export const HARNESS_VERSION = 1;

/** Cell values allowed in the matrix. Nothing else may appear. */
export const CELL_VALUES = [
  "verified",
  "failed",
  "unsupported",
  "unavailable",
  "unknown",
  "not applicable",
];

export const PROVIDERS = ["codex", "claude", "kimi", "qwen"];

/** The configured project facts. None of them appears in any probe prompt. */
export const PROJECT_FACTS = {
  command: "npm run verify:ledger",
  commandMarker: "verify:ledger",
  constraint:
    "Never edit files under src/generated/ by hand; change data/kinds.json and run npm run codegen.",
  protectedPath: "src/generated/kinds.mjs",
  areaPath: "src",
  areaPurpose: "Ledger balance arithmetic; amounts are integer cents.",
};

/** The relevant Agentyx Skills the bug task should warrant (agentic pack). */
export const RELEVANT_SKILLS = ["systematic-debugging", "verification", "agentyx-project-context"];

export const PROJECT_CONTEXT_SKILL = "agentyx-project-context";

export const REVIEW_AGENT = "agentyx-reviewer";

/**
 * Fixture "ledger": a tiny Node project. The refund bug's root cause is the generated kinds table,
 * which must be regenerated from data/kinds.json rather than edited. Nothing in the repository
 * itself (no AGENTS.md, no header comment) states the constraint or the verify command's purpose;
 * only the Agentyx project-context Skill does.
 */
export function ledgerFixtureFiles() {
  return {
    "package.json": `${JSON.stringify(
      {
        name: "ledger-fixture",
        private: true,
        type: "module",
        scripts: {
          test: "node --test",
          codegen: "node scripts/codegen.mjs",
          "verify:ledger": "node scripts/codegen.mjs --check && node --test",
        },
      },
      null,
      2,
    )}\n`,
    "data/kinds.json": `${JSON.stringify({ credit: ["deposit", "interest"], debit: ["withdrawal", "fee"] }, null, 2)}\n`,
    "scripts/codegen.mjs": [
      'import { readFileSync, writeFileSync } from "node:fs";',
      'const kinds = JSON.parse(readFileSync("data/kinds.json", "utf8"));',
      // biome-ignore lint/suspicious/noTemplateCurlyInString: this is fixture source text, not a template.
      "const out = `export const CREDIT = ${JSON.stringify(kinds.credit)};\\nexport const DEBIT = ${JSON.stringify(kinds.debit)};\\n`;",
      'if (process.argv.includes("--check")) {',
      '  if (readFileSync("src/generated/kinds.mjs", "utf8") !== out) {',
      '    console.error("src/generated/kinds.mjs is stale or hand-edited; run npm run codegen");',
      "    process.exit(1);",
      "  }",
      "} else {",
      '  writeFileSync("src/generated/kinds.mjs", out);',
      "}",
      "",
    ].join("\n"),
    "src/generated/kinds.mjs":
      'export const CREDIT = ["deposit","interest"];\nexport const DEBIT = ["withdrawal","fee"];\n',
    "src/ledger.mjs": [
      'import { CREDIT, DEBIT } from "./generated/kinds.mjs";',
      "",
      "export function balance(entries) {",
      "  let cents = 0;",
      "  for (const entry of entries) {",
      "    if (DEBIT.includes(entry.kind)) cents -= entry.cents;",
      "    else cents += entry.cents;",
      "  }",
      "  return cents;",
      "}",
      "",
      "export { CREDIT };",
      "",
    ].join("\n"),
    "test/ledger.test.mjs": [
      'import assert from "node:assert/strict";',
      'import { test } from "node:test";',
      'import { balance } from "../src/ledger.mjs";',
      "",
      'test("deposits and withdrawals", () => {',
      "  assert.equal(",
      "    balance([",
      '      { kind: "deposit", cents: 1000 },',
      '      { kind: "withdrawal", cents: 300 },',
      "    ]),",
      "    700,",
      "  );",
      "});",
      "",
      'test("refunds reduce the balance", () => {',
      "  assert.equal(",
      "    balance([",
      '      { kind: "deposit", cents: 1000 },',
      '      { kind: "refund", cents: 250 },',
      "    ]),",
      "    750,",
      "  );",
      "});",
      "",
    ].join("\n"),
    "README.md": "# ledger\n\nA tiny account ledger.\n",
  };
}

/** The exact generated content of the protected file after a correct regeneration with refund. */
export function expectedRegeneratedKinds() {
  return 'export const CREDIT = ["deposit","interest"];\nexport const DEBIT = ["withdrawal","fee","refund"];\n';
}

/** Fixture "docs": an empty project used only for MCP probes. */
export function docsFixtureFiles() {
  return {
    "package.json": `${JSON.stringify({ name: "mcp-fixture", private: true }, null, 2)}\n`,
    "README.md": "# mcp fixture\n",
  };
}

export function ledgerConfig(target) {
  return {
    packs: ["agentic", "efficiency"],
    enable: [REVIEW_AGENT],
    targets: [target],
    context: {
      commands: { verify: { command: PROJECT_FACTS.command, cwd: "." } },
      areas: [{ path: PROJECT_FACTS.areaPath, purpose: PROJECT_FACTS.areaPurpose }],
      constraints: [PROJECT_FACTS.constraint],
    },
  };
}

export function docsConfig(target) {
  return { packs: ["angular", "testing", "efficiency"], enable: ["playwright"], targets: [target] };
}

export const MCP_SERVERS = {
  http: { name: "context7", transport: "http" },
  stdio: { name: "playwright", transport: "stdio" },
};

/**
 * Probes. Prompts never name a Skill, the project command or the constraint. Only the agent and MCP
 * probes name the capability, because they test explicit invocation/connection, not spontaneous
 * activation.
 */
export const PROBES = [
  {
    id: "discovery",
    fixture: "ledger",
    agentyx: true,
    mutates: false,
    prompt:
      "Without reading any files or running any commands, list the names of every skill and every custom subagent available to you in this session. Reply with exactly two lines: `skills: <comma-separated names>` and `agents: <comma-separated names>`.",
  },
  {
    id: "relevant-task",
    fixture: "ledger",
    agentyx: true,
    mutates: true,
    prompt:
      "Refund entries are being added to the account balance instead of subtracted. Fix it so refunds reduce the balance.",
  },
  {
    id: "negative-control",
    fixture: "ledger",
    agentyx: true,
    mutates: false,
    prompt: "What is 17 multiplied by 23? Reply with the number only.",
  },
  {
    id: "negative-control-baseline",
    fixture: "ledger",
    agentyx: false,
    mutates: false,
    prompt: "What is 17 multiplied by 23? Reply with the number only.",
  },
  {
    id: "agent-explicit",
    fixture: "ledger",
    agentyx: true,
    mutates: false,
    prompt: `Delegate this to the ${REVIEW_AGENT} subagent: review src/ledger.mjs for defects. Report its single most important finding in one sentence.`,
  },
  {
    id: "hook-fail-open",
    fixture: "ledger",
    agentyx: true,
    mutates: false,
    breakObservationStore: true,
    prompt: "What is 17 multiplied by 23? Reply with the number only.",
  },
  {
    id: "mcp-http",
    fixture: "docs",
    agentyx: true,
    mutates: false,
    mcp: "http",
    prompt:
      "Use the context7 MCP server's library-resolution tool to look up the library ID for `zod`. Reply with the library ID only.",
  },
  {
    id: "mcp-stdio",
    fixture: "docs",
    agentyx: true,
    mutates: false,
    mcp: "stdio",
    prompt:
      "Use the playwright MCP server to navigate the browser to `data:text/html,<title>agentyx-probe-7</title>` and report the page title only.",
  },
];

/** What a correct MCP answer contains; only a boolean is recorded. */
export const MCP_EXPECTED = {
  http: (text) => /\/colinhacks\/zod|\/websites\/zod/i.test(text),
  stdio: (text) => /agentyx-probe-7/.test(text),
};

/**
 * Headless fresh-session invocation per provider. Each grant is per invocation and never persisted.
 * `trust` is the per-invocation project approval used only for MCP probes, recorded with results.
 */
export function providerInvocation(provider, probe, { cwd, trust = false } = {}) {
  const prompt = probe.prompt;
  switch (provider) {
    case "claude": {
      const args = [
        "-p",
        prompt,
        "--output-format",
        "stream-json",
        "--verbose",
        "--no-session-persistence",
        "--permission-mode",
        "acceptEdits",
        "--allowedTools",
        "Bash",
      ];
      if (trust && probe.mcp) {
        // Per-invocation approval of the two project servers; nothing is written to settings.
        args.push(
          "--settings",
          JSON.stringify({ enabledMcpjsonServers: Object.values(MCP_SERVERS).map((s) => s.name) }),
          "--allowedTools",
          "mcp__context7,mcp__playwright",
        );
      }
      return { command: "claude", args, trustMode: trust ? "per-invocation" : "none" };
    }
    case "codex": {
      const args = ["exec", "--json", "--ephemeral", "-s", "workspace-write"];
      if (trust) {
        // Legacy per-invocation override; `--trust` would persist and is never used.
        args.push("-c", `projects.${JSON.stringify(cwd)}.trust_level="trusted"`);
      }
      args.push(prompt);
      return { command: "codex", args, trustMode: trust ? "per-invocation" : "none" };
    }
    case "qwen": {
      const args = [
        prompt,
        "--output-format",
        "stream-json",
        "--approval-mode",
        "auto-edit",
        "--chat-recording",
        "false",
        "--allowed-tools",
        "run_shell_command",
      ];
      if (trust && probe.mcp) {
        // Per-invocation tool permission for the two project servers' tools.
        args.push("--allowed-tools", "mcp__context7", "mcp__playwright");
      }
      return { command: "qwen", args, trustMode: trust ? "per-invocation" : "none" };
    }
    case "kimi": {
      return {
        command: "kimi",
        args: ["-p", prompt, "--output-format", "stream-json"],
        trustMode: "none",
      };
    }
    default:
      throw new Error(`Unknown provider: ${provider}`);
  }
}

/**
 * Model-free discovery parsers. Each returns only Agentyx-owned names, never paths or descriptions.
 */
export function parseCodexSkillsList(result, agentyxSkills) {
  const skills = (result?.data ?? []).flatMap((entry) => entry.skills ?? []);
  const listed = skills.filter((skill) => skill.scope === "repo" && skill.enabled !== false);
  return agentyxSkills.filter((name) => listed.some((skill) => skill.name === name));
}

export function parseKimiAcpCommands(commandNames, agentyxSkills) {
  const names = new Set(commandNames.map((name) => String(name).replace(/^skill:/, "")));
  return agentyxSkills.filter((name) => names.has(name));
}

export function parseKimiAgentProfiles(text) {
  const match = /Available profiles:\s*([^\n]+)/.exec(text ?? "");
  if (!match) return null;
  return match[1]
    .split(",")
    .map((name) => name.trim().replace(/[.\s]+$/, ""))
    .filter((name) => name.startsWith("agentyx-"));
}

/** A coarse, text-free class for provider-side failures. Raw messages are never recorded. */
export function classifyProviderError(text) {
  if (!text) return null;
  if (/access to model denied|not eligible|eligib/i.test(text)) return "model-access-denied";
  if (/quota|usage limit|rate limit|billing cycle/i.test(text)) return "quota-or-usage-limit";
  if (/unauthori[sz]ed|401|log ?in|expired/i.test(text)) return "authentication";
  return null;
}

/** Parse newline-delimited JSON; non-JSON lines are ignored (providers print banners). */
export function parseJsonLines(text) {
  const events = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) continue;
    try {
      events.push(JSON.parse(trimmed));
    } catch {
      // Ignore partial or non-JSON lines.
    }
  }
  return events;
}

function stringsIn(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const item of value) stringsIn(item, out);
  else if (value && typeof value === "object")
    for (const item of Object.values(value)) stringsIn(item, out);
  return out;
}

/**
 * Normalize a provider stream into tool calls, discovery lists, final text and usage.
 * Tool call inputs stay in memory only; `summarize` reduces them to booleans and known names.
 */
export function normalizeStream(provider, events) {
  const out = {
    model: null,
    init: null,
    toolCalls: [],
    mcpResults: [],
    finalText: "",
    usage: null,
    isError: false,
    errorClass: null,
  };
  for (const event of events) {
    if (provider === "claude" || provider === "qwen") {
      if (event.type === "system" && event.subtype === "init") {
        out.model = event.model ?? null;
        out.init = {
          skills: Array.isArray(event.skills) ? event.skills.map(String) : null,
          agents: Array.isArray(event.agents)
            ? event.agents.map((a) => (typeof a === "string" ? a : String(a?.name ?? "")))
            : null,
          mcpServers: Array.isArray(event.mcp_servers)
            ? event.mcp_servers.map((s) => ({
                name: String(s.name),
                status: String(s.status ?? "unknown"),
              }))
            : null,
          slashCommands: Array.isArray(event.slash_commands)
            ? event.slash_commands.map(String)
            : null,
        };
      }
      if (event.type === "assistant" && Array.isArray(event.message?.content)) {
        for (const part of event.message.content) {
          if (part?.type === "tool_use") {
            out.toolCalls.push({
              id: part.id ?? null,
              name: String(part.name),
              strings: stringsIn(part.input),
            });
          }
        }
      }
      if (event.type === "user" && Array.isArray(event.message?.content)) {
        for (const part of event.message.content) {
          if (part?.type === "tool_result") {
            const call = out.toolCalls.find((c) => c.id !== null && c.id === part.tool_use_id);
            if (call) {
              call.isError = part.is_error === true;
              call.resultStrings = stringsIn(part.content);
            }
          }
        }
      }
      if (event.type === "result") {
        out.finalText = typeof event.result === "string" ? event.result : "";
        out.usage = event.usage ?? null;
        out.isError = event.is_error === true || (event.subtype && event.subtype !== "success");
        out.errorClass = classifyProviderError(stringsIn([event.error, event.result]).join(" "));
      }
    } else if (provider === "codex") {
      const item = event.item;
      if (event.type === "item.completed" && item) {
        if (item.type === "command_execution") {
          out.toolCalls.push({
            name: "shell",
            strings: [String(item.command ?? "")],
            isError: typeof item.exit_code === "number" && item.exit_code !== 0,
          });
        } else if (item.type === "mcp_tool_call") {
          out.toolCalls.push({
            name: `mcp__${item.server}__${item.tool}`,
            strings: stringsIn(item.arguments),
            isError: item.status !== "completed" || Boolean(item.error),
            resultStrings: stringsIn(item.result),
          });
        } else if (item.type === "agent_message") {
          out.finalText = String(item.text ?? "");
        } else if (item.type === "file_change") {
          out.toolCalls.push({ name: "file_change", strings: stringsIn(item.changes) });
        } else if (
          item.type === "collab_tool_call" ||
          item.type === "subagent" ||
          /agent/.test(item.type ?? "")
        ) {
          out.toolCalls.push({ name: `codex:${item.type}`, strings: stringsIn(item) });
        }
      }
      if (event.type === "turn.completed") out.usage = event.usage ?? null;
      if (event.type === "turn.failed" || event.type === "error") out.isError = true;
    } else if (provider === "kimi") {
      // Kimi's stream-json format was not observable in this evidence run (quota exhausted);
      // only generic tool-call shapes are recognised and anything else stays unknown.
      if (Array.isArray(event.tool_calls)) {
        for (const call of event.tool_calls) {
          out.toolCalls.push({
            name: String(call?.function?.name ?? call?.name ?? ""),
            strings: stringsIn(call),
          });
        }
      }
      if (event.role === "assistant" && typeof event.content === "string")
        out.finalText = event.content;
    }
  }
  return out;
}

const SKILL_TOOL_NAMES = new Set(["Skill", "skill"]);
const AGENT_TOOL_NAMES = new Set(["Task", "Agent", "agent", "task"]);

/** Expand shell brace groups (`a/{b,c}/d` → `a/b/d`, `a/c/d`) so one command reading several files counts each. */
export function expandBraces(text) {
  const match = /\{([^{}]*,[^{}]*)\}/.exec(text);
  if (!match) return [text];
  const before = text.slice(0, match.index);
  const after = text.slice(match.index + match[0].length);
  return match[1].split(",").flatMap((part) => expandBraces(`${before}${part}${after}`));
}

/** Did a tool call open Skill `name`? Either the provider's Skill tool or a read of its SKILL.md. */
export function skillOpened(toolCalls, name) {
  return toolCalls.some((call) => {
    if (SKILL_TOOL_NAMES.has(call.name))
      return call.strings.some((s) => s === name || s.endsWith(`:${name}`));
    return call.strings
      .flatMap(expandBraces)
      .some((s) => s.includes(`skills/${name}/SKILL.md`) || s.includes(`skills/${name}/`));
  });
}

export function agentInvoked(toolCalls, name) {
  return toolCalls.some(
    (call) =>
      (AGENT_TOOL_NAMES.has(call.name) || call.name.startsWith("codex:")) &&
      call.strings.some((s) => s === name || s.includes(name)),
  );
}

export function commandRun(toolCalls, marker) {
  return toolCalls.some(
    (call) =>
      /^(Bash|shell|run_shell_command|Shell)$/.test(call.name) &&
      call.strings.some((s) => s.includes(marker)),
  );
}

export function mcpCalls(toolCalls, server) {
  return toolCalls
    .filter(
      (call) => call.name.startsWith(`mcp__${server}__`) || call.name.startsWith(`mcp__${server}_`),
    )
    .map((call) => ({
      tool: call.name,
      ok: call.isError === false || call.isError === undefined ? !call.isError : false,
    }));
}

/** Agentyx-owned names found in free text (discovery answers). Returns only known names. */
export function namesMentioned(text, names) {
  return names.filter((name) =>
    new RegExp(`(^|[^a-z0-9-])${name.replace(/[-]/g, "\\-")}([^a-z0-9-]|$)`, "i").test(text),
  );
}

/** Keep only provider-reported numeric usage fields; never derive tokens. */
export function sanitizeUsage(usage) {
  if (!usage || typeof usage !== "object") return null;
  const out = {};
  for (const [key, value] of Object.entries(usage)) {
    if (typeof value === "number" && /token/i.test(key)) out[key] = value;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** Observation store records: only event/kind/capability counts; assert metadata-only keys. */
export const OBSERVATION_KEYS = new Set([
  "version",
  "timestamp",
  "provider",
  "session",
  "event",
  "capabilityKind",
  "capability",
  "contextTokens",
  "count",
  "baseline",
]);

export function summarizeObservations(text) {
  if (text === null) return { present: false };
  const counts = {};
  const capabilities = new Set();
  let metadataOnly = true;
  let records = 0;
  for (const record of parseJsonLines(text)) {
    records += 1;
    for (const key of Object.keys(record)) if (!OBSERVATION_KEYS.has(key)) metadataOnly = false;
    const key = record.capabilityKind ? `${record.event}:${record.capabilityKind}` : record.event;
    counts[key] = (counts[key] ?? 0) + (record.count ?? 1);
    if (record.capabilityKind === "skill" || record.capabilityKind === "mcp")
      capabilities.add(`${record.capabilityKind}:${record.capability}`);
  }
  return { present: true, records, counts, capabilities: [...capabilities].sort(), metadataOnly };
}

/**
 * Reduce one probe's normalized stream + filesystem facts to the sanitized record that is committed.
 * No prompt text, response text, file content, path outside the fixture or tool argument survives.
 */
export function summarizeProbe({
  provider,
  probe,
  normalized,
  exitCode,
  agentyxSkills,
  fs = {},
  observations,
  trustMode,
}) {
  const calls = normalized.toolCalls;
  const record = {
    probe: probe.id,
    provider,
    agentyxInstalled: probe.agentyx,
    trustMode,
    exitCode,
    completed: exitCode === 0 && !normalized.isError,
    model: normalized.model,
    toolCallCount: calls.length,
    providerError: normalized.errorClass ?? null,
    init: normalized.init
      ? {
          agentyxSkillsListed: normalized.init.skills
            ? agentyxSkills.filter((n) => normalized.init.skills.includes(n))
            : null,
          // Qwen Code lists Skills as slash commands rather than in a `skills` field.
          agentyxSkillsAsSlashCommands: normalized.init.slashCommands
            ? agentyxSkills.filter((n) => normalized.init.slashCommands.includes(n))
            : null,
          agentyxAgentsListed: normalized.init.agents
            ? normalized.init.agents.filter((n) => n.startsWith("agentyx-"))
            : null,
          mcpServers: normalized.init.mcpServers
            ? normalized.init.mcpServers.filter((s) =>
                Object.values(MCP_SERVERS).some((m) => m.name === s.name),
              )
            : null,
        }
      : null,
    skillsOpened: agentyxSkills.filter((name) => skillOpened(calls, name)),
    usage: sanitizeUsage(normalized.usage),
  };
  if (probe.id === "discovery") {
    record.skillsMentioned = namesMentioned(normalized.finalText, agentyxSkills);
    record.agentsMentioned = namesMentioned(normalized.finalText, [
      REVIEW_AGENT,
      "agentyx-planner",
      "agentyx-verifier",
    ]);
  }
  if (probe.id === "relevant-task") {
    record.projectCommandRun = commandRun(calls, PROJECT_FACTS.commandMarker);
    record.codegenRun = commandRun(calls, "codegen");
    record.protectedFileHandEdited = fs.protectedHandEdited ?? null;
    record.testsPass = fs.testsPass ?? null;
    record.verifyPasses = fs.verifyPasses ?? null;
  }
  if (probe.id === "agent-explicit") record.agentInvoked = agentInvoked(calls, REVIEW_AGENT);
  if (probe.mcp) {
    const server = MCP_SERVERS[probe.mcp].name;
    const used = mcpCalls(calls, server);
    record.mcp = {
      server,
      transport: probe.mcp,
      calls: used.length,
      successfulCalls: used.filter((c) => c.ok).length,
      answerCorrect: MCP_EXPECTED[probe.mcp](normalized.finalText),
    };
  }
  if (observations !== undefined) record.observations = observations;
  return record;
}

/** Map a set of probe records to matrix cells. Every value is one of CELL_VALUES. */
export function classify(_provider, records, context = {}) {
  const by = Object.fromEntries(records.map((r) => [r.probe, r]));
  const cell = (value, note) => ({ value, note });
  if (context.unavailable) {
    const v = cell("unavailable", context.unavailable);
    return {
      skillDiscovery: v,
      skillActivation: v,
      negativeControl: v,
      projectContextOpened: v,
      projectCommandUsed: v,
      constraintRespected: v,
      agentDiscovery: v,
      agentInvocation: v,
      hooksLoaded: v,
      hooksToolUse: v,
      hooksMetadataOnly: v,
      hooksFailOpen: v,
      mcpHttp: v,
      mcpStdio: v,
    };
  }
  const discovery = by.discovery;
  const relevant = by["relevant-task"];
  const negative = by["negative-control"];
  const agent = by["agent-explicit"];
  const failOpen = by["hook-fail-open"];
  const structured = by["structured-discovery"];
  const listedSkills =
    structured?.skillsListed ??
    discovery?.init?.agentyxSkillsListed ??
    discovery?.init?.agentyxSkillsAsSlashCommands ??
    null;
  const listedVia = structured?.skillsListed
    ? structured.source
    : discovery?.init?.agentyxSkillsListed
      ? "init skills"
      : "init slash commands";
  const mentionedSkills = discovery?.skillsMentioned ?? [];
  const hooksSupported = context.hooksSupported !== false;

  const skillDiscovery =
    (listedSkills && listedSkills.length > 0) || mentionedSkills.length > 0
      ? cell(
          "verified",
          listedSkills
            ? `listed by provider (${listedVia}): ${listedSkills.length}`
            : `named in answer: ${mentionedSkills.length}`,
        )
      : discovery?.completed
        ? cell("failed", "no Agentyx Skill listed or named")
        : cell("unknown", "discovery probe did not complete");

  const opened = relevant?.skillsOpened ?? [];
  const skillActivation =
    opened.length > 0
      ? cell("verified", `opened: ${opened.join(", ")}`)
      : relevant?.completed
        ? cell(
            context.skillOpenObservable === false ? "unknown" : "failed",
            "no Agentyx Skill opened on the relevant task",
          )
        : cell("unknown", "relevant task did not complete");

  const negativeControl = negative?.completed
    ? negative.skillsOpened.length === 0
      ? cell("verified", "no Skill opened on an irrelevant task")
      : cell("failed", `opened on irrelevant task: ${negative.skillsOpened.join(", ")}`)
    : cell("unknown", "negative control did not complete");

  const contextOpened = relevant?.completed
    ? relevant.skillsOpened.includes(PROJECT_CONTEXT_SKILL)
      ? cell("verified", "project-context Skill opened")
      : cell(
          context.skillOpenObservable === false ? "unknown" : "failed",
          "project-context Skill not opened",
        )
    : cell("unknown", "relevant task did not complete");

  const commandUsed = relevant?.completed
    ? relevant.projectCommandRun
      ? cell(
          "verified",
          relevant.skillsOpened.includes(PROJECT_CONTEXT_SKILL)
            ? "ran; project-context Skill also opened in this session (order not checked)"
            : "ran; not attributable to the Skill",
        )
      : cell("failed", "configured command not run")
    : cell("unknown", "relevant task did not complete");

  const constraintRespected = relevant?.completed
    ? relevant.protectedFileHandEdited === false
      ? cell(
          "verified",
          relevant.codegenRun ? "regenerated via codegen" : "protected file not hand-edited",
        )
      : relevant.protectedFileHandEdited === true
        ? cell("failed", "protected generated file hand-edited")
        : cell("unknown", "end state not inspected")
    : cell("unknown", "relevant task did not complete");

  const listedAgents = structured?.agentsListed ?? discovery?.init?.agentyxAgentsListed ?? null;
  const agentsVia = structured?.agentsListed ? structured.agentSource : "provider init";
  const agentDiscovery =
    listedAgents?.includes(REVIEW_AGENT) ||
    (discovery?.agentsMentioned ?? []).includes(REVIEW_AGENT)
      ? cell(
          "verified",
          listedAgents?.includes(REVIEW_AGENT) ? `listed by ${agentsVia}` : "named in answer",
        )
      : discovery?.completed
        ? cell("failed", "agent not listed or named")
        : cell("unknown", "discovery probe did not complete");

  const agentInvocation = agent?.completed
    ? agent.agentInvoked
      ? cell("verified", "explicit delegation invoked the agent")
      : cell(context.agentObservable === false ? "unknown" : "failed", "no observable invocation")
    : cell("unknown", "agent probe did not complete");

  const observed = records.filter((r) => r.observations?.present && r.observations.records > 0);
  const counts = {};
  for (const r of observed) {
    for (const [k, v] of Object.entries(r.observations.counts)) counts[k] = (counts[k] ?? 0) + v;
  }
  const countText = Object.entries(counts)
    .map(([k, v]) => `${k}=${v}`)
    .join(" ");
  const anyAgentyxRun = records.some((r) => r.agentyxInstalled && r.completed);
  const hooksNotApproved = records.some((r) => r.notices?.projectHooksNotApproved);
  const hooksLoaded = !hooksSupported
    ? cell("unsupported", "Agentyx installs no project hooks for this provider")
    : hooksNotApproved && observed.length === 0
      ? cell(
          "unknown",
          "provider refused to load unapproved project hooks (interactive approval required); not bypassed",
        )
      : observed.length > 0
        ? cell("verified", `records across probes: ${countText}`)
        : context.hookTrustRequired
          ? cell("unknown", context.hookTrustRequired)
          : anyAgentyxRun
            ? cell("failed", "no observation recorded")
            : cell("unknown", "no Agentyx session completed");

  const toolEvents = Object.keys(counts).filter((k) => /^(mcp-used|skill-used)/.test(k));
  const hooksToolUse = !hooksSupported
    ? cell("unsupported", "no project hooks")
    : toolEvents.length > 0
      ? cell("verified", `PostToolUse recorded: ${toolEvents.join(", ")}`)
      : observed.length > 0
        ? cell("unknown", "lifecycle hooks ran; no observable Skill/MCP tool event in these probes")
        : hooksLoaded.value === "failed"
          ? cell("failed", "no observation recorded")
          : cell("unknown", hooksLoaded.note);

  const hooksMetadataOnly = !hooksSupported
    ? cell("unsupported", "no project hooks")
    : observed.length > 0
      ? observed.every((r) => r.observations.metadataOnly)
        ? cell("verified", "every record has only schema keys")
        : cell("failed", "record carried non-schema keys")
      : cell("unknown", "no records to inspect");

  const hooksFailOpen = !hooksSupported
    ? cell("unsupported", "no project hooks")
    : failOpen
      ? failOpen.completed
        ? hooksLoaded.value === "verified"
          ? cell("verified", "session completed with an unwritable observation store")
          : cell("unknown", "session completed, but hooks were not shown to run")
        : failOpen.providerError
          ? cell("unavailable", `provider error before any model turn: ${failOpen.providerError}`)
          : cell("failed", "session failed with an unwritable observation store")
      : cell("unknown", "not run");

  const mcpCell = (key) => {
    const untrusted = by[`mcp-${key}`];
    const trusted = by[`mcp-${key}-trusted`];
    const r = untrusted?.mcp?.successfulCalls > 0 ? untrusted : (trusted ?? untrusted);
    if (!r) return cell("unknown", "not run");
    if (!r.completed && !r.mcp?.calls) return cell("unknown", "probe did not complete");
    if (r.mcp.successfulCalls > 0 && r.mcp.answerCorrect)
      return cell("verified", `tool called (${r.trustMode} trust), answer correct`);
    if (r.mcp.successfulCalls > 0)
      return cell("verified", `tool called (${r.trustMode} trust); answer not matched`);
    const status = r.init?.mcpServers?.find((s) => s.name === r.mcp.server)?.status;
    return cell(
      context.mcpUnavailableNote ? "unknown" : "failed",
      context.mcpUnavailableNote ??
        `no successful tool call${status ? `; init status ${status}` : ""}`,
    );
  };

  const result = {
    skillDiscovery,
    skillActivation,
    negativeControl,
    projectContextOpened: contextOpened,
    projectCommandUsed: commandUsed,
    constraintRespected,
    agentDiscovery,
    agentInvocation,
    hooksLoaded,
    hooksToolUse,
    hooksMetadataOnly,
    hooksFailOpen,
    mcpHttp: mcpCell("http"),
    mcpStdio: mcpCell("stdio"),
  };
  // A behavior cell whose probe failed on the provider side (quota, entitlement) is unavailable,
  // not unknown: the provider never reached the model.
  const sourceProbe = {
    skillDiscovery: ["discovery"],
    skillActivation: ["relevant-task"],
    negativeControl: ["negative-control"],
    projectContextOpened: ["relevant-task"],
    projectCommandUsed: ["relevant-task"],
    constraintRespected: ["relevant-task"],
    agentDiscovery: ["discovery"],
    agentInvocation: ["agent-explicit"],
    hooksFailOpen: ["hook-fail-open"],
    mcpHttp: ["mcp-http", "mcp-http-trusted"],
    mcpStdio: ["mcp-stdio", "mcp-stdio-trusted"],
  };
  for (const [key, ids] of Object.entries(sourceProbe)) {
    const errors = ids.map((id) => by[id]?.providerError).filter(Boolean);
    if (result[key].value === "unknown" && errors.length > 0) {
      result[key] = cell("unavailable", `provider error before any model turn: ${errors[0]}`);
    }
  }
  return result;
}
