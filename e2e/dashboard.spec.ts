import { LTFJ_ARRIVAL, captureClipboard, expect, mockApis, openAirport, test } from "./fixtures";

test("search finds an airport and opens its dashboard", async ({ mocked: page }) => {
  await page.goto("/");
  const search = page.getByRole("main").getByRole("combobox", { name: "Search airports" });
  await search.fill("sabiha");
  await page.getByRole("option", { name: /LTFJ/ }).click();

  await expect(page).toHaveURL(/\/airport\/LTFJ$/);
  await expect(page.getByRole("heading", { level: 1, name: "LTFJ" })).toBeVisible();
  // The mocked METAR (240/12) makes runway 24 the recommended direction.
  await expect(page.getByTestId("performance-panel").getByLabel(/^Runway(?! condition)/)).toHaveValue("24L");
});

test("language switch translates the interface", async ({ mocked: page }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: "tr" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hangi pist kullanılıyor — ve neden?");
  await page.getByRole("radio", { name: "en" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Which runway is in use — and why?");
});

test("performance calculator reacts to the runway condition", async ({ mocked: page }) => {
  await openAirport(page, "/airport/LTFJ");
  const panel = page.getByTestId("performance-panel");
  await panel.getByRole("tab", { name: "Landing" }).click();
  await panel.getByLabel("Aircraft type").selectOption("B738");

  const required = panel.getByText(/^Landing distance required/).locator("..");
  await expect(required).toContainText("m");
  const dry = await required.innerText();

  await panel.getByLabel("Runway condition").selectOption("ice");
  await expect(required).not.toHaveText(dry);
  await expect(panel).toContainText(/OK|Marginal|Too short/);
});

test("a shared performance link restores the scenario", async ({ mocked: page }) => {
  await page.goto("/airport/LTFJ?mode=landing&ac=B738&mass=60000&rwy=24R&cond=wet&oat=30&qnh=1005&wdir=200&wspd=8#performance");
  const panel = page.getByTestId("performance-panel");

  await expect(panel.getByText("Opened from a shared link")).toBeVisible();
  await expect(panel.getByRole("tab", { name: "Landing" })).toHaveAttribute("aria-selected", "true");
  await expect(panel.getByLabel("Aircraft type")).toHaveValue("B738");
  await expect(panel.getByLabel(/^Runway(?! condition)/)).toHaveValue("24R");
  await expect(panel.getByLabel("Runway condition")).toHaveValue("wet");
  await expect(panel.getByRole("slider")).toHaveValue("60000");
  await expect(panel.getByLabel("Temperature")).toHaveValue("30");
  await expect(panel).toBeInViewport();
});

test("copy link round-trips the capacity scenario", async ({ mocked: page }) => {
  const copied = await captureClipboard(page);
  await openAirport(page, "/airport/EGLL");
  const panel = page.getByTestId("capacity-panel");
  await panel.getByLabel("Fleet mix").selectOption("hub");
  await panel.getByLabel("Radar minimum").selectOption("2.5");
  await panel.getByRole("button", { name: /Copy link/ }).click();
  await expect(panel.getByRole("button", { name: /Link copied/ })).toBeVisible();

  const url = await copied();
  expect(url).toMatch(/\/airport\/EGLL\?arr=\d+&dep=\d+&fleet=hub&hw=-?\d+&radar=2\.5&roles=.+&seed=1#capacity$/);

  await page.goto(url);
  await expect(panel.getByText("Opened from a shared link")).toBeVisible();
  await expect(panel.getByLabel("Fleet mix")).toHaveValue("hub");
  await expect(panel.getByLabel("Radar minimum")).toHaveValue("2.5");
});

test("an aircraft on final opens the landing calculator for its type", async ({ page }) => {
  await mockApis(page, [LTFJ_ARRIVAL]);
  await openAirport(page, "/airport/LTFJ");

  const row = page.getByRole("row", { name: /PGT123/ });
  await expect(row).toContainText("24L");
  await row.getByRole("button", { name: /Performance/ }).click();

  const panel = page.getByTestId("performance-panel");
  await expect(panel.getByText(/Opened for PGT123 \(A321\), modelled as Airbus A321neo/)).toBeVisible();
  await expect(panel.getByRole("tab", { name: "Landing" })).toHaveAttribute("aria-selected", "true");
  await expect(panel.getByLabel(/^Runway(?! condition)/)).toHaveValue("24L");
  await expect(panel).toBeInViewport();
});

test("unknown airports show the not-found page", async ({ mocked: page }) => {
  await page.goto("/airport/ZZZZ");
  await expect(page.getByText("Airport not found")).toBeVisible();
});

test("wind history shows the runway change and the wind rose", async ({ mocked: page }) => {
  await openAirport(page, "/airport/LTFJ");
  const panel = page.getByTestId("history-panel");
  await expect(panel.getByText("Runway changes")).toBeVisible();
  await expect(panel.locator("dd").first()).toHaveText("1");
  await expect(panel.getByText(/06[LR] → 24[LR]/)).toBeVisible();
  await expect(panel.getByRole("img", { name: "Wind rose" })).toBeVisible();
  await expect(panel).toContainText("28 kt");
});

test("closing a runway shows its impact and is kept in the share link", async ({ mocked: page }) => {
  const copied = await captureClipboard(page);
  await openAirport(page, "/airport/EGLL");
  const panel = page.getByTestId("capacity-panel");
  const first = panel.getByRole("button", { name: "09L/27R" });
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  // The last open runway can't be closed.
  await expect(panel.getByRole("button", { name: "09R/27L" })).toBeDisabled();

  const impact = panel.getByTestId("closure-impact");
  await expect(impact).toContainText("Impact of closing 09L/27R");
  await expect(impact).toContainText("→");

  await panel.getByRole("button", { name: /Copy link/ }).click();
  const url = await copied();
  expect(url).toContain("closed=09L/27R");
  await page.goto(url);
  await expect(panel.getByRole("button", { name: "09L/27R" })).toHaveAttribute("aria-pressed", "true");
});

test("compare page shows two airports side by side", async ({ mocked: page }) => {
  await page.goto("/compare?a=LTFM&b=LTFJ");
  const table = page.getByTestId("compare-table");
  // Both airports get the mocked 240/12 wind, so both use runway 24-ish ends and get a capacity.
  await expect(table.getByText(/movements\/h/)).toHaveCount(2);
  await expect(table.getByRole("columnheader").nth(1)).toHaveText("LTFM");

  await table.getByRole("button", { name: /Swap/ }).click();
  await expect(page).toHaveURL(/\/compare\?a=LTFJ&b=LTFM$/);
  await expect(table.getByRole("columnheader").nth(1)).toHaveText("LTFJ");

  await page.getByRole("combobox", { name: "Second airport" }).fill("heathrow");
  await page.getByRole("option", { name: /EGLL/ }).click();
  await expect(page).toHaveURL(/\/compare\?a=LTFJ&b=EGLL$/);
  await expect(table.getByRole("columnheader").nth(2)).toHaveText("EGLL");
});

test("dashboard links to the comparison and watches for go-arounds", async ({ mocked: page }) => {
  await openAirport(page, "/airport/LTFJ");
  await expect(page.getByTestId("go-arounds")).toContainText("None seen");
  await page.getByRole("link", { name: /Compare/ }).click();
  await expect(page).toHaveURL(/\/compare\?a=LTFJ$/);
  await expect(page.getByTestId("compare-a")).toContainText("LTFJ");
});

test("compare page charts both airports' capacity from their TAFs", async ({ mocked: page }) => {
  // A TAF that keeps the wind of the mocked METAR (240/12) all day.
  const from = Math.floor(Date.now() / 3_600_000) * 3600;
  await page.route("**/api/taf/*", (route) => {
    const icao = route.request().url().split("/").pop()!.toUpperCase();
    route.fulfill({
      json: {
        taf: {
          icao,
          raw: `TAF ${icao} 24012KT CAVOK`,
          issuedAt: new Date(from * 1000).toISOString(),
          validFrom: from,
          validTo: from + 30 * 3600,
          groups: [
            { change: "BASE", from, to: from + 30 * 3600, becomingEnd: null, probability: null, windDir: 240, windSpeedKt: 12, windGustKt: null },
          ],
        },
      },
    });
  });
  await page.goto("/compare?a=LTFM&b=LTFJ");
  const outlook = page.getByTestId("compare-forecast");
  await expect(outlook).toContainText(/Lowest: LTFM \d+\/h at \d\dZ, LTFJ \d+\/h at \d\dZ/);
  await expect(outlook.locator("svg polyline[stroke='#f97316']")).toHaveCount(1);
});
