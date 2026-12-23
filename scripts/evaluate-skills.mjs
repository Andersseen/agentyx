import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { validateRelevanceSuite } from "../evals/skill-relevance/relevance.mjs";
import { builtInAdapterRegistry } from "../packages/adapters/dist/index.mjs";
import {
  builtInPackRegistry,
  builtInSkillRegistry,
  computeUtilization,
  formatSkillMarkdown,
  measureText,
  resolveAgentyxConfig,
  sumMeasures,
} from "../packages/core/dist/index.mjs";

const suitePath = fileURLToPath(new URL("../evals/skill-behavior.json", import.meta.url));
const scenarios = JSON.parse(await readFile(suitePath, "utf8"));
const seen = new Set();

if (!Array.isArray(scenarios) || scenarios.length === 0) {
  throw new Error("The Skill evaluation suite must contain at least one scenario.");
}

for (const scenario of scenarios) {
  assertNonEmptyString(scenario.id, "scenario id");
  assertNonEmptyString(scenario.prompt, `${scenario.id} prompt`);
  assertStringArray(scenario.packs, `${scenario.id} packs`);
  assertStringArray(scenario.expectedSkills, `${scenario.id} expectedSkills`);
  assertStringArray(scenario.expectedBehaviors, `${scenario.id} expectedBehaviors`);

  if (seen.has(scenario.id)) {
    throw new Error(`Duplicate evaluation scenario: ${scenario.id}`);
  }

  seen.add(scenario.id);
  const resolved = resolveAgentyxConfig(
    { packs: scenario.packs, enable: [], targets: [] },
    builtInPackRegistry,
    builtInSkillRegistry,
  );

  if (scenario.excludedSkills !== undefined) {
    assertStringArray(scenario.excludedSkills, `${scenario.id} excludedSkills`);

    for (const skill of scenario.excludedSkills) {
      if (scenario.expectedSkills.includes(skill)) {
        throw new Error(`${scenario.id} both expects and excludes ${skill}.`);
      }

      if (resolved.skills.includes(skill)) {
        throw new Error(`${scenario.id} must not receive ${skill}, but its packs contribute it.`);
      }
    }
  }

  for (const skill of scenario.expectedSkills) {
    if (!resolved.skills.includes(skill)) {
      throw new Error(`${scenario.id} expects ${skill}, but its packs do not contribute it.`);
    }
  }
}

console.log(`Skill evaluation suite valid: ${scenarios.length} scenarios.`);

const relevancePath = fileURLToPath(
  new URL("../evals/skill-relevance/fixtures.json", import.meta.url),
);
const relevance = validateRelevanceSuite(
  JSON.parse(await readFile(relevancePath, "utf8")),
  builtInSkillRegistry.names,
);

console.log(
  `Skill relevance fixtures valid: ${relevance.skills} Skills, ${relevance.prompts} prompts, ${relevance.scenarios} scenarios. No provider was run.`,
);

const contextChecks = evaluateContextClaims();

console.log(`Context-efficiency checks passed: ${contextChecks}.`);

/** Deterministic claims about the catalog's context footprint. No provider runs. */
function evaluateContextClaims() {
  const resolve = (packs, exclude) =>
    resolveAgentyxConfig(
      { packs, enable: [], targets: [], ...(exclude ? { exclude } : {}) },
      builtInPackRegistry,
      builtInSkillRegistry,
    ).skills;
  const bodies = (skills) =>
    sumMeasures(
      skills.map((name) => measureText(formatSkillMarkdown(builtInSkillRegistry.get(name)))),
    ).bytes;
  const design = ["ui-visual-design", "creative-direction", "web-composition"];
  const checks = {
    "technical projects activate no design Skills": () =>
      !resolve(["technical", "typescript"]).some((name) => design.includes(name)),
    "Skills shared by ui-ux and creative-web appear once": () => {
      const skills = resolve(["ui-ux", "creative-web"]);
      return (
        new Set(skills).size === skills.length &&
        skills.filter((name) => name === "design-system-practice").length === 1
      );
    },
    "efficiency and agentic share one verification Skill": () =>
      resolve(["efficiency", "agentic"]).filter((name) => name === "verification").length === 1,
    "exclusions reduce the static footprint": () =>
      bodies(resolve(["agentic"], { skills: ["planning"] })) < bodies(resolve(["agentic"])),
    "every Skill description says when to load it": () =>
      builtInSkillRegistry.names.every((name) =>
        /\b(use|when)\b/i.test(builtInSkillRegistry.get(name).description),
      ),
    "project instructions are classified resident or unknown, never lazy": () =>
      builtInAdapterRegistry.ids.every((id) =>
        ["resident", "unknown"].includes(
          builtInAdapterRegistry.get(id).capabilities.context.instructions.loading,
        ),
      ),
    "Skill body loading follows adapter data": () =>
      builtInAdapterRegistry.get("claude").capabilities.context.skillBody === "on-demand" &&
      builtInAdapterRegistry.get("kimi").capabilities.context.skillBody === "unknown",
    "dormant candidates require an observable provider": () =>
      computeUtilization({
        observations: [],
        providers: [{ id: "codex", skills: false, mcp: true, observing: true }],
        targets: ["codex"],
        capabilities: [{ kind: "skill", name: "planning", packs: ["agentic"] }],
        resolvedPacks: ["agentic"],
        currentBaseline: "0".repeat(16),
      }).capabilities[0].state === "unobservable",
  };

  for (const [name, check] of Object.entries(checks)) {
    if (!check()) throw new Error(`Context-efficiency check failed: ${name}.`);
  }

  return Object.keys(checks).length;
}

function assertNonEmptyString(value, name) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${name} must be a non-empty string.`);
  }
}

function assertStringArray(value, name) {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.some((item) => typeof item !== "string")
  ) {
    throw new Error(`${name} must be a non-empty string array.`);
  }
}
