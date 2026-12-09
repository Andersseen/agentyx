import { join } from "node:path";

/** Set by global setup, which Playwright runs before any worker starts. */
export const FIXTURE_ENV = "AGENTYX_REPORT_E2E_DIR";

/** The fixture project global setup built, and the report it wrote there. */
export function reportFile(): string {
  const dir = process.env[FIXTURE_ENV];

  if (dir === undefined) {
    throw new Error(`${FIXTURE_ENV} is not set: the report fixture was not built.`);
  }

  return join(dir, "agentyx-report.html");
}

/** A local Skill whose name and path are long enough to stress every table that shows them. */
export const LONG_SKILL =
  "extraordinarily-long-local-skill-name-for-responsive-report-table-regression";
export const LONG_SKILL_PATH = `.agents/skills/${LONG_SKILL}/SKILL.md`;
