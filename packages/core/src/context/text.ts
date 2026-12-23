/**
 * Static text measures. They are bytes, characters and lines — never tokens: Agentyx has no
 * tokenizer for any provider and offers no conversion.
 */
export interface TextMeasure {
  readonly bytes: number;
  readonly characters: number;
  readonly lines: number;
}

export function measureText(content: string): TextMeasure {
  const lines = content === "" ? 0 : content.replace(/\r?\n$/, "").split(/\r?\n/).length;

  return { bytes: Buffer.byteLength(content, "utf8"), characters: [...content].length, lines };
}

export function sumMeasures(measures: readonly TextMeasure[]): TextMeasure {
  return measures.reduce(
    (total, measure) => ({
      bytes: total.bytes + measure.bytes,
      characters: total.characters + measure.characters,
      lines: total.lines + measure.lines,
    }),
    { bytes: 0, characters: 0, lines: 0 },
  );
}

export interface SkillFileMeasure {
  /** The whole file, frontmatter included. */
  readonly file: TextMeasure;
  /** Name plus description, or `null` when the frontmatter does not state both on one line. */
  readonly metadata: TextMeasure | null;
  /** The instructions after the frontmatter, or `null` when there is no frontmatter block. */
  readonly body: TextMeasure | null;
}

/**
 * Measures an installed `SKILL.md` the way the catalog is measured, without validating it.
 *
 * Installed files can be edited or written by someone else, and their frontmatter may use YAML the
 * strict parser refuses. What cannot be read simply stays `null`; it is never counted as zero.
 */
export function measureSkillFile(text: string): SkillFileMeasure {
  const file = measureText(text);
  const match = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(text);

  if (match === null) return { file, metadata: null, body: null };

  const frontmatter = match[1] ?? "";
  const name = singleLineValue(frontmatter, "name");
  const description = singleLineValue(frontmatter, "description");

  return {
    file,
    metadata:
      name === undefined || description === undefined
        ? null
        : measureText(`${name}\n${description}`),
    body: measureText((match[2] ?? "").trim()),
  };
}

function singleLineValue(frontmatter: string, key: string): string | undefined {
  const lines = frontmatter.split(/\r?\n/);
  const index = lines.findIndex((line) => line.startsWith(`${key}:`));
  const value = (lines[index] ?? "").slice(key.length + 1).trim();

  // A block scalar or a continued value spans lines this function does not interpret.
  if (
    index === -1 ||
    value === "" ||
    /^[>|]/.test(value) ||
    /^\s+\S/.test(lines[index + 1] ?? "")
  ) {
    return undefined;
  }

  const quoted = /^"(.*)"$|^'(.*)'$/.exec(value);

  return quoted?.[1] ?? quoted?.[2] ?? value;
}
