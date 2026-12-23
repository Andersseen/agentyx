import { vi } from "vitest";
import { runAgentyx } from "../src/index.js";

export interface CliRun {
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number;
}

/**
 * Runs the real command line in-process, as `agentyx <args>` in `cwd`.
 *
 * This goes through option parsing, which calling a `run*Command` function directly does not:
 * a flag Commander stores somewhere the action does not read only shows up here. Nothing is
 * spawned; stdout, stderr and the exit code are captured and the process is left as it was.
 */
export async function runCli(args: readonly string[], cwd: string): Promise<CliRun> {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const previousExitCode = process.exitCode;
  const capture = (sink: string[]) => (chunk: unknown) => {
    sink.push(typeof chunk === "string" ? chunk : Buffer.from(chunk as Uint8Array).toString());

    return true;
  };
  const spies = [
    vi.spyOn(process, "cwd").mockReturnValue(cwd),
    vi.spyOn(process.stdout, "write").mockImplementation(capture(stdout)),
    vi.spyOn(process.stderr, "write").mockImplementation(capture(stderr)),
  ];

  process.exitCode = undefined;

  try {
    await runAgentyx(args);

    return {
      stdout: stdout.join(""),
      stderr: stderr.join(""),
      exitCode: Number(process.exitCode ?? 0),
    };
  } finally {
    for (const spy of spies) {
      spy.mockRestore();
    }

    process.exitCode = previousExitCode;
  }
}
