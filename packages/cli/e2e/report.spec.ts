import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { LONG_SKILL, LONG_SKILL_PATH, reportFile } from "./fixture.js";

/**
 * AGX-AUD-004. The report's tables used to fit a narrow screen by shrinking their columns until
 * names, paths and diagnostic codes wrapped a few characters per line. They now keep a readable
 * minimum width inside labelled, keyboard-scrollable regions.
 */

const VIEWPORTS = [
  { name: "320", width: 320, height: 640 },
  { name: "390", width: 390, height: 844 },
  { name: "768", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 900 },
] as const;

const REPORT_FILE = reportFile();
const url = pathToFileURL(REPORT_FILE).href;

/** Opens the report offline and records every request it makes. */
async function open(page: Page): Promise<{ requests: string[]; errors: string[] }> {
  const requests: string[] = [];
  const errors: string[] = [];

  page.on("request", (request) => requests.push(request.url()));
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  await page.context().setOffline(true);
  await page.goto(url);
  await expect(page.locator("#harness-count")).toContainText("capabilities shown");

  return { requests, errors };
}

/** Body cells holding real text that are too narrow to read: the shape of the defect. */
function crushedCells(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll("tbody th, tbody td")]
      .filter((cell) => {
        const text = (cell.textContent ?? "").trim();
        const longestWord = Math.max(0, ...text.split(/\s+/).map((word) => word.length));

        // A cell narrower than ~7 characters of its own text has to break words mid-way.
        return (
          cell.getClientRects().length > 0 &&
          longestWord > 8 &&
          cell.getBoundingClientRect().width < 64
        );
      })
      .map((cell) => (cell.textContent ?? "").trim().slice(0, 40)),
  );
}

/** How many lines an element's text occupies. */
function lineCount(page: Page, text: string): Promise<number> {
  return page.evaluate((needle) => {
    const element = [...document.querySelectorAll("tbody code, tbody th")].find(
      (candidate) => (candidate.textContent ?? "").trim() === needle,
    );

    if (element === undefined) return -1;

    const style = getComputedStyle(element);
    const lineHeight =
      Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.55;

    return Math.round(element.getBoundingClientRect().height / lineHeight);
  }, text);
}

for (const viewport of VIEWPORTS) {
  test.describe(`report at ${viewport.name}px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("keeps dense tables readable without page overflow", async ({ page }) => {
      const { requests, errors } = await open(page);

      expect(await crushedCells(page)).toEqual([]);
      // Long identifiers wrap at sensible boundaries, never a few characters at a time.
      expect(await lineCount(page, LONG_SKILL_PATH)).toBeGreaterThan(0);
      // The 113-character path breaks only at "/" and "-": a handful of lines, not one per few
      // characters (it took more than twenty before).
      expect(await lineCount(page, LONG_SKILL_PATH)).toBeLessThanOrEqual(6);
      expect(await lineCount(page, "package_json_missing")).toBe(1);

      // The page itself never scrolls sideways; only the table regions do.
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      ).toBeLessThanOrEqual(0);

      // Offline and self-contained: the one request is the file itself.
      expect(requests).toEqual([url]);
      expect(errors).toEqual([]);
    });

    test("keeps every value in the document", async ({ page }) => {
      await open(page);

      const html = await readFile(REPORT_FILE, "utf8");

      for (const value of [
        LONG_SKILL,
        LONG_SKILL_PATH,
        ".claude/skills/engineering-principles/SKILL.md",
        ".codex/hooks.json",
        "package_json_missing",
        "Codex",
        "Kimi Code",
        "Qwen Code",
      ]) {
        expect(html, value).toContain(value);
        await expect(page.getByText(value, { exact: true }).first(), value).toBeAttached();
      }

      // Nothing is clipped or truncated: no cell hides overflowing text.
      expect(
        await page.evaluate(
          () =>
            [...document.querySelectorAll("tbody th, tbody td, tbody code")].filter((cell) => {
              const style = getComputedStyle(cell);

              return style.textOverflow === "ellipsis" || style.overflow === "hidden";
            }).length,
        ),
      ).toBe(0);

      for (const table of ["Context measurements", "Provider loading model"]) {
        await expect(
          page.getByRole("region", { name: table }).locator("tbody tr").first(),
        ).toBeAttached();
      }
    });

    test("lets the keyboard reach and scroll every overflowing table", async ({ page }) => {
      await open(page);

      const regions = page.locator(".scroll");
      const count = await regions.count();

      expect(count).toBeGreaterThanOrEqual(9);

      for (let index = 0; index < count; index += 1) {
        const region = regions.nth(index);

        await expect(region).toHaveAttribute("role", "region");
        await expect(region).toHaveAttribute("tabindex", "0");
        expect((await region.getAttribute("aria-label"))?.length).toBeGreaterThan(3);
      }

      const lock = page.getByRole("region", { name: "Skill files recorded in the lock" });
      const overflows = await lock.evaluate((node) => node.scrollWidth > node.clientWidth);

      expect(overflows).toBe(viewport.width < 768);

      if (overflows) {
        // The hint is visible exactly when there is something to scroll to.
        await expect(lock.locator(".swipe")).toBeVisible();
        await lock.focus();
        await expect(lock).toBeFocused();
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("ArrowRight");
        await expect.poll(() => lock.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0);
        // Scrolling the region leaves the page where it was.
        expect(await page.evaluate(() => window.scrollX)).toBe(0);
      } else {
        await expect(lock.locator(".swipe")).toBeHidden();
      }
    });

    for (const scheme of ["light", "dark"] as const) {
      test(`has no accessibility violations in ${scheme} mode`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
        await open(page);

        const results = await new AxeBuilder({ page }).analyze();

        expect(
          results.violations.map((violation) => `${violation.impact}: ${violation.id}`),
        ).toEqual([]);
      });
    }

    test("filters capabilities and toggles the theme", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await open(page);

      await page.locator("#harness-search").fill(LONG_SKILL.slice(0, 24));
      await expect(page.locator("#harness-count")).toContainText("1 of ");
      await expect(page.locator("tr[data-capability]:not([hidden])")).toHaveCount(1);
      expect(await crushedCells(page)).toEqual([]);

      await page.locator("#harness-search").fill("no-capability-matches-this");
      await expect(page.locator("#harness-empty")).toBeVisible();
      await page.locator("#harness-search").fill("");

      const toggle = page.locator("#theme-toggle");
      const before = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);

      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-pressed", /true|false/);
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe(
        before,
      );
    });
  });
}

test("the layout is CSS only: the same bytes render at every width", async ({ browser }) => {
  // Determinism is a property of the generated file, so nothing may be rewritten at load time.
  const html = await readFile(REPORT_FILE, "utf8");

  expect(html).not.toMatch(/<link\b|src="http|@import|url\(http/);
  expect(html).toContain("default-src 'none'");

  for (const viewport of VIEWPORTS) {
    const context = await browser.newContext({ viewport, javaScriptEnabled: false });
    const page = await context.newPage();

    await page.goto(url);
    // Without scripts the tables are just as readable: the fix does not depend on JavaScript.
    expect(await crushedCells(page), viewport.name).toEqual([]);
    await context.close();
  }
});
