import { createHookRegistry, type HookSource } from "./registry.js";

/**
 * Runs the project's own `@agentyx/cli`, or nothing. See {@link builtInHookSources} for why each
 * flag is there.
 */
const PROJECT_CLI = [
  "--no-install",
  "--offline",
  "--package=@agentyx/cli",
  "--",
  "agentyx",
] as const;

/**
 * The harness observer: `agentyx hook observe` reads the provider's hook JSON on stdin, keeps a few
 * metadata fields (never prompts, tool arguments or tool output), appends them to project-local
 * Git metadata and prints nothing. It exits 0 whatever happens, so it can never break a session.
 * The `{provider}` placeholder is filled in by each adapter. Like the doctor hook, it needs
 * `@agentyx/cli` as a project dependency and never reaches the network.
 */
function observerHook(
  name: string,
  event: "SessionStart" | "SessionEnd" | "PostToolUse",
  description: string,
  options: { readonly matcher: string; readonly async?: boolean; readonly timeout?: number },
): HookSource {
  return {
    name,
    load: () => ({
      name,
      description,
      event,
      command: "npx",
      args: [...PROJECT_CLI, "hook", "observe", "--provider", "{provider}"],
      ...options,
    }),
  };
}

/**
 * The hooks Agentyx ships with.
 *
 * `session-doctor-bootstrap` runs `agentyx doctor --hook` on session start: silent when the project
 * is healthy, one short line otherwise.
 *
 * The runtime contract this depends on is explicit, not assumed:
 *
 * - The unscoped npm package named `agentyx` belongs to an unrelated project. Asking `npx` for a bare
 *   `agentyx` would therefore be wrong even with `--no-install`: when the project has no local
 *   binary, npm falls back to a global `agentyx`, or to one already in the npx cache, and runs it.
 * - `--package=@agentyx/cli` names the only package that may provide the command. npm then looks for
 *   that package in the project's `node_modules` and never at an unscoped global.
 * - `--no-install` refuses to download it and `--offline` refuses the registry lookup npm would
 *   otherwise make to describe what is missing. A persistent hook must not use the network.
 * - npm resolves the project from the nearest `package.json`, so a session working inside a nested
 *   package that has its own `package.json` and no `@agentyx/cli` records nothing.
 * - This means a *persistent* hook requires `@agentyx/cli` to be an actual project dependency (for
 *   example `pnpm add -D @agentyx/cli`), not just invoked ad hoc through `pnpm dlx @agentyx/cli`,
 *   which never adds anything to the project. `doctor` (run directly, not through `--hook`) detects
 *   a missing local binary and reports it as `hook_runtime_unavailable` — see
 *   `packages/cli/src/commands/doctor.ts`. A missing binary makes the hook itself exit non-zero and
 *   print nothing useful, but it never blocks a session or performs a side effect beyond that.
 */
export const builtInHookSources: readonly HookSource[] = [
  {
    name: "session-doctor-bootstrap",
    load: () => ({
      name: "session-doctor-bootstrap",
      description: "Reports Agentyx project health at session start; silent when healthy.",
      event: "SessionStart",
      command: "npx",
      args: [...PROJECT_CLI, "doctor", "--hook"],
    }),
  },
  observerHook("observe-session-start", "SessionStart", "Records that a session started.", {
    matcher: "*",
    async: true,
  }),
  observerHook("observe-session-end", "SessionEnd", "Records that a session ended.", {
    matcher: "*",
    timeout: 3,
  }),
  observerHook(
    "observe-tool-use",
    "PostToolUse",
    "Records which MCP servers and Skills were used.",
    { matcher: "mcp__.*|Skill", async: true },
  ),
];

export const builtInHookRegistry = createHookRegistry(builtInHookSources);

export const builtInHookNames: readonly string[] = builtInHookRegistry.names;
