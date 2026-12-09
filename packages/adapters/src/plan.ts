/**
 * What a planned write would do to the destination:
 *
 * - `create` — nothing is there yet;
 * - `update` — the install manifest says Agentyx wrote what is there, so it may
 *   be replaced;
 * - `unchanged` — the file is already byte-identical, so the executor skips it;
 * - `conflict` — something else is there. Either the file predates Agentyx, or a
 *   file Agentyx wrote has been edited since. The executor never writes over
 *   this; `force` is what turns it into an `update`.
 */
export type InstallOperationStatus = "create" | "update" | "unchanged" | "conflict";

/**
 * What a planned removal would do:
 *
 * - `delete` — the manifest records this file, it is still byte-for-byte what
 *   Agentyx wrote, and nothing needs it any more;
 * - `conflict` — it has been edited since Agentyx wrote it, so it is left alone;
 * - `unchanged` — it is already gone.
 */
export type DeleteOperationStatus = "delete" | "conflict" | "unchanged";

/**
 * What the planner saw at a destination when it made its decision.
 *
 * Only presence and a SHA-256 of the content: that is already how Agentyx decides
 * ownership, and it keeps old file bodies out of the plan. The executor refuses to
 * act unless the destination still matches, because a plan authorizes a mutation
 * only against the exact state it observed. This is internal to execution and is
 * deliberately not part of the `--json` reports.
 */
export type ObservedFileState =
  | { readonly kind: "missing" }
  | { readonly kind: "file"; readonly hash: string };

/**
 * One planned filesystem change.
 *
 * Missing parent directories are created by the executor, which removes the
 * need for a `create-directory` operation, and there is deliberately no
 * operation that runs a command.
 */
export interface InstallOperation {
  readonly type: "write-file";
  readonly status: InstallOperationStatus;
  /** Absolute destination, in the platform's own path format. */
  readonly path: string;
  /**
   * The same destination relative to the project root, always with `/`
   * separators. This is what output and tests use, so a plan reads the same on
   * every machine.
   */
  readonly relativePath: string;
  /** The skill this file was generated from, and the attribution the manifest records. */
  readonly skill: string;
  readonly agent?: string;
  readonly content: string;
  /** The destination as the planner found it. */
  readonly observed: ObservedFileState;
  /** Targets that are satisfied by this exact physical write. */
  readonly usedBy: readonly string[];
}

/**
 * One planned removal of a file Agentyx previously wrote.
 *
 * A removal is only ever proposed for a path the install manifest records, so
 * Agentyx cannot delete a file it did not create — and only when every target the
 * manifest records for it has stopped wanting it. While another recorded target
 * still relies on the file, the planner proposes a {@link ReleaseOperation} instead.
 */
export interface DeleteOperation {
  readonly type: "delete-file";
  readonly status: DeleteOperationStatus;
  /**
   * What is being removed. A `skill` file is Agentyx's alone; an `mcp`, `hook` or `settings` file
   * is only ever removed when Agentyx created it and nothing is left in it. `settings` is the one
   * document a provider reads both MCP servers and hooks from.
   */
  readonly kind: "skill" | "agent" | "mcp" | "hook" | "settings";
  readonly path: string;
  readonly relativePath: string;
  /** The skill the file was generated from, for `skill` removals. */
  readonly skill: string | undefined;
  readonly agent?: string;
  /** The destination as the planner found it. */
  readonly observed: ObservedFileState;
  /** Targets the manifest recorded for this file. */
  readonly usedBy: readonly string[];
}

/**
 * One planned change of ownership that leaves the file exactly where it is.
 *
 * A file recorded for several targets — the `.agents/skills` directory Codex and Kimi Code share —
 * is still needed while any of them wants it. When one target stops wanting it, the file stays and
 * only the lock changes: this target is taken off the entry, so the lock keeps naming exactly the
 * targets that still rely on the file. Nothing is read, written or removed on disk; whether the
 * file is later deleted is decided when its last owner lets go, under the usual hash check.
 */
export interface ReleaseOperation {
  readonly type: "release-ownership";
  readonly kind: "skill" | "agent";
  readonly path: string;
  readonly relativePath: string;
  /** The skill the file was generated from, for `skill` entries. */
  readonly skill: string | undefined;
  readonly agent?: string;
  /** Targets the lock still records for the file once this target has let go. Never empty. */
  readonly remaining: readonly string[];
}

export interface McpInstallOperation {
  readonly type: "configure-mcp";
  readonly status: InstallOperationStatus;
  readonly path: string;
  readonly relativePath: string;
  readonly servers: readonly string[];
  /**
   * Hook names merged into this same document, present only when the provider keeps MCP servers
   * and hooks in one settings file — Qwen Code reads both from `.qwen/settings.json`.
   *
   * One file is written once, so it is also owned by one manifest entry; without this the second
   * merge would be planned from a stale read of the file and clobber the first.
   */
  readonly hooks?: readonly string[];
  readonly content: string;
  /**
   * Whether this file did not exist before the plan was made. Recorded in the
   * manifest, because removing a shared config file is only ever safe for one
   * Agentyx created.
   */
  readonly created: boolean;
  /** The destination as the planner found it, including the user content it merged into. */
  readonly observed: ObservedFileState;
  /** Targets that are satisfied by this exact physical write. */
  readonly usedBy: readonly string[];
}

export interface HookInstallOperation {
  readonly type: "configure-hooks";
  readonly status: InstallOperationStatus;
  readonly path: string;
  readonly relativePath: string;
  readonly hooks: readonly string[];
  readonly content: string;
  /**
   * Whether this file did not exist before the plan was made. Recorded in the
   * manifest, because removing a shared config file is only ever safe for one
   * Agentyx created.
   */
  readonly created: boolean;
  /** The destination as the planner found it, including the user content it merged into. */
  readonly observed: ObservedFileState;
  /** Targets that are satisfied by this exact physical write. */
  readonly usedBy: readonly string[];
}

/** Everything Agentyx would change for one target, computed without writing anything. */
export interface InstallPlan {
  /** The target id, matching the adapter that produced the plan. */
  readonly target: string;
  /** Human-readable provider name. */
  readonly name: string;
  /** Absolute project root. */
  readonly projectDir: string;
  /** Absolute directory Agentyx owns for this target. Every operation lands inside it. */
  readonly skillsPath: string;
  readonly agentsPath: string;
  /** `skillsPath` relative to the project root, with `/` separators. */
  readonly relativeSkillsPath: string;
  /** Operations in skill resolution order. */
  readonly operations: readonly InstallOperation[];
  readonly agentOperations: readonly InstallOperation[];
  /** Project-local MCP configuration operation, when the target supports it. */
  readonly mcpOperations: readonly McpInstallOperation[];
  /** Project-local hook configuration operation, when the target supports it. */
  readonly hookOperations: readonly HookInstallOperation[];
  /** Managed files that are no longer wanted. Empty unless pruning was asked for. */
  readonly deletions: readonly DeleteOperation[];
  /**
   * Shared files this target no longer wants but another recorded target still does: kept on disk,
   * with this target removed from their lock entries. Empty unless pruning was asked for.
   */
  readonly releases: readonly ReleaseOperation[];
  /** MCP servers that could not be installed into the requested project scope. */
  readonly unsupportedMcp: readonly string[];
  readonly unsupportedAgents: readonly string[];
}

/** How many operations of each status a set of plans holds. */
export interface InstallPlanSummary {
  readonly create: number;
  readonly update: number;
  readonly unchanged: number;
  readonly conflict: number;
  readonly delete: number;
}

/** Counts operations by status, across one or more plans. */
export function summarizeInstallPlans(plans: readonly InstallPlan[]): InstallPlanSummary {
  const summary = { create: 0, update: 0, unchanged: 0, conflict: 0, delete: 0 };
  const seen = new Set<string>();

  for (const plan of plans) {
    for (const operation of [
      ...plan.operations,
      ...plan.agentOperations,
      ...plan.mcpOperations,
      ...plan.hookOperations,
    ]) {
      const key = operationKey(operation.path, operation.content);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      summary[operation.status] += 1;
    }

    for (const operation of plan.deletions) {
      const key = operationKey(operation.path, operation.type);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      summary[operation.status] += 1;
    }
  }

  return summary;
}

/** Every write or removal a set of plans refuses to perform because it does not own the file. */
export function collectInstallConflicts(plans: readonly InstallPlan[]): readonly string[] {
  const conflicts = new Set<string>();

  for (const plan of plans) {
    for (const operation of [
      ...plan.operations,
      ...plan.agentOperations,
      ...plan.mcpOperations,
      ...plan.hookOperations,
      ...plan.deletions,
    ]) {
      if (operation.status === "conflict") {
        conflicts.add(operation.relativePath);
      }
    }
  }

  return [...conflicts].sort();
}

/**
 * The provider config files among the conflicts: files Agentyx merges entries into, where the
 * conflict is an MCP server or hook entry that differs from Agentyx's definition rather than the
 * file as a whole.
 */
export function collectConfigEntryConflicts(plans: readonly InstallPlan[]): readonly string[] {
  const conflicts = new Set<string>();

  for (const plan of plans) {
    for (const operation of [...plan.mcpOperations, ...plan.hookOperations]) {
      if (operation.status === "conflict") {
        conflicts.add(operation.relativePath);
      }
    }
  }

  return [...conflicts].sort();
}

function operationKey(path: string, content: string): string {
  return `${path}\u0000${content}`;
}
