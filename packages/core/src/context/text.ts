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
