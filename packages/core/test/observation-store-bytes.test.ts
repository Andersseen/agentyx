import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  compactObservations,
  observationBytes,
  serializeObservation,
} from "../src/harness/store.js";
import {
  type HarnessObservation,
  hashSessionKey,
  MAX_RETAINED_SESSIONS,
  MAX_USAGE_FILE_BYTES,
  OBSERVATION_VERSION,
  readObservations,
  recordObservation,
  resolveUsageFile,
} from "../src/index.js";

/**
 * AGX-AUD-003. The observation store's limits are bytes, so they are checked against the UTF-8
 * size of what is written — not `String.length`, which counts UTF-16 code units and undercounts
 * every character outside ASCII.
 */

const TEXT = {
  ascii: "context7-documentation-lookup",
  cjk: "文档检索服务".repeat(16),
  emoji: "🚀🧪🛠️👩🏽‍💻".repeat(6),
  combining: "éäôñ".repeat(12),
  mixed: "docs-文档-🚀-é-Ωmega-данные",
} as const;

function record(
  session: number,
  capability: string,
  extra: Partial<HarnessObservation> = {},
): HarnessObservation {
  return {
    version: OBSERVATION_VERSION,
    timestamp: new Date(Date.UTC(2026, 0, 1, 0, session)).toISOString(),
    provider: "claude",
    session: hashSessionKey("claude", `s${session}`),
    event: "mcp-used",
    capabilityKind: "mcp",
    capability,
    ...extra,
  };
}

/** The bytes a list occupies once written the way the store writes it. */
function storedBytes(list: readonly HarnessObservation[]): number {
  return Buffer.byteLength(list.map(serializeObservation).join(""), "utf8");
}

describe("observation size is measured in UTF-8 bytes", () => {
  it.each(Object.entries(TEXT))("counts %s text as the bytes it is stored in", (_, text) => {
    const list = [record(1, text), record(2, text)];

    expect(observationBytes(list)).toBe(storedBytes(list));
    expect(observationBytes(list)).toBe(
      Buffer.byteLength(`${JSON.stringify(list[0])}\n${JSON.stringify(list[1])}\n`, "utf8"),
    );
  });

  it("differs from the UTF-16 length for everything but ASCII", () => {
    const units = (text: string) => serializeObservation(record(1, text)).length;

    expect(observationBytes([record(1, TEXT.ascii)])).toBe(units(TEXT.ascii));

    for (const text of [TEXT.cjk, TEXT.emoji, TEXT.combining, TEXT.mixed]) {
      expect(observationBytes([record(1, text)])).toBeGreaterThan(units(text));
    }
  });

  it("reproduces the audit case: a CJK record over the limit is not retained", () => {
    const one = record(1, "文".repeat(100));

    // 100 CJK characters are 100 UTF-16 code units but 300 bytes.
    expect(serializeObservation(one).length).toBeLessThanOrEqual(260);
    expect(storedBytes([one])).toBeGreaterThan(260);
    expect(compactObservations([one], { sessions: 50, bytes: 260 })).toEqual([]);
  });
});

describe("the byte limit", () => {
  it.each(Object.entries(TEXT))(
    "is exact for %s text: fits at the boundary, not one byte under",
    (_, text) => {
      const list = [record(1, text), record(2, text), record(3, text)];
      const exact = storedBytes(list);

      expect(compactObservations(list, { sessions: 50, bytes: exact })).toEqual(list);

      const oneUnder = compactObservations(list, { sessions: 50, bytes: exact - 1 });

      // One byte short: the oldest session goes, whole.
      expect(oneUnder).toEqual(list.slice(1));
      expect(storedBytes(oneUnder)).toBeLessThanOrEqual(exact - 1);
    },
  );

  it("never returns more bytes than the limit, for any text and any limit", () => {
    for (const text of Object.values(TEXT)) {
      const list = Array.from({ length: 12 }, (_, n) => record(n, text));
      const total = storedBytes(list);

      for (let bytes = 0; bytes <= total + 1; bytes += 37) {
        const kept = compactObservations(list, { sessions: 50, bytes });

        expect(storedBytes(kept)).toBeLessThanOrEqual(bytes);
        // The newest sessions are the ones kept, in order.
        expect(kept).toEqual(list.slice(list.length - kept.length));
      }
    }
  });

  it("evicts whole sessions, oldest first", () => {
    const list = [
      record(1, TEXT.cjk, {
        event: "session-start",
        capabilityKind: undefined,
        capability: undefined,
      }),
      record(1, TEXT.cjk),
      record(2, TEXT.emoji),
      record(2, TEXT.mixed),
      record(3, TEXT.cjk),
    ].map((item) => JSON.parse(JSON.stringify(item)) as HarnessObservation);
    const withoutOldest = list.slice(2);
    const kept = compactObservations(list, { sessions: 50, bytes: storedBytes(withoutOldest) });

    expect(kept).toEqual(withoutOldest);
    expect(
      compactObservations(list, { sessions: 50, bytes: storedBytes(withoutOldest) - 1 }),
    ).toEqual(list.slice(4));
  });

  it("collapses duplicates before measuring, so repeats cost one record", () => {
    const repeats = Array.from({ length: 30 }, () => record(1, TEXT.cjk));
    const collapsed = compactObservations(repeats, {
      sessions: 50,
      bytes: storedBytes([{ ...record(1, TEXT.cjk), count: 30 }]),
    });

    expect(collapsed).toEqual([{ ...record(1, TEXT.cjk), count: 30 }]);
  });

  it("applies the session cap as well as the byte cap", () => {
    const list = Array.from({ length: MAX_RETAINED_SESSIONS + 10 }, (_, n) =>
      record(n, TEXT.mixed),
    );
    const bySessions = compactObservations(list);

    expect(bySessions).toHaveLength(MAX_RETAINED_SESSIONS);
    expect(bySessions[0]).toEqual(list[10]);

    const byBytes = compactObservations(list, {
      sessions: MAX_RETAINED_SESSIONS,
      bytes: storedBytes(list.slice(-5)),
    });

    expect(byBytes).toEqual(list.slice(-5));
  });

  it("returns nothing when a single session alone is over the limit", () => {
    expect(compactObservations([record(1, TEXT.cjk)], { sessions: 50, bytes: 10 })).toEqual([]);
  });
});

describe("the stored file", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "agentyx-usage-bytes-"));
    await mkdir(join(dir, ".git"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  async function fileBytes(): Promise<number> {
    const file = await resolveUsageFile(dir);

    return (await readFile(file as string)).byteLength;
  }

  /** A history whose UTF-16 length is under the cap while its UTF-8 size is well over it. */
  function oversizedHistory(): HarnessObservation[] {
    return Array.from({ length: 40 }, (_, session) =>
      Array.from({ length: 16 }, (_, n) => record(session, `${"文".repeat(120)}-${n}`)),
    ).flat();
  }

  it("compacts a history an earlier release left over the cap on the next write", async () => {
    const history = oversizedHistory();
    const text = history.map(serializeObservation).join("");
    const file = (await resolveUsageFile(dir)) as string;

    // The shape of the defect: under the cap in code units, over it in bytes.
    expect(text.length).toBeLessThan(MAX_USAGE_FILE_BYTES);
    expect(Buffer.byteLength(text, "utf8")).toBeGreaterThan(MAX_USAGE_FILE_BYTES);

    await mkdir(join(dir, ".git", "agentyx"), { recursive: true });
    await writeFile(file, text, "utf8");
    await recordObservation(
      dir,
      record(41, TEXT.mixed, {
        event: "session-end",
        capabilityKind: undefined,
        capability: undefined,
      }),
    );

    expect(await fileBytes()).toBeLessThanOrEqual(MAX_USAGE_FILE_BYTES);

    const { observations } = await readObservations(dir);
    const sessions = [...new Set(observations.map((item) => item.session))];

    // The newest sessions survive whole; the oldest went.
    expect(sessions).toContain(hashSessionKey("claude", "s41"));
    expect(sessions).toContain(hashSessionKey("claude", "s39"));
    expect(sessions).not.toContain(hashSessionKey("claude", "s0"));
    expect(
      observations.filter((item) => item.session === hashSessionKey("claude", "s39")),
    ).toHaveLength(16);
  });

  it("stays within the cap after every write of multibyte records", async () => {
    for (let session = 0; session < 70; session += 1) {
      for (const text of Object.values(TEXT)) {
        await recordObservation(
          dir,
          record(session, `${[...text].slice(0, 40).join("")}-${"データ".repeat(20)}`),
        );
      }

      await recordObservation(
        dir,
        record(session, "", {
          event: "session-end",
          capabilityKind: undefined,
          capability: undefined,
        }),
      );

      expect(await fileBytes()).toBeLessThanOrEqual(MAX_USAGE_FILE_BYTES);
    }

    const { observations } = await readObservations(dir);

    expect(new Set(observations.map((item) => item.session)).size).toBeLessThanOrEqual(
      MAX_RETAINED_SESSIONS,
    );
    expect(await fileBytes()).toBe(storedBytes(observations));
  });

  it("skips malformed lines and still honours the cap", async () => {
    const file = (await resolveUsageFile(dir)) as string;
    const valid = oversizedHistory();
    const lines = [
      "not json at all",
      '{"version":2,"capability":"文"',
      JSON.stringify({ ...record(1, TEXT.cjk), prompt: "never stored" }),
      "���",
      ...valid.map((item) => JSON.stringify(item)),
      "",
    ];

    await mkdir(join(dir, ".git", "agentyx"), { recursive: true });
    await writeFile(file, lines.join("\n"), "utf8");
    await recordObservation(
      dir,
      record(41, TEXT.ascii, {
        event: "session-end",
        capabilityKind: undefined,
        capability: undefined,
      }),
    );

    const stored = await readFile(file, "utf8");

    expect(Buffer.byteLength(stored, "utf8")).toBeLessThanOrEqual(MAX_USAGE_FILE_BYTES);
    expect(stored).not.toContain("not json");
    expect(stored).not.toContain("never stored");
    expect(stored.endsWith("\n")).toBe(true);

    for (const line of stored.trimEnd().split("\n")) {
      expect(() => JSON.parse(line)).not.toThrow();
    }
  });
});
