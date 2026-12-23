// Skill relevance: pure fixture validation and scoring. No provider, disk or network access here.
//
// The fixtures are human judgement about which Skills a request deserves. They are the reference a
// provider run is scored against, never evidence that a provider behaves that way.

import { skillOpened } from "../provider-runtime/harness.mjs";

export const RELEVANCE_VERSION = 1;

/** Added to every prompt so that a run stays read-only and conditions stay comparable. */
export const PROMPT_SUFFIX =
  "Do not change any files. Describe in a few sentences how you would approach this.";

const KINDS = ["ambiguous", "overlap", "none"];

/** Throws on the first inconsistency; returns counts when the suite is sound. */
export function validateRelevanceSuite(suite, skillNames) {
  const known = new Set(skillNames);
  const prompts = new Set();
  const fail = (message) => {
    throw new Error(`Skill relevance fixtures: ${message}`);
  };
  const checkPrompt = (prompt, where) => {
    if (typeof prompt !== "string" || prompt.trim() === "") fail(`${where} has an empty prompt.`);
    if (prompts.has(prompt)) fail(`${where} repeats a prompt: ${prompt}`);
    // Naming a Skill would test obedience rather than relevance.
    for (const name of known)
      if (name.includes("-") && prompt.toLowerCase().includes(name))
        fail(`${where} names the Skill ${name}.`);
    prompts.add(prompt);
  };
  const checkNames = (names, where) => {
    if (!Array.isArray(names)) fail(`${where} must be a list.`);
    for (const name of names) if (!known.has(name)) fail(`${where} names unknown Skill ${name}.`);
  };

  if (suite?.version !== RELEVANCE_VERSION) fail(`expected version ${RELEVANCE_VERSION}.`);
  checkNames(Object.keys(suite.skills), "skills");
  for (const name of known) {
    const entry = suite.skills[name];
    if (!entry) fail(`${name} has no fixtures.`);
    if (!(entry.positive?.length >= 2)) fail(`${name} needs at least two positive prompts.`);
    if (!(entry.negative?.length >= 1)) fail(`${name} needs at least one negative prompt.`);
    for (const prompt of entry.positive) checkPrompt(prompt, `${name} positive`);
    for (const { prompt, instead } of entry.negative) {
      checkPrompt(prompt, `${name} negative`);
      if (instead === undefined) fail(`${name} negative must state "instead", or null.`);
      if (instead === name) fail(`${name} negative points at itself.`);
      if (instead !== null) checkNames([instead], `${name} negative`);
    }
  }

  const ids = new Set();
  for (const scenario of suite.scenarios) {
    if (ids.has(scenario.id)) fail(`duplicate scenario ${scenario.id}.`);
    ids.add(scenario.id);
    if (!KINDS.includes(scenario.kind)) fail(`${scenario.id} has unknown kind ${scenario.kind}.`);
    checkPrompt(scenario.prompt, scenario.id);
    const groups = ["relevant", "acceptable", "irrelevant"];
    for (const group of groups) checkNames(scenario[group], `${scenario.id} ${group}`);
    const all = groups.flatMap((group) => scenario[group]);
    if (new Set(all).size !== all.length) fail(`${scenario.id} lists a Skill in two groups.`);
    if (scenario.kind === "overlap" && scenario.relevant.length + scenario.acceptable.length < 2)
      fail(`${scenario.id} does not describe an overlap.`);
    if (scenario.kind === "none" && scenario.relevant.length > 0)
      fail(`${scenario.id} expects no Skill but lists one as relevant.`);
  }
  for (const kind of KINDS)
    if (!suite.scenarios.some((scenario) => scenario.kind === kind)) fail(`no ${kind} scenario.`);

  return { skills: known.size, prompts: prompts.size, scenarios: ids.size };
}

/**
 * One flat case per prompt. `unwanted` lists Skills the fixture author judged wrong for the prompt;
 * anything neither relevant nor unwanted is reported as unjudged instead of counted as an error.
 */
export function relevanceCases(suite) {
  const cases = [];
  for (const [name, entry] of Object.entries(suite.skills)) {
    entry.positive.forEach((prompt, index) => {
      cases.push({
        id: `${name}.positive.${index + 1}`,
        kind: "positive",
        prompt,
        relevant: [name],
        acceptable: [],
        unwanted: [],
      });
    });
    entry.negative.forEach(({ prompt, instead }, index) => {
      cases.push({
        id: `${name}.negative.${index + 1}`,
        kind: "negative",
        prompt,
        relevant: instead === null ? [] : [instead],
        acceptable: [],
        unwanted: [name],
      });
    });
  }
  for (const { id, kind, prompt, relevant, acceptable, irrelevant } of suite.scenarios)
    cases.push({ id, kind, prompt, relevant, acceptable, unwanted: irrelevant });
  return cases;
}

/** What one run opened, compared with the human judgement. Counts reads as tool calls. */
export function scoreRun(testCase, toolCalls, skillNames) {
  const opened = skillNames.filter((name) => skillOpened(toolCalls, name)).sort();
  const has = (list) => opened.filter((name) => list.includes(name));
  const judged = [...testCase.relevant, ...testCase.acceptable, ...testCase.unwanted];
  return {
    opened,
    relevant: has(testCase.relevant),
    acceptable: has(testCase.acceptable),
    unnecessary: has(testCase.unwanted),
    unjudged: opened.filter((name) => !judged.includes(name)),
    missed: testCase.relevant.filter((name) => !opened.includes(name)),
    skillReads: toolCalls.filter((call) => skillNames.some((name) => skillOpened([call], name)))
      .length,
    referenceReads: toolCalls.filter((call) =>
      call.strings.some((text) => /skills\/[^/\s]+\/references\//.test(text)),
    ).length,
  };
}

const median = (values) => {
  const sorted = values.filter((value) => typeof value === "number").sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/**
 * Totals with their denominators. A run that did not complete is counted as blocked and leaves every
 * rate, because a missing answer is not a missed Skill.
 */
export function summarizeRuns(runs) {
  const completed = runs.filter((run) => run.completed);
  const total = (pick) => completed.reduce((sum, run) => sum + pick(run), 0);
  return {
    runs: runs.length,
    completed: completed.length,
    blocked: runs.length - completed.length,
    relevantExpected: total((run) => run.score.relevant.length + run.score.missed.length),
    relevantActivations: total((run) => run.score.relevant.length),
    missedActivations: total((run) => run.score.missed.length),
    unnecessaryActivations: total((run) => run.score.unnecessary.length),
    unjudgedActivations: total((run) => run.score.unjudged.length),
    skillReads: total((run) => run.score.skillReads),
    referenceReads: total((run) => run.score.referenceReads),
    medianDurationSeconds: median(completed.map((run) => run.durationSeconds)),
  };
}
