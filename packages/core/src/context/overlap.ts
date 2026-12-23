/**
 * Deterministic textual overlap. It finds text that is literally repeated; it makes no claim that
 * two instructions mean the same thing, and it never returns the text itself.
 */

/** Shorter paragraphs repeat by accident (headings, one-line stock phrases). */
export const REPEATED_BLOCK_MIN_CHARACTERS = 120;
/** Lines shorter than this are ignored when comparing whole documents. */
const SIGNIFICANT_LINE_CHARACTERS = 40;
/** A pair is reported when this share of the smaller document's significant lines is shared. */
export const SUBSTANTIAL_OVERLAP_SHARE = 0.6;
const SUBSTANTIAL_OVERLAP_MIN_LINES = 4;

export interface OverlapSource {
  /** An identifier safe to print: a project-relative path or a capability name. */
  readonly id: string;
  readonly text: string;
}

export interface TextOverlap {
  readonly kind: "repeated-block" | "substantial-overlap";
  /** Two or more source ids, sorted. */
  readonly sources: readonly string[];
  /** Characters of the repeated (normalized) text. */
  readonly characters: number;
  /** UTF-8 bytes that would go away by keeping one copy, counted in the original text. */
  readonly removableBytes: number;
}

const bytesOf = (text: string): number => Buffer.byteLength(text, "utf8");

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function paragraphs(text: string): string[] {
  return text.split(/\r?\n\s*\r?\n/);
}

export function findTextOverlaps(sources: readonly OverlapSource[]): TextOverlap[] {
  /** Normalized block to the smallest original copy in each source. */
  const blocks = new Map<string, Map<string, number>>();
  const lines = sources.map((source) => ({
    id: source.id,
    lines: new Set(
      source.text
        .split(/\r?\n/)
        .map(normalize)
        .filter((line) => line.length >= SIGNIFICANT_LINE_CHARACTERS),
    ),
  }));

  for (const source of sources) {
    for (const raw of paragraphs(source.text)) {
      const block = normalize(raw);

      if (block.length >= REPEATED_BLOCK_MIN_CHARACTERS) {
        const copies = blocks.get(block) ?? new Map<string, number>();
        const bytes = bytesOf(raw.trim());

        blocks.set(block, copies.set(source.id, Math.min(bytes, copies.get(source.id) ?? bytes)));
      }
    }
  }

  const repeated = new Map<string, TextOverlap>();

  for (const [block, copies] of blocks) {
    if (copies.size < 2) continue;

    const names = [...copies.keys()].sort();
    const key = names.join("\0");
    const previous = repeated.get(key)?.characters ?? 0;
    const sizes = [...copies.values()];
    // Whichever copy stays, at least this much goes.
    const removable = sizes.reduce((total, size) => total + size, 0) - Math.max(...sizes);

    repeated.set(key, {
      kind: "repeated-block",
      sources: names,
      characters: previous + block.length,
      removableBytes: (repeated.get(key)?.removableBytes ?? 0) + removable,
    });
  }

  const substantial: TextOverlap[] = [];

  for (const [index, left] of lines.entries()) {
    for (const right of lines.slice(index + 1)) {
      const [small, large] = left.lines.size <= right.lines.size ? [left, right] : [right, left];

      if (left.id === right.id || small.lines.size < SUBSTANTIAL_OVERLAP_MIN_LINES) continue;

      const shared = [...small.lines].filter((line) => large.lines.has(line));

      if (shared.length / small.lines.size >= SUBSTANTIAL_OVERLAP_SHARE) {
        substantial.push({
          kind: "substantial-overlap",
          sources: [left.id, right.id].sort(),
          characters: shared.join("").length,
          removableBytes: bytesOf(shared.join("")),
        });
      }
    }
  }

  return [...repeated.values(), ...substantial].sort((a, b) =>
    `${a.kind}${a.sources.join()}`.localeCompare(`${b.kind}${b.sources.join()}`, "en"),
  );
}

export interface InternalRepeat {
  readonly id: string;
  /** Extra copies beyond the first. */
  readonly copies: number;
  readonly removableBytes: number;
}

/** Long paragraphs a single document contains more than once. */
export function findInternalRepeats(sources: readonly OverlapSource[]): InternalRepeat[] {
  return sources.flatMap((source): InternalRepeat[] => {
    const seen = new Set<string>();
    let copies = 0;
    let removableBytes = 0;

    for (const raw of paragraphs(source.text)) {
      const block = normalize(raw);

      if (block.length < REPEATED_BLOCK_MIN_CHARACTERS) continue;
      if (seen.has(block)) {
        copies += 1;
        removableBytes += bytesOf(raw.trim());
      }
      seen.add(block);
    }

    return copies === 0 ? [] : [{ id: source.id, copies, removableBytes }];
  });
}

/** Fewer shared commands than this is ordinary: most projects name their test command twice. */
export const SHARED_VERIFICATION_COMMANDS = 3;

const COMMAND =
  /^(?:pnpm|npm|npx|yarn|bun|deno|node|cargo|go|make|just|task|python3?|pytest|uv|tox|dotnet|mvn|gradle|\.\/\S+|bundle|rake|mix|composer)\s+\S/;
const VERIFIES =
  /\b(?:test|tests|check|checks|lint|typecheck|build|format|fmt|clippy|verify|e2e)\b/;

export interface VerificationOverlap {
  readonly sources: readonly [string, string];
  readonly commands: number;
}

/**
 * Pairs of documents that spell out the same verification commands.
 *
 * It compares exact commands, never prose: two documents that both say "run the tests and check the
 * types" share vocabulary, not a workflow.
 */
export function findVerificationOverlaps(sources: readonly OverlapSource[]): VerificationOverlap[] {
  const commands = sources.map((source) => ({
    id: source.id,
    commands: verificationCommands(source.text),
  }));

  return commands.flatMap((left, index) =>
    commands.slice(index + 1).flatMap((right): VerificationOverlap[] => {
      const shared = [...left.commands].filter((command) => right.commands.has(command)).length;

      return left.id !== right.id && shared >= SHARED_VERIFICATION_COMMANDS
        ? [{ sources: [left.id, right.id], commands: shared }]
        : [];
    }),
  );
}

function verificationCommands(text: string): Set<string> {
  const fenced = [...text.matchAll(/^```[^\n]*\n([\s\S]*?)^```/gm)].flatMap((match) =>
    (match[1] ?? "").split(/\r?\n/),
  );
  const inline = [...text.matchAll(/`([^`\n]+)`/g)].map((match) => match[1] ?? "");

  return new Set(
    [...fenced, ...inline]
      .map((line) =>
        line
          .replace(/\s+#.*$/, "")
          .replace(/\s+/g, " ")
          .trim(),
      )
      .filter((line) => COMMAND.test(line) && VERIFIES.test(line)),
  );
}
