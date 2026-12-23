import { builtInSkillRegistry, loadAgentyxProject, type SkillRegistry } from "@agentyx/core";
import { Command } from "commander";
import { emit, toJsonDocument } from "../output.js";

/** The built-in skill identifiers, one per line or as JSON. Never reads a skill body. */
export function runSkillListCommand(input: { readonly json: boolean } = { json: false }): string {
  if (input.json) {
    return toJsonDocument({ skills: builtInSkillRegistry.names.map((name) => ({ name })) });
  }

  return builtInSkillRegistry.names.join("\n");
}

export interface SkillShowCommandInput {
  readonly name: string;
  readonly json: boolean;
  readonly skillRegistry?: SkillRegistry;
}

/**
 * Renders one skill in full — this is the command that loads instructions.
 *
 * @throws {UnknownSkillError} when the skill is not registered.
 */
export function runSkillShowCommand(input: SkillShowCommandInput): string {
  const skill = (input.skillRegistry ?? builtInSkillRegistry).get(input.name);

  if (input.json) {
    return toJsonDocument(skill);
  }

  return [skill.name, skill.description, "", skill.content].join("\n");
}

export function createSkillCommand(): Command {
  const skill = new Command("skill").description("Inspect the skills Agentyx ships with.");

  skill
    .command("list")
    .description("List the built-in skill identifiers.")
    .option("--json", "print machine-readable JSON only", false)
    .action(async (options: { json: boolean }) => {
      await emit(() => runSkillListCommand({ json: options.json }));
    });

  skill
    .command("show")
    .description("Print one skill, including its instructions.")
    .argument("<name>", "skill identifier, for example angular-modern")
    .option("--json", "print machine-readable JSON only", false)
    .action(async (name: string, options: { json: boolean }) => {
      await emit(async () => {
        const skillRegistry = builtInSkillRegistry.has(name)
          ? builtInSkillRegistry
          : (await loadAgentyxProject()).skillRegistry;
        return runSkillShowCommand({ name, json: options.json, skillRegistry });
      });
    });

  return skill;
}
