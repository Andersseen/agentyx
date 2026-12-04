import { section } from "../output.js";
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
    section("Skill catalog", [
      `${skills.count} skill(s); names and descriptions: ${skills.metadata.bytes} bytes`,
    ]),
    section("Lazy-loaded content", [
      `Skill bodies: ${skills.count} file(s), ${skills.bodies.bytes} bytes, ${skills.bodies.lines} lines`,
      "whether a body loads on demand depends on the provider (below)",
    ]),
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
