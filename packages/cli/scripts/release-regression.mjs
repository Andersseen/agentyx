// Regression checks for the defects fixed in 0.28, run against an *installed* @agentyx/cli —
// never against workspace source.
//
// Two ways in:
//
//   - `pnpm smoke:pack` imports `runReleaseRegression` and points it at the CLI installed from the
//     freshly packed tarballs;
//   - `node packages/cli/scripts/release-regression.mjs --from-npm <version>` installs that exact
//     published version of all three packages into a new temporary project and checks it. Use it
//     after a release has actually been published; it fails if the registry does not have it.
//
// Every project it touches is a temporary directory, and $HOME is pointed at an empty one.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const SHARED = ".agents/skills";

/**
 * @param {{ cliEntry: string, home?: string }} options `cliEntry` is the installed
 *   `@agentyx/cli/dist/index.mjs`.
 * @returns {Promise<string[]>} one line per check that passed.
 */
export async function runReleaseRegression({ cliEntry, home }) {
  const passed = [];
  const fakeHome = home ?? (await mkdtemp(join(tmpdir(), "agentyx-regression-home-")));
  const env = { ...process.env, HOME: fakeHome, USERPROFILE: fakeHome, NO_COLOR: "1" };
  const cli = (cwd, ...args) => {
    const result = spawnSync(process.execPath, [cliEntry, ...args], {
      cwd,
      env,
      encoding: "utf8",
      maxBuffer: 1024 * 1024 * 10,
    });

    return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
  };
  const ok = (cwd, ...args) => {
    const result = cli(cwd, ...args);

    if (result.status !== 0) {
      throw new Error(
        `agentyx ${args.join(" ")} exited ${result.status}.\n${result.stdout}${result.stderr}`,
      );
    }

    return result;
  };
  /** Successful `--json` output is exactly one JSON value on stdout, and nothing on stderr. */
  const json = (cwd, ...args) => {
    const result = ok(cwd, ...args);

    if (result.stderr !== "") {
      throw new Error(`agentyx ${args.join(" ")} wrote to stderr: ${result.stderr}`);
    }

    try {
      return JSON.parse(result.stdout);
    } catch (cause) {
      throw new Error(
        `agentyx ${args.join(" ")} did not print JSON. It printed:\n${result.stdout.slice(0, 400)}`,
        { cause },
      );
    }
  };
  const project = async (config) => {
    const dir = await mkdtemp(join(tmpdir(), "agentyx-regression-"));

    await mkdir(join(dir, ".git"));
    await writeFile(join(dir, ".agentyx.json"), `${JSON.stringify(config, null, 2)}\n`);

    return dir;
  };
  const lock = async (dir) => JSON.parse(await readFile(join(dir, ".agentyx.lock.json"), "utf8"));
  const owners = async (dir) => [
    ...new Set((await lock(dir)).entries.map((entry) => entry.targets.join("+"))),
  ];

  // AGX-AUD-001 — targeted uninstall of targets that share a directory, in both orders.
  for (const [first, second] of [
    ["kimi", "codex"],
    ["codex", "kimi"],
  ]) {
    const dir = await project({ packs: ["technical"], targets: ["codex", "kimi"] });

    ok(dir, "sync");
    await mkdir(join(dir, SHARED, "mine"), { recursive: true });
    await writeFile(join(dir, SHARED, "mine", "SKILL.md"), "mine\n");

    const installed = (await readdir(join(dir, SHARED))).length;
    const preview = json(dir, "uninstall", "--target", first, "--dry-run", "--json");
    const partial = json(dir, "uninstall", "--target", first, "--json");

    assert(
      JSON.stringify({ ...partial, dryRun: true }) === JSON.stringify(preview),
      "the dry run predicted the targeted uninstall",
    );
    assert(partial.summary.delete === 0, `uninstalling ${first} removed no shared file`);
    assert(
      (partial.plans[0].releases ?? []).length === installed - 1,
      `uninstalling ${first} released every shared file`,
    );
    assert(
      (await readdir(join(dir, SHARED))).length === installed,
      `shared files stay while ${second} needs them`,
    );
    assert(
      (await owners(dir)).join() === second,
      `after uninstalling ${first} the lock names only ${second}, got ${await owners(dir)}`,
    );

    const final = json(dir, "uninstall", "--target", second, "--json");

    assert(final.summary.delete === installed - 1, `uninstalling ${second} removed the files`);
    assert(
      !(await exists(join(dir, ".agentyx.lock.json"))),
      "the lock is gone with its last owner",
    );
    assert(
      (await readdir(join(dir, SHARED))).join() === "mine",
      "only the user's own skill is left in the shared directory",
    );
    assert(
      (await readFile(join(dir, SHARED, "mine", "SKILL.md"), "utf8")) === "mine\n",
      "the user's own skill is untouched",
    );
    await rm(dir, { recursive: true, force: true });
    passed.push(`AGX-AUD-001 shared targeted uninstall, ${first} then ${second}`);
  }

  // AGX-AUD-002 — graph subcommands honour --json in every flag position, plus a JSON sweep.
  const graphDir = await project({
    packs: ["technical"],
    targets: ["codex", "kimi"],
    project: { id: "web", name: "Web", owns: ["ui"] },
    relations: [
      {
        id: "api",
        name: 'API "v2" & <core> 日本語',
        type: "consumes",
        role: "backend-api",
        owns: ["data"],
      },
    ],
  });

  ok(graphDir, "sync");

  for (const args of [
    ["graph", "show", "api", "--json"],
    ["graph", "show", "--json", "api"],
    ["graph", "--json", "show", "api"],
  ]) {
    assert(
      json(graphDir, ...args).name === 'API "v2" & <core> 日本語',
      `${args.join(" ")} is JSON`,
    );
  }

  for (const args of [
    ["graph", "owner", "data", "--json"],
    ["graph", "owner", "--json", "data"],
    ["graph", "--json", "owner", "data"],
  ]) {
    assert(json(graphDir, ...args).relatedProjects[0].id === "api", `${args.join(" ")} is JSON`);
  }

  assert(
    json(graphDir, "graph", "owner", "nobody", "--json").relatedProjects.length === 0,
    "empty",
  );
  assert(ok(graphDir, "graph", "show", "api").stdout.startsWith("API"), "text mode is unchanged");

  const failure = cli(graphDir, "graph", "show", "missing", "--json");

  assert(
    failure.status === 2 && failure.stdout === "" && failure.stderr !== "",
    "errors use stderr",
  );
  passed.push("AGX-AUD-002 graph show/owner --json in every flag position");

  for (const [args, key] of [
    [["recommend", "--json"], "packs"],
    [["resolve", "--json"], "skills"],
    [["resolve", "--explain", "--json"], "explanation"],
    [["configure", "--add-pack", "typescript", "--dry-run", "--json"], "dryRun"],
    [["sync", "--dry-run", "--json"], "plans"],
    [["install", "--dry-run", "--json"], "plans"],
    [["uninstall", "--dry-run", "--json"], "plans"],
    [["doctor", "--json"], "diagnostics"],
    [["audit", "--json"], "schemaVersion"],
    [["graph", "--json"], "relations"],
    [["graph", "--format", "json"], "relations"],
    [["skill", "show", "planning", "--json"], "name"],
    [["pack", "show", "technical", "--json"], "name"],
    [["mcp", "show", "context7", "--json"], "name"],
    [["target", "show", "codex", "--json"], "id"],
    [["source", "show", "superpowers", "--json"], "name"],
  ]) {
    assert(key in json(graphDir, ...args), `agentyx ${args.join(" ")} has "${key}"`);
  }

  const initDir = await mkdtemp(join(tmpdir(), "agentyx-regression-init-"));

  assert(
    "path" in json(initDir, "init", "--yes", "--pack", "technical", "--target", "codex", "--json"),
    "init --json",
  );
  await rm(initDir, { recursive: true, force: true });
  passed.push("JSON contract: 17 representative --json commands print one JSON value");

  // AGX-AUD-004 — the report keeps tables in labelled scroll regions and stays self-contained.
  ok(graphDir, "report");

  const report = await readFile(join(graphDir, "agentyx-report.html"), "utf8");

  assert(
    /<div class="scroll" role="region" tabindex="0" aria-label="[^"]+">/.test(report),
    "regions",
  );
  assert(/table\.t5\{min-width:\d+rem\}/.test(report), "tables keep a minimum width");
  assert(!/<link\b|src="https?:|@import/.test(report), "the report loads nothing external");
  ok(graphDir, "report", "--overwrite");
  assert(
    (await readFile(join(graphDir, "agentyx-report.html"), "utf8")) === report,
    "the report is deterministic",
  );
  await rm(graphDir, { recursive: true, force: true });
  passed.push("AGX-AUD-004 report tables: labelled scroll regions, minimum width, deterministic");

  // AGX-AUD-003 — the observation store's byte cap is real UTF-8 bytes.
  const usageDir = await mkdtemp(join(tmpdir(), "agentyx-regression-usage-"));
  const core = await import(
    pathToFileURL(createRequire(await realpath(cliEntry)).resolve("@agentyx/core")).href
  );
  const record = (session, capability, extra = {}) => ({
    version: core.OBSERVATION_VERSION,
    timestamp: new Date(Date.UTC(2026, 0, 1, 0, session)).toISOString(),
    provider: "claude",
    session: core.hashSessionKey("claude", `s${session}`),
    event: "mcp-used",
    capabilityKind: "mcp",
    capability,
    ...extra,
  });
  const history = Array.from({ length: 40 }, (_, session) =>
    Array.from({ length: 16 }, (_, n) => record(session, `${"文".repeat(120)}-${n}`)),
  )
    .flat()
    .map((item) => `${JSON.stringify(item)}\n`)
    .join("");

  // Under the cap in UTF-16 code units, over it in bytes: what the old limiter let through.
  assert(history.length < core.MAX_USAGE_FILE_BYTES, "fixture is under the cap in code units");
  assert(
    Buffer.byteLength(history) > core.MAX_USAGE_FILE_BYTES,
    "fixture is over the cap in bytes",
  );
  await mkdir(join(usageDir, ".git", "agentyx"), { recursive: true });

  const usageFile = await core.resolveUsageFile(usageDir);

  await writeFile(usageFile, history);
  await core.recordObservation(usageDir, {
    ...record(41, "context7"),
    event: "session-end",
    capabilityKind: undefined,
    capability: undefined,
  });

  const stored = (await stat(usageFile)).size;

  assert(
    stored <= core.MAX_USAGE_FILE_BYTES,
    `the observation file is ${stored} bytes, over the ${core.MAX_USAGE_FILE_BYTES}-byte cap`,
  );
  assert(stored > 0, "the newest sessions were kept");
  await rm(usageDir, { recursive: true, force: true });
  passed.push(
    `AGX-AUD-003 observation cap in UTF-8 bytes (${stored} <= ${core.MAX_USAGE_FILE_BYTES})`,
  );

  if ((await readdir(fakeHome)).length > 0) {
    throw new Error(`The regression run wrote into $HOME: ${await readdir(fakeHome)}`);
  }

  if (home === undefined) {
    await rm(fakeHome, { recursive: true, force: true });
  }

  // 0.29 — context accounting looks at the installed files, and a budget can fail CI.
  {
    const dir = await project({
      packs: ["ui-ux", "accessibility"],
      targets: ["codex", "claude"],
      contextBudget: { skillBodyBytes: 5000, onExceeded: "fail" },
    });

    ok(dir, "sync");
    await stat(join(dir, ".claude/skills/aria-patterns/references/widget-contracts.md"));
    const before = json(dir, "audit", "--check", "--json");
    const skill = join(dir, ".claude/skills/ux-writing/SKILL.md");
    const lockBefore = await readFile(join(dir, ".agentyx.lock.json"), "utf8");

    await writeFile(skill, `${await readFile(skill, "utf8")}${"x".repeat(10_240)}`);
    const edited = await readFile(skill, "utf8");
    const after = json(dir, "audit", "--json");
    const checked = cli(dir, "audit", "--check", "--json");
    const suggestions = json(dir, "optimize", "--json").recommendations.map((item) => item.code);

    assert(before.budget.status === "within", "an untouched installation is within the budget");
    assert(
      JSON.stringify(after.installed) !== JSON.stringify(before.installed) &&
        JSON.stringify(after.skills) === JSON.stringify(before.skills),
      "an edited installed Skill changes the installed section only",
    );
    assert(
      checked.status === 1 && JSON.parse(checked.stdout).budget.status === "exceeded",
      "audit --check fails with JSON when a budget set to fail is exceeded",
    );
    assert(suggestions.includes("context_budget_exceeded"), "optimize reports the budget");
    assert(
      (await readFile(skill, "utf8")) === edited &&
        (await readFile(join(dir, ".agentyx.lock.json"), "utf8")) === lockBefore,
      "audit and optimize change nothing",
    );
    await rm(dir, { recursive: true, force: true });
  }
  passed.push("0.29 installed context accounting, references and audit --check");

  return passed;
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(`Regression check failed: ${message}`);
  }
}

async function exists(path) {
  return stat(path).then(
    () => true,
    () => false,
  );
}

/** Installs one exact published version of the three packages from the registry. */
async function installFromNpm(version) {
  const packages = ["@agentyx/core", "@agentyx/adapters", "@agentyx/cli"];
  const dir = await mkdtemp(join(tmpdir(), "agentyx-registry-"));
  const npm = (args, options = {}) =>
    execFileSync("npm", args, {
      encoding: "utf8",
      shell: process.platform === "win32",
      ...options,
    });

  for (const name of packages) {
    let published = "";

    try {
      published = npm(["view", `${name}@${version}`, "version"], { stdio: "pipe" }).trim();
    } catch {
      // npm exits non-zero for a version the registry does not have.
    }

    if (published !== version) {
      throw new Error(`${name}@${version} is not on the registry. Nothing was checked.`);
    }
  }

  await writeFile(
    join(dir, "package.json"),
    `${JSON.stringify({ name: "agentyx-registry-check", private: true }, null, 2)}\n`,
  );
  npm(["install", "--ignore-scripts", "--no-audit", "--no-fund", `@agentyx/cli@${version}`], {
    cwd: dir,
    stdio: "inherit",
  });

  const cliEntry = join(dir, "node_modules", "@agentyx", "cli", "dist", "index.mjs");
  const require = createRequire(await realpath(cliEntry));

  for (const name of packages) {
    const manifest = JSON.parse(
      await readFile(join(dirname(dirname(require.resolve(name))), "package.json"), "utf8"),
    );

    if (manifest.version !== version) {
      throw new Error(`${name} resolved to ${manifest.version}, expected ${version}.`);
    }
  }

  return { dir, cliEntry };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const flag = process.argv.indexOf("--from-npm");
  const version = flag === -1 ? undefined : process.argv[flag + 1];

  if (version === undefined || !/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version)) {
    console.error("Usage: node packages/cli/scripts/release-regression.mjs --from-npm <version>");
    process.exit(2);
  }

  const { dir, cliEntry } = await installFromNpm(version);

  try {
    for (const line of await runReleaseRegression({ cliEntry })) console.log(`ok  ${line}`);
    console.log(`Registry artifacts ${version} pass the 0.28 regression checks.`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
