import { expect, test } from "@playwright/test";

for (const path of ["/skills", "/skills/planning"]) {
  test(`${path} leads to the pack catalogue`, async ({ page }) => {
    await page.goto(path);

    await expect(page).toHaveURL(/\/packs\/?$/);
    await expect(
      page.getByRole("heading", { name: "Pick capabilities with a purpose." }),
    ).toBeVisible();
  });
}

test("an unknown address explains itself and leads somewhere useful", async ({ page }) => {
  await page.goto("/no-such-page");

  await expect(
    page.getByRole("heading", { level: 1, name: "There is no page here." }),
  ).toBeVisible();
  await expect(page).toHaveTitle(/Page not found/);
  await expect(page.locator("main")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );

  // Reachable and operable with the keyboard alone.
  const catalogue = page.getByRole("main").getByRole("link", { name: /Packs and the Skills/ });
  await catalogue.focus();
  await expect(catalogue).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/packs\/?$/);
});
