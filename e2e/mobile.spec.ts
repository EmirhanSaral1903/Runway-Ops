import { expect, test } from "./fixtures";

for (const path of ["/", "/airport/EGLL", "/compare?a=LTFM&b=EGLL"]) {
  test(`no horizontal overflow on a phone: ${path}`, async ({ mocked: page }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("phones get a light map preview until the interactive map is requested", async ({ mocked: page }) => {
  await page.goto("/airport/EGLL");
  const preview = page.getByTestId("map-preview");
  await expect(preview).toBeVisible();
  await expect(page.locator(".maplibregl-map")).toHaveCount(0);
  await preview.getByRole("button", { name: /Interactive map/ }).click();
  await expect(page.locator(".maplibregl-map")).toHaveCount(1);
  await expect(preview).toHaveCount(0);
});
