import { lstat, readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  hashContent,
  type InstallManifest,
  measureSkillFile,
  measureText,
  type SkillDefinition,
  type SkillFileMeasure,
  type SkillManifestEntry,
} from "@agentyx/core";
import { InstallPathError } from "./errors.js";
import { assertInsideRealPath, toDisplayPath } from "./path.js";
import type { AdapterRegistry } from "./registry.js";
import { SKILL_FILENAME } from "./skill-directory.js";

/**
 * - `matching`: exactly what the current configuration would install.
 * - `modified`: Agentyx wrote it and it was edited since.
 * - `outdated`: Agentyx wrote it, nobody edited it, and the configuration now wants other content.
 * - `differs`: at an expected path with other content, but not known to be Agentyx's.
 * - `missing`: the lock records it and it is not there.
 * - `not-installed`: expected, never recorded, and not there.
 * - `stale`: the lock records it and the configuration no longer wants it.
 * - `extra`: a Skill in the provider's directory that Agentyx neither wrote nor expects.
 * - `unreadable`: something is there, but it could not be read safely. Its size is unknown.
 */
export type InstalledSkillStatus =
  | "matching"
  | "modified"
  | "outdated"
  | "differs"
  | "missing"
  | "not-installed"
  | "stale"
  | "extra"
  | "unreadable";

export interface InstalledSkillFile {
  /** Project-relative, `/`-separated. One entry per path, however many providers read it. */
  readonly path: string;
  readonly skill: string;
  readonly role: "skill" | "reference";
  readonly targets: readonly string[];
  /** `unknown` when the lock could not be read. */
  readonly ownership: "managed" | "unmanaged" | "unknown";
  readonly status: InstalledSkillStatus;
  /** Why an `unreadable` file could not be read. */
  readonly reason: "symbolic-link" | "not-a-file" | "read-error" | null;
  /** What the configuration would install here, or `null` when it wants nothing. */
  readonly expected: SkillFileMeasure | null;
  /** What is on disk, or `null` when it is absent or unreadable. */
  readonly installed: SkillFileMeasure | null;
}

export interface InstalledSkillInspection {
  readonly files: readonly InstalledSkillFile[];
  /** Installed text by path, for in-process comparison only. Never serialize this. */
  readonly contents: ReadonlyMap<string, string>;
}

export interface InspectInstalledSkillsInput {
  readonly projectDir: string;
  /** Configured targets with an adapter. */
  readonly targets: readonly string[];
  readonly skills: readonly SkillDefinition[];
  /** `undefined` when the lock exists but cannot be read. */
  readonly manifest: InstallManifest | undefined;
  readonly registry: AdapterRegistry;
}

/**
 * Measures the Skill files that are on disk, next to what the configuration expects.
 *
 * Read-only. It looks only at paths the adapters plan, paths the lock records and the direct
 * children of the providers' own Skill directories, and it refuses to follow links, exactly like
 * the installer. An unreadable file is reported as such instead of being counted as zero.
 */
export async function inspectInstalledSkills(
  input: InspectInstalledSkillsInput,
): Promise<InstalledSkillInspection> {
  const projectDir = resolve(input.projectDir);
  const recorded = new Map(
    (input.manifest?.entries ?? [])
      .filter((entry): entry is SkillManifestEntry => entry.kind === "skill")
      .map((entry) => [entry.path, entry]),
  );
  const expected = new Map<string, { content: string; skill: string; targets: Set<string> }>();
  const directories = new Map<string, Set<string>>();

  for (const target of input.targets) {
    const adapter = input.registry.get(target);
    const directory = toDisplayPath(projectDir, adapter.skillsPath(projectDir));

    directories.set(directory, (directories.get(directory) ?? new Set()).add(target));

    for (const file of adapter.planFiles({ projectDir, skills: input.skills })) {
      const path = file.segments.join("/");
      const known = expected.get(path);

      if (known === undefined) {
        expected.set(path, {
          content: file.content,
          skill: file.skill,
          targets: new Set([target]),
        });
      } else {
        known.targets.add(target);
      }
    }
  }

  const extra = new Map<string, { skill: string; targets: Set<string> }>();

  for (const [directory, targets] of directories) {
    for (const skill of await childNames(projectDir, directory)) {
      const path = `${directory}/${skill}/${SKILL_FILENAME}`;

      if (!expected.has(path) && !recorded.has(path)) extra.set(path, { skill, targets });
    }
  }

  const contents = new Map<string, string>();
  const paths = [...new Set([...expected.keys(), ...recorded.keys(), ...extra.keys()])].sort();
  const files = await Promise.all(
    paths.map(async (path): Promise<InstalledSkillFile | undefined> => {
      const entry = recorded.get(path);
      const wanted = expected.get(path);
      const found = await readSafely(projectDir, path);
      const role = path.endsWith(`/${SKILL_FILENAME}`) ? "skill" : "reference";
      const measure = (text: string): SkillFileMeasure =>
        role === "skill"
          ? measureSkillFile(text)
          : { file: measureText(text), metadata: null, body: null };

      if (entry === undefined && wanted === undefined && found.kind === "absent") return undefined;
      if (found.kind === "file") contents.set(path, found.text);

      return {
        path,
        skill: wanted?.skill ?? entry?.skill ?? extra.get(path)?.skill ?? "",
        role,
        targets: [
          ...new Set([
            ...(wanted?.targets ?? []),
            ...(entry?.targets ?? []),
            ...(extra.get(path)?.targets ?? []),
          ]),
        ].sort(),
        ownership:
          input.manifest === undefined ? "unknown" : entry === undefined ? "unmanaged" : "managed",
        status: classify(found, wanted?.content, entry?.hash),
        reason: found.kind === "unreadable" ? found.reason : null,
        expected: wanted === undefined ? null : measure(wanted.content),
        installed: found.kind === "file" ? measure(found.text) : null,
      };
    }),
  );

  return { files: files.filter((file) => file !== undefined), contents };
}

type Found =
  | { readonly kind: "file"; readonly text: string }
  | { readonly kind: "absent" }
  | {
      readonly kind: "unreadable";
      readonly reason: NonNullable<InstalledSkillFile["reason"]>;
    };

function classify(
  found: Found,
  wanted: string | undefined,
  recordedHash: string | undefined,
): InstalledSkillStatus {
  if (found.kind === "unreadable") return "unreadable";
  if (found.kind === "absent") return recordedHash === undefined ? "not-installed" : "missing";
  if (wanted === undefined) return recordedHash === undefined ? "extra" : "stale";
  if (found.text === wanted) return "matching";
  if (recordedHash === undefined) return "differs";

  return hashContent(found.text) === recordedHash ? "outdated" : "modified";
}

async function readSafely(projectDir: string, path: string): Promise<Found> {
  const absolute = join(projectDir, ...path.split("/"));

  try {
    await assertInsideRealPath(absolute, projectDir);

    if (!(await lstat(absolute)).isFile()) return { kind: "unreadable", reason: "not-a-file" };

    return { kind: "file", text: await readFile(absolute, "utf8") };
  } catch (cause) {
    if (cause instanceof InstallPathError) return { kind: "unreadable", reason: "symbolic-link" };

    return cause instanceof Error && (cause as NodeJS.ErrnoException).code === "ENOENT"
      ? { kind: "absent" }
      : { kind: "unreadable", reason: "read-error" };
  }
}

/** Directories and links directly inside a provider's Skill directory; never the rest of the tree. */
async function childNames(projectDir: string, directory: string): Promise<string[]> {
  const absolute = join(projectDir, ...directory.split("/"));

  try {
    await assertInsideRealPath(absolute, projectDir);

    return (await readdir(absolute, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
      .map((entry) => entry.name);
  } catch {
    // An absent directory has no Skills; an unreadable one already shows in its expected files.
    return [];
  }
}
