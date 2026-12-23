import type { Optimization, OptimizationResult } from "@agentyx/core";
import { Command } from "commander";
import type { AuditReport } from "../audit/model.js";
import { optimizeAudit } from "../audit/optimize.js";
import { emit, section, toJson } from "../output.js";
import { analyzeProject } from "./audit.js";

/** Version of the `agentyx optimize --json` contract. */
export const OPTIMIZE_SCHEMA_VERSION = 1;

export interface OptimizeCommandInput {
  readonly cwd: string;
  readonly json: boolean;
}

export async function runOptimizeCommand(input: OptimizeCommandInput): Promise<string> {
  const analysis = await analyzeProject(input.cwd);
  const result = optimizeAudit(analysis);

  return input.json
    ? toJson({
        schemaVersion: OPTIMIZE_SCHEMA_VERSION,
        agentyxVersion: analysis.report.agentyxVersion,
        project: analysis.report.project,
        ...result,
      })
    : render(analysis.report, result);
}

function render(report: AuditReport, result: OptimizationResult): string {
  return [
    "Context optimization — suggestions only; nothing was changed. Sizes are static bytes, not tokens.",
    ...(report.project.configured
      ? []
      : ["No .agentyx.json: only project instructions were read."]),
    result.recommendations.length === 0
      ? section("Suggestions", ["nothing worth changing was found"])
      : result.recommendations.map(renderOptimization).join("\n\n"),
    section(
      "Not evaluated",
      result.notEvaluated.map((item) => `${item.analysis}: ${item.reason}`),
    ),
    ...(result.recommendations.length > 1
      ? ["Estimates can cover the same bytes; do not add them up."]
      : []),
  ].join("\n\n");
}

function renderOptimization(item: Optimization): string {
  const reduction = item.estimatedReduction;

  return section(`[${item.code}] ${item.affected.names.join(", ")}`, [
    `why: ${item.reason}`,
    `do: ${item.action}`,
    `estimated reduction: ${reduction === null ? "depends on the rewrite" : `${reduction.bytes} bytes (${reduction.surface})`} · confidence: ${item.confidence} · evidence: ${item.evidence.class}`,
  ]);
}

export function createOptimizeCommand(): Command {
  return new Command("optimize")
    .description(
      "Suggest ways to reduce static context, with evidence for each. Read-only and offline; it changes nothing.",
    )
    .option("--json", "print the versioned JSON report", false)
    .action(async (options: { json: boolean }) => {
      await emit(() => runOptimizeCommand({ cwd: process.cwd(), json: options.json }));
    });
}
