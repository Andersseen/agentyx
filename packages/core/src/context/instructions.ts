import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import type { InstructionSurface } from "./loading.js";
import { measureText, type TextMeasure } from "./text.js";

/** Larger files are not instructions Agentyx should read into memory. */
const MAX_INSTRUCTION_BYTES = 1024 * 1024;
const MAX_IMPORT_DEPTH = 4;
const MAX_RULE_FILES = 100;

export type InstructionScope = "root" | "imported" | "rule" | "nested";

export interface InstructionProviderUse {
  readonly id: string;
  readonly scope: InstructionScope;
  readonly loading: "resident" | "scoped" | "unknown";
}

export interface InstructionFile extends TextMeasure {
  /** Project-relative, `/`-separated. */
  readonly path: string;
  readonly providers: readonly InstructionProviderUse[];
}

export interface InstructionDiscovery {
  readonly files: readonly InstructionFile[];
  /** File contents by path, for in-process overlap checks only. Never serialize this. */
  readonly contents: ReadonlyMap<string, string>;
}

export interface InstructionDiscoveryInput {
  readonly projectDir: string;
  readonly providers: readonly { readonly id: string; readonly surface: InstructionSurface }[];
  /**
   * Project-relative directories to check for nested instructions, normally the ones the
   * configuration already names. The repository is never walked.
   */
  readonly directories?: readonly string[];
}

/**
 * Finds the instruction files each provider documents it reads, inside the project only.
 *
 * Read-only. Symlinks that resolve outside the project are ignored, so nothing under `$HOME` or
 * elsewhere is ever opened.
 */
export async function discoverInstructionFiles(
  input: InstructionDiscoveryInput,
): Promise<InstructionDiscovery> {
  const root = await realpath(resolve(input.projectDir));
  const contents = new Map<string, string>();
  const uses = new Map<string, Map<string, InstructionProviderUse>>();
  const missing = new Set<string>();

  const read = async (path: string): Promise<string | undefined> => {
    const cached = contents.get(path);

    if (cached !== undefined) return cached;
    if (missing.has(path)) return undefined;

    const content = await readInside(root, path);

    if (content === undefined) missing.add(path);
    else contents.set(path, content);

    return content;
  };
  const use = (path: string, entry: InstructionProviderUse): boolean => {
    const byProvider = uses.get(path) ?? new Map<string, InstructionProviderUse>();

    uses.set(path, byProvider);
    if (byProvider.has(entry.id)) return false;
    byProvider.set(entry.id, entry);

    return true;
  };

  for (const { id, surface } of input.providers) {
    const loading = surface.loading;
    const add = async (
      path: string,
      scope: InstructionScope,
      how: InstructionProviderUse["loading"],
      depth = 0,
    ): Promise<boolean> => {
      const content = await read(path);

      if (content === undefined) return false;
      if (!use(path, { id, scope, loading: how })) return true;

      if (surface.imports && depth < MAX_IMPORT_DEPTH) {
        for (const target of importedPaths(path, content)) {
          await add(target, "imported", how, depth + 1);
        }
      }

      return true;
    };
    let found = false;

    for (const group of surface.root) {
      for (const path of group) {
        if (await add(path, "root", loading)) {
          found = true;
          break;
        }
      }
    }

    if (!found) {
      for (const path of surface.fallback ?? []) await add(path, "root", loading);
    }

    if (surface.rulesDirectory !== undefined) {
      for (const path of await ruleFiles(root, surface.rulesDirectory)) {
        const content = await read(path);

        if (content !== undefined) {
          await add(path, "rule", hasPathsFrontmatter(content) ? "scoped" : loading);
        }
      }
    }

    for (const directory of new Set(input.directories ?? [])) {
      const normalized = posix.normalize(directory).replace(/\/$/, "");

      if (normalized === "." || normalized.startsWith("..") || isAbsolute(normalized)) continue;

      for (const name of surface.nested) {
        const how = surface.nestedLoading === "unknown" ? "unknown" : "scoped";

        if (await add(`${normalized}/${name}`, "nested", how)) break;
      }
    }
  }

  const files = [...uses.entries()]
    .map(([path, byProvider]) => ({
      path,
      ...measureText(contents.get(path) ?? ""),
      providers: [...byProvider.values()].sort((a, b) => a.id.localeCompare(b.id, "en")),
    }))
    .sort((a, b) => a.path.localeCompare(b.path, "en"));

  return { files, contents };
}

async function readInside(root: string, path: string): Promise<string | undefined> {
  try {
    const target = await realpath(join(root, ...path.split("/")));

    if (!isInside(root, target)) return undefined;

    const info = await stat(target);

    return info.isFile() && info.size <= MAX_INSTRUCTION_BYTES
      ? await readFile(target, "utf8")
      : undefined;
  } catch {
    return undefined;
  }
}

/** Only a line that is nothing but `@relative/file.md` counts; anything looser is prose. */
function importedPaths(from: string, content: string): string[] {
  return [...content.matchAll(/^@([^\s@~]+\.md)\s*$/gm)]
    .map((match) => match[1] ?? "")
    .filter((target) => target !== "" && !isAbsolute(target))
    .map((target) => posix.normalize(posix.join(dirname(from), target)))
    .filter((target) => !target.startsWith(".."));
}

async function ruleFiles(root: string, directory: string): Promise<string[]> {
  try {
    const target = await realpath(join(root, ...directory.split("/")));

    if (!isInside(root, target)) return [];

    return (await readdir(target, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
      .map((entry) => `${directory}/${entry.name}`)
      .sort()
      .slice(0, MAX_RULE_FILES);
  } catch {
    return [];
  }
}

function hasPathsFrontmatter(content: string): boolean {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content)?.[1];

  return frontmatter !== undefined && /^paths\s*:/m.test(frontmatter);
}

function isInside(root: string, path: string): boolean {
  const fromRoot = relative(root, path);

  return fromRoot !== ".." && !fromRoot.startsWith(`..${sep}`) && !isAbsolute(fromRoot);
}
