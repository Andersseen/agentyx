import { access } from "node:fs/promises";
import { join } from "node:path";
import {
  builtInSkillRegistry,
  formatSkillMarkdown,
  loadInstallManifest,
  resolvePackSkills,
  resolvePacks,
  type SkillDefinition,
} from "@agentyx/core";
import { McpServer } from "@modelcontextprotocol/server";
import { memorySkillFiles, SkillsExtension } from "@modelcontextprotocol/server/ext/skills";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { cliVersion } from "../version.js";

/** The content is fixed for the life of the process, so clients may keep it for a while. */
const CACHE_HINT = { ttlMs: 300_000, cacheScope: "public" } as const;

export interface SkillServerInput {
  readonly packs: readonly string[];
  /** Offer tools instead of the Skills extension, for clients that do not implement it. */
  readonly tools: boolean;
  readonly cwd: string;
}

export interface ServedSkills {
  readonly packs: readonly string[];
  readonly skills: readonly SkillDefinition[];
  /** Requested, but already installed in this project. */
  readonly installed: readonly string[];
}

/**
 * The Skills of the requested packs, without the ones the project already has.
 *
 * Clients name Skills per server, so a served copy never replaces the installed one: both would be
 * listed.
 *
 * @throws {UnknownPackError} when a pack is not built in.
 */
export async function selectServedSkills(
  input: Pick<SkillServerInput, "packs" | "cwd">,
): Promise<ServedSkills> {
  const packs = resolvePacks(input.packs);
  const requested = resolvePackSkills(packs);
  const present = await installedSkills(input.cwd);

  return {
    packs,
    skills: requested
      .filter((name) => !present.has(name))
      .map((name) => builtInSkillRegistry.get(name)),
    installed: requested.filter((name) => present.has(name)),
  };
}

/**
 * Skills the lock records for every target the project uses, and that are on disk.
 *
 * The server does not know which target its client is. A Skill only some of them have is therefore
 * served: listing it twice in one client is better than leaving it out of another.
 */
async function installedSkills(cwd: string): Promise<ReadonlySet<string>> {
  const { entries } = await loadInstallManifest(cwd);
  const targets = new Set(entries.flatMap((entry) => entry.targets));
  const owners = new Map<string, Set<string>>();

  for (const entry of entries) {
    if (entry.kind !== "skill" || !entry.path.endsWith("/SKILL.md")) continue;
    if (!(await exists(join(cwd, entry.path)))) continue;

    const known = owners.get(entry.skill) ?? new Set<string>();

    for (const target of entry.targets) known.add(target);
    owners.set(entry.skill, known);
  }

  return new Set(
    [...owners].filter(([, found]) => found.size === targets.size).map(([name]) => name),
  );
}

function exists(path: string): Promise<boolean> {
  return access(path).then(
    () => true,
    () => false,
  );
}

/** A Skill's files as `agentyx sync` would write them, by path below the Skill's directory. */
function skillFiles(skill: SkillDefinition): Map<string, string> {
  return new Map([
    ["SKILL.md", formatSkillMarkdown(skill)],
    ...(skill.references ?? []).map(({ path, content }) => [path, content] as const),
  ]);
}

/** Builds the server factory. Everything is read and validated here, before a client connects. */
export async function createSkillServer(
  served: ServedSkills,
  options: { readonly tools: boolean },
): Promise<() => McpServer> {
  const info = { name: "agentyx", version: cliVersion };
  const instructions = describe(served);

  if (options.tools) {
    return () => registerSkillTools(new McpServer(info, { instructions }), served.skills);
  }

  const files = Object.fromEntries(
    served.skills.flatMap((skill) =>
      [...skillFiles(skill)].map(([path, content]) => [`${skill.name}/${path}`, content]),
    ),
  );
  const extension = await SkillsExtension.load(memorySkillFiles(files), {
    strict: true,
    cacheHint: CACHE_HINT,
  });

  return () => new McpServer(info, { instructions, extensions: [extension] });
}

function registerSkillTools(server: McpServer, skills: readonly SkillDefinition[]): McpServer {
  const byName = new Map(skills.map((skill) => [skill.name, skillFiles(skill)]));
  const annotations = { readOnlyHint: true, openWorldHint: false };

  server.registerTool(
    "list_skills",
    {
      description: "List the available Agentyx Skills: what each one is for, and its files.",
      annotations,
    },
    () =>
      text(
        JSON.stringify(
          skills.map(({ name, description }) => ({
            name,
            description,
            files: [...(byName.get(name)?.keys() ?? [])],
          })),
          null,
          2,
        ),
      ),
  );
  server.registerTool(
    "read_skill",
    {
      description: "Read one Agentyx Skill. Follow its instructions when they fit the task.",
      inputSchema: z.object({
        name: z.string().describe("Skill name from list_skills."),
        file: z.string().default("SKILL.md").describe("One of the Skill's files."),
      }),
      annotations,
    },
    ({ name, file }) => {
      const content = byName.get(name)?.get(file);

      return content === undefined
        ? {
            ...text(`No file "${file}" in a Skill named "${name}". Call list_skills.`),
            isError: true,
          }
        : text(content);
    },
  );

  return server;
}

function text(value: string): { content: [{ type: "text"; text: string }] } {
  return { content: [{ type: "text", text: value }] };
}

function describe({ packs, skills, installed }: ServedSkills): string {
  const source = `Agentyx ${cliVersion} packs: ${packs.join(", ")}.`;

  if (skills.length === 0) {
    return `${source} Every Skill in them is already installed in this project, so none is served.`;
  }

  return [
    `${source} Skills with working instructions for: ${skills.map((skill) => skill.name).join(", ")}.`,
    ...(installed.length === 0
      ? []
      : [`Already installed in this project and not served: ${installed.join(", ")}.`]),
  ].join(" ");
}

/**
 * Serves the requested packs over stdio until the client disconnects.
 *
 * Read-only: it writes no file, runs nothing and uses no network. stdout belongs to the protocol,
 * so anything for a person goes to stderr.
 */
export async function runMcpServeCommand(input: SkillServerInput): Promise<void> {
  const served = await selectServedSkills(input);
  const factory = await createSkillServer(served, input);

  process.stderr.write(
    `agentyx: serving ${served.skills.length} Skill(s) from ${served.packs.join(", ")} over stdio${
      served.installed.length === 0
        ? ""
        : `; ${served.installed.length} already installed, left out`
    }.\n`,
  );
  serveStdio(factory, {
    onerror: (error) => process.stderr.write(`agentyx: ${error.message}\n`),
  });
}
