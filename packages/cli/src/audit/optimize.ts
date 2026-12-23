import {
  deriveCapabilityProvenance,
  findInternalRepeats,
  findVerificationOverlaps,
  type OptimizationResult,
  suggestOptimizations,
} from "@agentyx/core";
import type { AuditAnalysis } from "./model.js";

/** Feeds what the audit already measured into the optimizer. Reads nothing itself. */
export function optimizeAudit({
  report,
  texts,
  project,
  harness,
}: AuditAnalysis): OptimizationResult {
  const packs = report.harness.packs.map((pack) => pack.name);
  const provenance =
    project === undefined ? [] : deriveCapabilityProvenance(packs, project.packRegistry);
  // Sources the audit already reports as overlapping do not need a second finding.
  const reported = new Set(report.overlaps.map((overlap) => overlap.sources.join("\0")));

  return suggestOptimizations({
    recommendations: report.recommendations,
    skills: report.skills.items.map((skill) => ({ ...skill, references: skill.references.count })),
    packCapabilities: new Map(
      packs.map((pack) => [
        pack,
        provenance
          .filter((entry) => entry.packs.includes(pack))
          .map((entry) => `${entry.kind}:${entry.name}`),
      ]),
    ),
    internalRepeats: findInternalRepeats(texts),
    verificationOverlaps: findVerificationOverlaps(texts).filter(
      ({ sources }) => !reported.has([...sources].sort().join("\0")),
    ),
    installed: report.installed.files.map((file) => ({
      path: file.path,
      skill: file.skill,
      status: file.status,
      extraBytes: (file.installed?.fileBytes ?? 0) - (file.expected?.fileBytes ?? 0),
    })),
    budget: report.budget,
    utilization: harness.utilization,
  });
}
