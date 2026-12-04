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
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

export function findTextOverlaps(sources: readonly OverlapSource[]): TextOverlap[] {
  const blocks = new Map<string, Set<string>>();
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
    for (const block of source.text.split(/\r?\n\s*\r?\n/).map(normalize)) {
      if (block.length >= REPEATED_BLOCK_MIN_CHARACTERS) {
        blocks.set(block, (blocks.get(block) ?? new Set()).add(source.id));
      }
    }
  }

  const repeated = new Map<string, TextOverlap>();

  for (const [block, ids] of blocks) {
    if (ids.size < 2) continue;

    const names = [...ids].sort();
    const key = names.join("\0");
    const previous = repeated.get(key)?.characters ?? 0;

    repeated.set(key, {
      kind: "repeated-block",
      sources: names,
      characters: previous + block.length,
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
        });
      }
    }
  }

  return [...repeated.values(), ...substantial].sort((a, b) =>
    `${a.kind}${a.sources.join()}`.localeCompare(`${b.kind}${b.sources.join()}`, "en"),
  );
}
