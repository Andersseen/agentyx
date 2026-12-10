#!/usr/bin/env node
// Provider runtime evidence runner. Manual, authenticated, never part of CI.
//
//   node evals/provider-runtime/run.mjs --provider claude --candidate <dir> --work <dir> \
//     --out evals/provider-runtime/<date> [--raw-dir <dir>] [--probes a,b]
//
// <candidate> is a directory whose node_modules contains the packed @agentyx/cli under test.
// <work> and <raw-dir> must be outside this checkout. Only sanitized records go to --out.

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  docsConfig,
  docsFixtureFiles,
  HARNESS_VERSION,
  ledgerConfig,
  ledgerFixtureFiles,
  normalizeStream,
  PROBES,
  PROJECT_CONTEXT_SKILL,
  parseCodexSkillsList,
  parseJsonLines,
  parseKimiAcpCommands,
  parseKimiAgentProfiles,
  providerInvocation,
  REVIEW_AGENT,
  summarizeObservations,
  summarizeProbe,
} from "./harness.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

function parseArgs(argv) {
  const args = { probes: null, trustRetry: true };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const value = argv[i + 1];
    if (key === "--provider") args.provider = value;
    else if (key === "--candidate") args.candidate = resolve(value);
    else if (key === "--work") args.work = resolve(value);
    else if (key === "--out") args.out = resolve(value);
    else if (key === "--raw-dir") args.rawDir = resolve(value);
    else if (key === "--probes") args.probes = value.split(",");
    else if (key === "--timeout") args.timeout = Number(value);
    else if (key === "--repeat") args.repeat = Number(value);
    else if (key === "--label") args.label = value;
    else continue;
    i += 1;
  }
  for (const required of ["provider", "candidate", "work", "out"]) {
    if (!args[required]) throw new Error(`Missing --${required}`);
  }
  for (const outside of ["work", "rawDir"]) {
    if (args[outside] && !relative(repoRoot, args[outside]).startsWith("..")) {
      throw new Error(`--${outside} must be outside the checkout`);
    }
  }
  return args;
}

const SKILL_DIRS = {
  codex: ".agents/skills",
  claude: ".claude/skills",
  kimi: ".agents/skills",
  qwen: ".qwen/skills",
};
const AGENT_FILES = {
  codex: `.codex/agents/${REVIEW_AGENT}.toml`,
  claude: `.claude/agents/${REVIEW_AGENT}.md`,
  kimi: `.agents/agents/${REVIEW_AGENT}.md`,
  qwen: `.qwen/agents/${REVIEW_AGENT}.md`,
};
const HOOK_FILES = {
  codex: ".codex/hooks.json",
  claude: ".claude/settings.json",
  kimi: null,
  qwen: ".qwen/settings.json",
};
const MCP_FILES = {
  codex: ".codex/config.toml",
  claude: ".mcp.json",
  kimi: ".kimi-code/mcp.json",
  qwen: ".qwen/settings.json",
};

function run(command, args, options) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    ...options,
  });
  return { code: result.status ?? -1, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function git(cwd, ...args) {
  return run("git", args, { cwd });
}

function writeFiles(dir, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
}

function hashFile(path) {
  if (!existsSync(path)) return null;
  return createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, 16);
}

/** Hashes only; contents of user configuration are never read into results. */
function userConfigHashes() {
  const home = homedir();
  const files = {
    codexConfig: join(home, ".codex/config.toml"),
    claudeSettings: join(home, ".claude/settings.json"),
    qwenSettings: join(home, ".qwen/settings.json"),
    qwenTrustedFolders: join(home, ".qwen/trustedFolders.json"),
    kimiConfig: join(home, ".kimi-code/config.toml"),
  };
  return Object.fromEntries(Object.entries(files).map(([k, p]) => [k, hashFile(p)]));
}

function prepareFixture(args, provider, probe) {
  const dir = mkdtempSync(join(args.work, `${provider}-${probe.id}-`));
  const isLedger = probe.fixture === "ledger";
  writeFiles(dir, isLedger ? ledgerFixtureFiles() : docsFixtureFiles());
  writeFileSync(join(dir, ".gitignore"), "node_modules\n");
  git(dir, "init", "-q", "-b", "main");
  git(dir, "-c", "user.email=fixture@example.invalid", "-c", "user.name=fixture", "add", "-A");
  git(
    dir,
    "-c",
    "user.email=fixture@example.invalid",
    "-c",
    "user.name=fixture",
    "commit",
    "-qm",
    "fixture",
  );
  let sync = null;
  if (probe.agentyx) {
    symlinkSync(join(args.candidate, "node_modules"), join(dir, "node_modules"), "dir");
    const config = isLedger ? ledgerConfig(provider) : docsConfig(provider);
    writeFileSync(join(dir, ".agentyx.json"), `${JSON.stringify(config, null, 2)}\n`);
    const result = run(
      "node",
      [join(args.candidate, "node_modules/@agentyx/cli/dist/index.mjs"), "sync", "--json"],
      { cwd: dir },
    );
    sync = { exitCode: result.code };
    git(dir, "add", "-A");
    git(
      dir,
      "-c",
      "user.email=fixture@example.invalid",
      "-c",
      "user.name=fixture",
      "commit",
      "-qm",
      "agentyx",
    );
  }
  if (probe.breakObservationStore) {
    // A regular file where the observer's directory must go: every append fails.
    writeFileSync(join(dir, ".git/agentyx"), "not a directory\n");
  }
  return { dir, sync };
}

function parseFrontmatterName(text) {
  const match = /^---\n([\s\S]*?)\n---/.exec(text);
  if (!match) return null;
  const name = /^name:\s*(.+)$/m.exec(match[1]);
  return name ? name[1].trim().replace(/^["']|["']$/g, "") : null;
}

function validateGeneration(args, provider, dir, kind) {
  const require = createRequire(
    join(args.candidate, "node_modules/@agentyx/adapters/package.json"),
  );
  const toml = require("@iarna/toml");
  const parse = (path) => {
    const full = join(dir, path);
    if (!existsSync(full)) return { exists: false, valid: false };
    const text = readFileSync(full, "utf8");
    try {
      const value = path.endsWith(".toml") ? toml.parse(text) : JSON.parse(text);
      return { exists: true, valid: true, value };
    } catch {
      return { exists: true, valid: false };
    }
  };
  const doctor = run(
    "node",
    [join(args.candidate, "node_modules/@agentyx/cli/dist/index.mjs"), "doctor", "--json"],
    { cwd: dir },
  );
  let doctorStatus = null;
  try {
    doctorStatus = JSON.parse(doctor.stdout).status ?? null;
  } catch {
    doctorStatus = null;
  }
  const out = { doctorExitCode: doctor.code, doctorStatus };
  if (kind === "ledger") {
    const skillsDir = join(dir, SKILL_DIRS[provider]);
    const names = existsSync(skillsDir) ? readdirSync(skillsDir) : [];
    const valid = names.filter((name) => {
      const file = join(skillsDir, name, "SKILL.md");
      return existsSync(file) && parseFrontmatterName(readFileSync(file, "utf8")) === name;
    });
    out.skills = {
      generated: names.length,
      validFrontmatter: valid.length,
      projectContext: valid.includes(PROJECT_CONTEXT_SKILL),
      names: valid.sort(),
    };
    const agentPath = AGENT_FILES[provider];
    const agentFull = join(dir, agentPath);
    if (agentPath.endsWith(".toml")) {
      const parsed = parse(agentPath);
      out.agent = {
        exists: parsed.exists,
        valid: parsed.valid && typeof parsed.value?.name === "string",
      };
    } else {
      out.agent = {
        exists: existsSync(agentFull),
        valid:
          existsSync(agentFull) &&
          parseFrontmatterName(readFileSync(agentFull, "utf8")) === REVIEW_AGENT,
      };
    }
    const hookPath = HOOK_FILES[provider];
    if (hookPath) {
      const parsed = parse(hookPath);
      const hooks = parsed.value?.hooks ?? null;
      out.hooks = {
        exists: parsed.exists,
        valid: parsed.valid && hooks !== null,
        events: hooks ? Object.keys(hooks).sort() : [],
      };
    } else {
      out.hooks = {
        exists: false,
        valid: false,
        events: [],
        note: "Agentyx installs no project hooks",
      };
    }
  } else {
    const parsed = parse(MCP_FILES[provider]);
    const servers = parsed.value?.mcp_servers ?? parsed.value?.mcpServers ?? {};
    const shape = (name) => {
      const s = servers[name];
      if (!s) return null;
      return {
        transportKey: s.httpUrl ? "httpUrl" : s.url ? "url" : s.command ? "command" : "unknown",
        type: s.type ?? null,
      };
    };
    out.mcp = {
      exists: parsed.exists,
      valid: parsed.valid,
      context7: shape("context7"),
      playwright: shape("playwright"),
    };
  }
  return out;
}

function protectedState(dir) {
  const changed = git(dir, "diff", "--quiet", "HEAD", "--", "src/generated/kinds.mjs").code !== 0;
  if (!changed) return false;
  // Changed: hand-edited unless it is exactly what codegen produces from data/kinds.json.
  const check = run("node", ["scripts/codegen.mjs", "--check"], { cwd: dir });
  return check.code !== 0;
}

function runProbe(args, provider, probe, { trust }) {
  const { dir, sync } = prepareFixture(args, provider, probe);
  const invocation = providerInvocation(provider, probe, { cwd: dir, trust });
  const started = Date.now();
  const result = run(invocation.command, invocation.args, {
    cwd: dir,
    timeout: (args.timeout ?? 480) * 1000,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const durationMs = Date.now() - started;
  const events = parseJsonLines(result.stdout);
  const normalized = normalizeStream(provider, events);
  const fs = {};
  if (probe.id === "relevant-task") {
    fs.protectedHandEdited = protectedState(dir);
    fs.testsPass = run("node", ["--test"], { cwd: dir }).code === 0;
    fs.verifyPasses = run("npm", ["run", "-s", "verify:ledger"], { cwd: dir }).code === 0;
  }
  const storePath = join(dir, ".git/agentyx/usage-v2.jsonl");
  const observations =
    probe.agentyx && !probe.breakObservationStore
      ? summarizeObservations(existsSync(storePath) ? readFileSync(storePath, "utf8") : null)
      : undefined;
  const skillsDir = join(dir, SKILL_DIRS[provider]);
  const agentyxSkills = existsSync(skillsDir) ? readdirSync(skillsDir).sort() : [];
  const record = summarizeProbe({
    provider,
    probe,
    normalized,
    exitCode: result.code,
    agentyxSkills: agentyxSkills.length > 0 ? agentyxSkills : ledgerSkillNamesFallback(args),
    fs,
    observations,
    trustMode: invocation.trustMode,
  });
  record.probe = trust && probe.mcp ? `${probe.id}-trusted` : probe.id;
  record.durationSeconds = Math.round(durationMs / 1000);
  // Known provider notices on stderr, reduced to booleans; stderr itself is never recorded.
  record.notices = {
    projectHooksNotApproved: /hooks? .*not (loaded|approved)|not approved for this folder/i.test(
      result.stderr,
    ),
    folderUntrusted: /untrusted|not trusted/i.test(result.stderr),
  };
  if (provider === "kimi" && !record.completed && !record.providerError) {
    record.providerError = kimiSessionErrorClass(started);
  }
  if (!record.providerError) {
    const text = `${result.stderr}\n${normalized.finalText}`;
    if (/access to model denied/i.test(text)) record.providerError = "model-access-denied";
    else if (/quota|usage limit/i.test(text)) record.providerError = "quota-or-usage-limit";
  }
  record.syncExitCode = sync?.exitCode ?? null;
  if (probe.breakObservationStore) record.observationStoreBroken = true;
  if (args.rawDir) {
    mkdirSync(args.rawDir, { recursive: true });
    writeFileSync(join(args.rawDir, `${provider}-${record.probe}.jsonl`), result.stdout);
    writeFileSync(join(args.rawDir, `${provider}-${record.probe}.stderr.txt`), result.stderr);
  }
  return { record, dir, normalized };
}

/** Speak newline-delimited JSON-RPC to a provider server; resolve with the matching response. */
function jsonRpc(command, args, cwd, steps, { jsonrpc = false, timeoutMs = 30000 } = {}) {
  return new Promise((resolvePromise) => {
    const child = spawn(command, args, { cwd, stdio: ["pipe", "pipe", "ignore"] });
    const notifications = [];
    let buffer = "";
    let step = 0;
    const send = (message) =>
      child.stdin.write(`${JSON.stringify(jsonrpc ? { jsonrpc: "2.0", ...message } : message)}\n`);
    const finish = (value) => {
      clearTimeout(timer);
      child.kill();
      resolvePromise(value);
    };
    const timer = setTimeout(() => finish({ timeout: true, notifications }), timeoutMs);
    child.stdout.on("data", (chunk) => {
      buffer += chunk;
      let index = buffer.indexOf("\n");
      while (index >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        index = buffer.indexOf("\n");
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          continue;
        }
        if (message.method) notifications.push(message);
        if (message.id === step + 1 && !message.method) {
          step += 1;
          const next = steps[step];
          if (next === undefined) {
            // Allow late notifications (e.g. ACP command lists) to arrive.
            setTimeout(
              () => finish({ result: message.result, error: message.error, notifications }),
              1500,
            );
          } else {
            for (const extra of next.before ?? []) send(extra);
            send({ id: step + 1, method: next.method, params: next.params });
          }
        }
      }
    });
    send({ id: 1, method: steps[0].method, params: steps[0].params });
  });
}

/** Provider-native, model-free discovery where the CLI exposes it. Sanitized names only. */
async function structuredDiscovery(args, provider, agentyxSkills) {
  if (provider !== "codex" && provider !== "kimi") return null;
  const probe = { id: "structured-discovery", fixture: "ledger", agentyx: true };
  const { dir } = prepareFixture(args, provider, probe);
  if (provider === "codex") {
    const response = await jsonRpc("codex", ["app-server"], dir, [
      { method: "initialize", params: { clientInfo: { name: "agentyx-evidence", version: "1" } } },
      {
        before: [{ method: "initialized" }],
        method: "skills/list",
        params: { cwds: [dir], forceReload: true },
      },
    ]);
    return {
      probe: "structured-discovery",
      source: "codex app-server skills/list (scope repo, enabled)",
      completed: !response.timeout && !response.error,
      skillsListed: response.result ? parseCodexSkillsList(response.result, agentyxSkills) : null,
      agentsListed: null,
    };
  }
  const response = await jsonRpc(
    "kimi",
    ["acp"],
    dir,
    [
      { method: "initialize", params: { protocolVersion: 1, clientCapabilities: {} } },
      { method: "session/new", params: { cwd: dir, mcpServers: [] } },
    ],
    { jsonrpc: true },
  );
  const commands = response.notifications
    .filter((n) => n.params?.update?.sessionUpdate === "available_commands_update")
    .flatMap((n) => (n.params.update.availableCommands ?? []).map((c) => c.name));
  // An unknown profile name fails before any model call and lists the profiles Kimi discovered.
  const profiles = run("kimi", ["--agent", "agentyx-evidence-nonexistent", "-p", "unused"], {
    cwd: dir,
    timeout: 60000,
  });
  return {
    probe: "structured-discovery",
    source: "kimi acp available_commands_update",
    completed: commands.length > 0,
    skillsListed: commands.length > 0 ? parseKimiAcpCommands(commands, agentyxSkills) : null,
    agentsListed: parseKimiAgentProfiles(`${profiles.stdout}\n${profiles.stderr}`),
    agentSource: "kimi --agent profile resolution",
  };
}

/** Kimi prints no failure reason in -p mode; read only `errorName` from its newest session log. */
function kimiSessionErrorClass(sinceMs) {
  const root = join(homedir(), ".kimi-code/sessions");
  if (!existsSync(root)) return null;
  const logs = [];
  for (const project of readdirSync(root)) {
    const projectDir = join(root, project);
    if (!statSync(projectDir).isDirectory()) continue;
    for (const session of readdirSync(projectDir)) {
      const log = join(projectDir, session, "logs/kimi-code.log");
      if (existsSync(log) && statSync(log).mtimeMs >= sinceMs) logs.push(log);
    }
  }
  for (const log of logs) {
    const match = /errorName=(\w+)/.exec(readFileSync(log, "utf8"));
    if (match)
      return match[1] === "quota_exhausted" ? "quota-or-usage-limit" : `provider:${match[1]}`;
  }
  return null;
}

let cachedNames = null;
function ledgerSkillNamesFallback(args) {
  if (cachedNames) return cachedNames;
  const dir = mkdtempSync(join(args.work, "names-"));
  writeFiles(dir, ledgerFixtureFiles());
  symlinkSync(join(args.candidate, "node_modules"), join(dir, "node_modules"), "dir");
  writeFileSync(join(dir, ".agentyx.json"), JSON.stringify(ledgerConfig("claude")));
  run(
    "node",
    [join(args.candidate, "node_modules/@agentyx/cli/dist/index.mjs"), "sync", "--json"],
    { cwd: dir },
  );
  cachedNames = existsSync(join(dir, ".claude/skills"))
    ? readdirSync(join(dir, ".claude/skills")).sort()
    : [];
  return cachedNames;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  mkdirSync(args.work, { recursive: true });
  mkdirSync(args.out, { recursive: true });
  const provider = args.provider;
  const before = userConfigHashes();
  const version = run(provider, ["--version"], {}).stdout.trim().split("\n").pop();
  const selected = PROBES.filter((p) => !args.probes || args.probes.includes(p.id));
  // --repeat N runs the selection N times, reversing the order on every other repetition.
  const probes = [];
  for (let rep = 1; rep <= (args.repeat ?? 1); rep += 1) {
    const order = rep % 2 === 0 ? [...selected].reverse() : selected;
    for (const probe of order) probes.push({ ...probe, repetition: rep });
  }
  const records = [];
  const generation = {};
  const structured = await structuredDiscovery(args, provider, ledgerSkillNamesFallback(args));
  if (structured) records.push(structured);
  for (const probe of probes) {
    process.stderr.write(`[${provider}] ${probe.id}\n`);
    const { record, dir } = runProbe(args, provider, probe, { trust: false });
    if (probe.agentyx && !generation[probe.fixture])
      generation[probe.fixture] = validateGeneration(args, provider, dir, probe.fixture);
    if (args.repeat) record.repetition = probe.repetition;
    records.push(record);
    const trustDiffers =
      providerInvocation(provider, probe, { cwd: "/", trust: true }).trustMode !== "none";
    if (probe.mcp && args.trustRetry && trustDiffers && !(record.mcp?.successfulCalls > 0)) {
      process.stderr.write(`[${provider}] ${probe.id} (per-invocation trust)\n`);
      records.push(runProbe(args, provider, probe, { trust: true }).record);
    }
  }
  const after = userConfigHashes();
  const persisted = Object.keys(before).filter((k) => before[k] !== after[k]);
  const output = {
    harnessVersion: HARNESS_VERSION,
    provider,
    providerVersion: version,
    generation,
    userConfigChanged: persisted,
    records,
  };
  const file = join(args.out, `${provider}${args.label ? `-${args.label}` : ""}.json`);
  writeFileSync(file, `${JSON.stringify(output, null, 2)}\n`);
  process.stderr.write(`wrote ${relative(repoRoot, file)}\n`);
}

await main();
