import { AgentyxError } from "@agentyx/core";
import { CommanderError } from "commander";

/**
 * What an exit code means. Part of the documented contract (`docs/stability.md`).
 *
 * `checkFailed` is an answer: the command ran, and what it was asked to verify does not hold.
 * `failed` is the absence of one: bad usage, invalid configuration, or a refusal. Keeping them apart
 * lets CI tell a real finding from a broken setup.
 */
export const EXIT_CODES = { success: 0, checkFailed: 1, failed: 2 } as const;

/** Version of every `--json` document that does not declare its own, and of the error document. */
export const JSON_SCHEMA_VERSION = 1;

/** Code of a command line Agentyx could not parse, as opposed to a domain failure. */
export const USAGE_ERROR_CODE = "usage_error";

/** Code of an exception no command anticipated. Seeing it means a bug. */
export const INTERNAL_ERROR_CODE = "internal_error";

/**
 * Runs a command body and writes its output.
 *
 * Failures are not handled here: they reach `runAgentyx`, the one place that knows how the whole
 * command line was invoked and therefore how to report them.
 */
export async function emit(produce: () => string | Promise<string>): Promise<void> {
  process.stdout.write(`${await produce()}\n`);
}

/**
 * Renders a failure for stderr. With `--json` that is one JSON document, so a script can branch on
 * `error.code`; stdout stays empty either way.
 */
export function renderFailure(error: unknown, json: boolean): string {
  if (json) {
    return toJsonDocument({ error: describeFailure(error) });
  }

  if (error instanceof AgentyxError) {
    return error.message;
  }

  // Unanticipated: the stack is what makes it reportable.
  return error instanceof Error ? (error.stack ?? error.message) : String(error);
}

function describeFailure(error: unknown): { readonly code: string; readonly message: string } {
  if (error instanceof AgentyxError) {
    return { code: error.code, message: error.message };
  }

  const message = error instanceof Error ? error.message : String(error);

  return error instanceof CommanderError
    ? { code: USAGE_ERROR_CODE, message: message.replace(/^error: /, "") }
    : { code: INTERNAL_ERROR_CODE, message };
}

/** A titled, indented block of values, with an explicit marker when empty. */
export function section(title: string, values: readonly string[]): string {
  const lines = values.length > 0 ? values.map((value) => `  ${value}`) : ["  (none)"];

  return [title, ...lines].join("\n");
}

export function toJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

/** A top-level `--json` document, stamped with the version its shape follows. */
export function toJsonDocument(value: object): string {
  return toJson({ schemaVersion: JSON_SCHEMA_VERSION, ...value });
}
