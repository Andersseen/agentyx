import { section } from "../output.js";
import type { AuditTotal } from "./installed.js";
import type { AuditReport } from "./model.js";

export function renderAuditText(report: AuditReport): string {
  const { skills, harness, observations } = report;
  const footprint = harness.footprint;
  const dormant = observations.capabilities.filter((item) => item.state === "dormant-candidate");

  return [
    "Context audit — sizes are static bytes, not tokens.",
    section("Project instructions", [
      ...report.instructions.files.map(
        (file) =>
          `${file.path}: ${file.bytes} bytes, ${file.lines} lines — ${file.providers
            .map((use) => `${use.id} ${use.loading}`)
            .join(", ")}`,
      ),
      ...report.providers.map(
        (provider) =>
          `${provider.name}: ${provider.instructions.residentBytes} resident, ${provider.instructions.scopedBytes} scoped, ${provider.instructions.unknownLoadingBytes} unknown loading (bytes)`,
      ),
    ]),
    section(
      "Harness footprint",
      footprint === null
        ? ["no .agentyx.json: no harness to measure"]
        : [
            `installation: ${report.project.installation}`,
            `packs: ${footprint.packs.resolved} · skills: ${footprint.skills} · MCP: ${footprint.mcp.active} · hooks: ${footprint.hooks.active} · agents: ${footprint.agents.active}`,
            ...harness.packs.map(
              (pack) =>
                `${pack.name}: ${pack.skills.length} skill(s)${pack.sharedSkills.length > 0 ? `, ${pack.sharedSkills.length} shared` : ""}${pack.recommended ? "" : " (not auto-recommended)"}`,
            ),
          ],
    ),
    section("Skill catalog (expected from configuration)", [
      `${skills.count} skill(s); names and descriptions: ${skills.metadata.bytes} bytes`,
    ]),
    section("Lazy-loaded content (expected from configuration)", [
      `Skill bodies: ${skills.count} file(s), ${skills.bodies.bytes} bytes, ${skills.bodies.lines} lines`,
      "whether a body loads on demand depends on the provider (below)",
    ]),
    section("Installed Skills (on disk)", installedLines(report)),
    section("Context budget", budgetLines(report)),
    section(
      "MCP context surface",
      report.mcp.servers.map(
        (server) =>
          `${server.name}: ${server.contextCost ?? "unclassified"} (qualitative; definition size unavailable)`,
      ),
    ),
    section(
      "Provider loading behavior (from provider documentation)",
      report.providers.map(
        ({ name, loading }) =>
          `${name}: catalog ${loading.skillCatalog}, bodies ${loading.skillBody}, MCP ${loading.mcpDefinitions}, context visibility ${loading.visibility}${loading.inspectionCommand === null ? "" : ` (${loading.inspectionCommand})`}`,
      ),
    ),
    section("Runtime observations", [
      `current-harness sessions: ${observations.currentBaselineSessions}`,
      ...observations.providers.map(
        (provider) =>
          `${provider.id}: Skill use ${provider.skillUseObservable ? "observable" : "unobservable"}, observer ${provider.coverage}, ${provider.currentBaselineSessions} session(s)`,
      ),
      ...dormant.map(
        (item) =>
          `${item.kind} ${item.name}: dormant candidate (0 of ${item.eligibleSessions} eligible sessions)`,
      ),
      ...report.measurements
        .filter((measurement) => measurement.evidence === "provider-reported")
        .map(
          (measurement) =>
            `${measurement.provider}: ${measurement.tokens} tokens (provider-reported, resumed session)`,
        ),
      "fresh-session context: unavailable (Agentyx starts no model)",
    ]),
    section(
      "Recommendations",
      report.recommendations.map((item) => `[${item.code}] ${item.message}`),
    ),
  ].join("\n\n");
}

const amount = (total: AuditTotal): string =>
  `${total.complete ? "" : "at least "}${total.bytes} bytes${total.complete ? "" : " (some sizes unknown)"}`;

const signed = (bytes: number): string => (bytes > 0 ? `+${bytes}` : String(bytes));

function installedLines({ installed }: AuditReport): string[] {
  if (installed.files.every((file) => file.installed === null && file.status !== "unreadable")) {
    const missing = installed.files.filter((file) => file.status === "missing").length;

    return [missing > 0 ? `none; ${missing} managed file(s) missing` : "none installed"];
  }

  return [
    `on disk: ${installed.physical.files} file(s), ${amount(installed.physical)}, each path counted once`,
    `distinct content: ${installed.distinct.files} file(s), ${amount(installed.distinct)}`,
    ...(installed.unmanaged.files > 0
      ? [
          `not managed by Agentyx: ${installed.unmanaged.files} file(s), ${amount(installed.unmanaged)}`,
        ]
      : []),
    ...installed.providers.map(
      (provider) =>
        `${provider.id}: ${provider.skills} skill(s); names and descriptions ${amount(provider.metadata)}; bodies ${amount(provider.bodies)}; ${
          provider.difference === null
            ? "difference from expected unknown"
            : `against expected: metadata ${signed(provider.difference.metadataBytes)}, bodies ${signed(provider.difference.bodyBytes)}`
        }`,
    ),
    ...installed.files
      .filter((file) => !["matching", "extra", "not-installed"].includes(file.status))
      .map(
        (file) =>
          `${file.status}: ${file.path}${
            file.expected !== null && file.installed !== null
              ? ` (${signed(file.installed.fileBytes - file.expected.fileBytes)} bytes)`
              : file.reason === null
                ? ""
                : ` (${file.reason}; size unknown)`
          }`,
      ),
    ...(installed.divergentSkills.length > 0
      ? [`copies differ between providers: ${installed.divergentSkills.join(", ")}`]
      : []),
    "how much of this reaches a model at run time is unknown",
  ];
}

function budgetLines({ budget }: AuditReport): string[] {
  if (budget === null) return ["not configured (set contextBudget in .agentyx.json)"];

  return [
    `${budget.status}; on exceeded: ${budget.onExceeded}`,
    ...budget.checks.flatMap((check) => [
      `${check.status}: ${check.metric}, ${check.basis}${check.provider === null ? "" : `, ${check.provider}`}: ${
        check.actualBytes === null ? "unknown" : check.actualBytes
      } of ${check.limitBytes} bytes${
        check.undetermined.length > 0 ? ` (size unknown: ${check.undetermined.join(", ")})` : ""
      }`,
      ...check.affected.map((item) => `  ${item.name}: ${item.bytes} bytes`),
      ...(check.action === null ? [] : [`  ${check.action}`]),
    ]),
  ];
}
