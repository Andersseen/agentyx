import { vi } from "vitest";
import { createAgentyxProgram } from "../src/index.js";

export interface CliRun {
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number;
}

/**
 * Runs the real Commander program in-process, as `agentyx <args>` in `cwd`.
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
    // Commander exits on its own usage errors; turn that into a value instead of ending the run.
    vi.spyOn(process, "exit").mockImplementation((code) => {
      throw new CliExit(typeof code === "number" ? code : 0);
    }),
  ];

  process.exitCode = undefined;

  try {
    await createAgentyxProgram().parseAsync([...args], { from: "user" });

    return {
      stdout: stdout.join(""),
      stderr: stderr.join(""),
      exitCode: Number(process.exitCode ?? 0),
    };
  } catch (error) {
    if (error instanceof CliExit) {
      return { stdout: stdout.join(""), stderr: stderr.join(""), exitCode: error.code };
    }

    throw error;
  } finally {
    for (const spy of spies) {
      spy.mockRestore();
    }

    process.exitCode = previousExitCode;
  }
}

class CliExit extends Error {
  constructor(readonly code: number) {
    super(`exit ${code}`);
  }
}
