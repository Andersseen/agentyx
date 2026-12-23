import type { InstalledSkillInspection, InstalledSkillStatus } from "@agentyx/adapters";
import {
  type BudgetItem,
  type BudgetMeasurement,
  type EvidenceClass,
  hashContent,
  measureText,
  sumMeasures,
  type TextMeasure,
} from "@agentyx/core";

export interface AuditInstalledFile {
  readonly path: string;
  readonly skill: string;
  readonly role: "skill" | "reference";
  readonly targets: readonly string[];
  readonly ownership: "managed" | "unmanaged" | "unknown";
  readonly status: InstalledSkillStatus;
  readonly reason: string | null;
  /** Sizes only. `null` means "nothing expected here", never zero. */
  readonly expected: AuditFileSizes | null;
  /** `null` when the file is absent or could not be read; `status` says which. */
  readonly installed: AuditFileSizes | null;
}

export interface AuditFileSizes {
  readonly fileBytes: number;
  /** `null` when the frontmatter could not be interpreted, or for a reference. */
  readonly metadataBytes: number | null;
  readonly bodyBytes: number | null;
}

/** A sum that says whether every part of it could be measured. */
export interface AuditTotal {
  /** What was measured. A lower bound when `complete` is false. */
  readonly bytes: number;
  readonly complete: boolean;
}

export interface AuditInstalledProvider {
  readonly id: string;
  /** Skill directories this provider lists, managed or not, that hold a readable `SKILL.md`. */
  readonly skills: number;
  readonly expected: { readonly metadataBytes: number; readonly bodyBytes: number };
  readonly metadata: AuditTotal;
  readonly bodies: AuditTotal;
  readonly references: AuditTotal;
  /** Installed minus expected, or `null` when an installed size is unknown. */
  readonly difference: { readonly metadataBytes: number; readonly bodyBytes: number } | null;
  readonly statuses: Readonly<Partial<Record<InstalledSkillStatus, number>>>;
  /** What of this reaches a model at run time. Agentyx does not observe it. */
  readonly runtimeContext: "unknown";
}

export interface AuditInstalled {
  readonly evidence: EvidenceClass;
  /** Every file once, however many providers read it. */
  readonly physical: AuditTotal & { readonly files: number };
  /** Every distinct content once, however many directories hold a copy. */
  readonly distinct: AuditTotal & { readonly files: number };
  readonly unmanaged: AuditTotal & { readonly files: number };
  readonly providers: readonly AuditInstalledProvider[];
  /** Skills whose copies differ from one provider directory to another. */
  readonly divergentSkills: readonly string[];
  readonly files: readonly AuditInstalledFile[];
}

export function summarizeInstalled(
  { files, contents }: InstalledSkillInspection,
  targets: readonly string[],
): AuditInstalled {
  const present = files.filter((file) => file.installed !== null || file.status === "unreadable");
  const distinct = new Map<string, (typeof present)[number]>();
  const variants = new Map<string, { skill: string; hashes: Set<string> }>();

  for (const file of present) {
    const text = contents.get(file.path);

    distinct.set(text === undefined ? `path:${file.path}` : hashContent(text), file);

    if (text !== undefined) {
      const key = file.path.slice(file.path.lastIndexOf(`/${file.skill}/`));
      const known = variants.get(key) ?? { skill: file.skill, hashes: new Set<string>() };

      known.hashes.add(hashContent(text));
      variants.set(key, known);
    }
  }

  const count = (items: readonly (typeof present)[number][]) => ({
    files: items.length,
    ...total(items.map((file) => file.installed?.file)),
  });

  return {
    evidence: "exact-static",
    physical: count(present),
    distinct: count([...distinct.values()]),
    unmanaged: count(present.filter((file) => file.ownership === "unmanaged")),
    providers: targets.map((id): AuditInstalledProvider => {
      const own = files.filter((file) => file.targets.includes(id));
      const skills = own.filter((file) => file.role === "skill");
      const onDisk = skills.filter((file) => present.includes(file));
      const metadata = total(onDisk.map((file) => file.installed?.metadata));
      const bodies = total(onDisk.map((file) => file.installed?.body));
      const expected = {
        metadataBytes: sumMeasures(skills.flatMap((file) => file.expected?.metadata ?? [])).bytes,
        bodyBytes: sumMeasures(skills.flatMap((file) => file.expected?.body ?? [])).bytes,
      };
      const statuses: Partial<Record<InstalledSkillStatus, number>> = {};

      for (const file of own) statuses[file.status] = (statuses[file.status] ?? 0) + 1;

      return {
        id,
        skills: onDisk.filter((file) => file.installed !== null).length,
        expected,
        metadata,
        bodies,
        references: total(
          own
            .filter((file) => file.role === "reference" && present.includes(file))
            .map((file) => file.installed?.file),
        ),
        difference:
          metadata.complete && bodies.complete
            ? {
                metadataBytes: metadata.bytes - expected.metadataBytes,
                bodyBytes: bodies.bytes - expected.bodyBytes,
              }
            : null,
        statuses,
        runtimeContext: "unknown",
      };
    }),
    divergentSkills: [
      ...new Set(
        [...variants.values()].flatMap((item) => (item.hashes.size > 1 ? [item.skill] : [])),
      ),
    ].sort(),
    files: files.map((file) => ({
      path: file.path,
      skill: file.skill,
      role: file.role,
      targets: file.targets,
      ownership: file.ownership,
      status: file.status,
      reason: file.reason,
      expected: sizes(file.expected),
      installed: sizes(file.installed),
    })),
  };
}

function sizes(measure: InstalledSkillInspection["files"][number]["expected"]) {
  return measure === null
    ? null
    : {
        fileBytes: measure.file.bytes,
        metadataBytes: measure.metadata?.bytes ?? null,
        bodyBytes: measure.body?.bytes ?? null,
      };
}

function total(measures: readonly (TextMeasure | null | undefined)[]): AuditTotal {
  const known = measures.filter((measure) => measure !== null && measure !== undefined);

  return { bytes: sumMeasures(known).bytes, complete: known.length === measures.length };
}

export interface BudgetSources {
  readonly skills: readonly { name: string; metadata: TextMeasure; body: TextMeasure }[];
  readonly installed: AuditInstalled;
  readonly instructions: readonly {
    readonly path: string;
    readonly bytes: number;
    readonly providers: readonly { readonly id: string; readonly loading: string }[];
  }[];
  readonly providers: readonly string[];
}

/** Everything a budget can be compared with: the configuration, then each provider's own files. */
export function budgetMeasurements(sources: BudgetSources): BudgetMeasurement[] {
  const { skills, installed, instructions, providers } = sources;
  const bodies = skills.map((skill) => ({ name: skill.name, bytes: skill.body.bytes }));
  const perProvider = installed.providers.flatMap(({ id }): BudgetMeasurement[] => {
    const own = installed.files.filter(
      (file) =>
        file.role === "skill" &&
        file.targets.includes(id) &&
        (file.installed !== null || file.status === "unreadable"),
    );

    if (own.length === 0) return [];

    const items = (key: "metadataBytes" | "bodyBytes"): BudgetItem[] =>
      own.map((file) => ({ name: file.path, bytes: file.installed?.[key] ?? null }));

    return [
      { metric: "catalogBytes", provider: id, basis: "installed", items: items("metadataBytes") },
      { metric: "skillBodyBytes", provider: id, basis: "installed", items: items("bodyBytes") },
      {
        metric: "totalSkillBodyBytes",
        provider: id,
        basis: "installed",
        items: items("bodyBytes"),
      },
    ];
  });

  return [
    {
      metric: "catalogBytes",
      provider: null,
      basis: "expected",
      items: skills.map((skill) => ({ name: skill.name, bytes: skill.metadata.bytes })),
    },
    { metric: "skillBodyBytes", provider: null, basis: "expected", items: bodies },
    { metric: "totalSkillBodyBytes", provider: null, basis: "expected", items: bodies },
    ...perProvider,
    ...providers.map(
      (id): BudgetMeasurement => ({
        metric: "residentInstructionBytes",
        provider: id,
        basis: "project",
        items: instructions.flatMap((file): BudgetItem[] => {
          const loading = file.providers.find((use) => use.id === id)?.loading;

          // Scoped files are not always loaded; a file whose loading is undocumented might be.
          return loading === "resident"
            ? [{ name: file.path, bytes: file.bytes }]
            : loading === "unknown"
              ? [{ name: file.path, bytes: null }]
              : [];
        }),
      }),
    ),
  ];
}

/** Size of a Skill's references, which providers read only when `SKILL.md` points to them. */
export function measureReferences(references: readonly { readonly content: string }[] | undefined) {
  const items = references ?? [];

  return {
    count: items.length,
    bytes: sumMeasures(items.map((reference) => measureText(reference.content))).bytes,
  };
}
