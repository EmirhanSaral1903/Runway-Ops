import { expect, test } from "./fixtures";

for (const path of ["/", "/airport/EGLL"]) {
  test(`no horizontal overflow on a phone: ${path}`, async ({ mocked: page }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
