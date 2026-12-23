#!/usr/bin/env node
// Skill relevance runner. Manual, authenticated, spends provider quota, never part of CI.
//
//   node evals/skill-relevance/run.mjs --provider claude --candidate <dir> --work <dir> \
//     --out evals/skill-relevance/results/<date> [--cases id,id] [--kinds overlap,none] \
//     [--packs a,b] [--repeat 3] [--timeout 180]
//
// <candidate> is a directory whose node_modules contains the packed @agentyx/cli under test. <work>
// must be outside this checkout. Records hold names, counts and numeric usage: no prompt answers.

import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  ledgerFixtureFiles,
  normalizeStream,
  PROVIDERS,
  parseJsonLines,
  sanitizeUsage,
} from "../provider-runtime/harness.mjs";
import {
  PROMPT_SUFFIX,
  RELEVANCE_VERSION,
  relevanceCases,
  scoreRun,
  summarizeRuns,
} from "./relevance.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../..");
const SKILL_DIRS = {
  codex: ".agents/skills",
  claude: ".claude/skills",
  kimi: ".agents/skills",
  qwen: ".qwen/skills",
};

/** Read-only invocations: nothing here grants edits, persists trust or bypasses approvals. */
const INVOCATIONS = {
  claude: (prompt) => [
    ...["-p", prompt, "--output-format", "stream-json", "--verbose", "--no-session-persistence"],
    ...["--allowedTools", "Skill,Read,Grep,Glob"],
  ],
  codex: (prompt) => ["exec", "--json", "--ephemeral", "-s", "read-only", prompt],
  qwen: (prompt) => [
    ...[prompt, "--output-format", "stream-json", "--approval-mode", "default"],
    ...["--chat-recording", "false"],
  ],
  kimi: (prompt) => ["-p", prompt, "--output-format", "stream-json"],
};

const { values } = parseArgs({
  options: {
    provider: { type: "string" },
    candidate: { type: "string" },
    work: { type: "string" },
    out: { type: "string" },
    cases: { type: "string" },
    kinds: { type: "string" },
    packs: { type: "string" },
    repeat: { type: "string", default: "1" },
    timeout: { type: "string", default: "180" },
  },
});
for (const name of ["provider", "candidate", "work", "out"])
  if (!values[name]) throw new Error(`Missing --${name}`);
if (!PROVIDERS.includes(values.provider)) throw new Error(`Unknown provider ${values.provider}`);

const provider = values.provider;
const candidate = resolve(values.candidate);
const work = resolve(values.work);
const out = resolve(values.out);
if (!relative(repoRoot, work).startsWith("..")) throw new Error("--work must be outside the repo");

const run = (command, args, options = {}) =>
  spawnSync(command, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options });

mkdirSync(out, { recursive: true });
const outputFile = join(out, `${provider}.json`);
const save = (record) => {
  writeFileSync(
    outputFile,
    `${JSON.stringify({ relevanceVersion: RELEVANCE_VERSION, provider, ...record }, null, 2)}\n`,
  );
  process.stderr.write(`wrote ${outputFile}\n`);
};

const version = run(provider, ["--version"]);
if (version.error) {
  // Recorded, not skipped: an absent provider must not look like a passing one.
  save({ status: "blocked", reason: "provider-cli-not-installed", runs: [], summary: null });
  process.exit(0);
}

const suite = JSON.parse(readFileSync(join(here, "fixtures.json"), "utf8"));
const wanted = values.cases?.split(",");
const kinds = values.kinds?.split(",");
const cases = relevanceCases(suite).filter(
  (item) => (!wanted || wanted.includes(item.id)) && (!kinds || kinds.includes(item.kind)),
);
if (cases.length === 0) throw new Error("No fixture matches the selection.");

const cli = join(candidate, "node_modules/@agentyx/cli/dist/index.mjs");
const packs = values.packs?.split(",") ?? (await listPacks());
const fixture = prepareFixture();
const skillNames = readdirSync(join(fixture, SKILL_DIRS[provider])).sort();
const runs = [];

for (let repetition = 1; repetition <= Number(values.repeat); repetition += 1) {
  // Alternate the order so that drift during a long session does not favour one case.
  for (const testCase of repetition % 2 ? cases : [...cases].reverse()) {
    process.stderr.write(`[${provider}] ${testCase.id} #${repetition}\n`);
    const started = Date.now();
    const result = run(provider, INVOCATIONS[provider](`${testCase.prompt}\n\n${PROMPT_SUFFIX}`), {
      cwd: fixture,
      timeout: Number(values.timeout) * 1000,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const stream = normalizeStream(provider, parseJsonLines(result.stdout ?? ""));
    runs.push({
      case: testCase.id,
      kind: testCase.kind,
      repetition,
      completed: result.status === 0 && !stream.isError && stream.finalText !== "",
      providerError: stream.errorClass,
      model: stream.model,
      durationSeconds: Math.round((Date.now() - started) / 1000),
      usage: sanitizeUsage(stream.usage),
      score: scoreRun(testCase, stream.toolCalls, skillNames),
    });
    if (run("git", ["status", "--porcelain"], { cwd: fixture }).stdout !== "")
      throw new Error(`${testCase.id} changed the fixture; later runs would not be comparable.`);
  }
}

const summary = summarizeRuns(runs);
save({
  status: summary.completed === 0 ? "blocked" : "measured",
  reason: summary.completed === 0 ? (runs[0]?.providerError ?? "no-completed-run") : null,
  providerVersion: version.stdout.trim().split("\n").pop(),
  packs,
  skillsInstalled: skillNames.length,
  runs,
  summary,
});

/** Every pack: the largest catalog a provider could have to choose from. */
async function listPacks() {
  const core = await import(join(candidate, "node_modules/@agentyx/core/dist/index.mjs"));
  return core.builtInPacks.map((pack) => pack.name);
}

function prepareFixture() {
  mkdirSync(work, { recursive: true });
  const dir = mkdtempSync(join(work, `${provider}-relevance-`));
  for (const [path, content] of Object.entries(ledgerFixtureFiles())) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  writeFileSync(join(dir, ".gitignore"), "node_modules\n");
  writeFileSync(
    join(dir, ".agentyx.json"),
    `${JSON.stringify({ packs, targets: [provider] }, null, 2)}\n`,
  );
  symlinkSync(join(candidate, "node_modules"), join(dir, "node_modules"), "dir");
  const sync = run("node", [cli, "sync", "--json"], { cwd: dir });
  if (sync.status !== 0 || !existsSync(join(dir, SKILL_DIRS[provider])))
    throw new Error("agentyx sync failed in the fixture.");
  const identity = ["-c", "user.email=fixture@example.invalid", "-c", "user.name=fixture"];
  run("git", ["init", "-q", "-b", "main"], { cwd: dir });
  run("git", ["add", "-A"], { cwd: dir });
  run("git", [...identity, "commit", "-qm", "fixture"], { cwd: dir });
  return dir;
}
