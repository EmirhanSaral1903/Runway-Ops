import { LTFJ_ARRIVAL, captureClipboard, expect, mockApis, mockChangingTaf, mockSteadyTaf, openAirport, test } from "./fixtures";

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

  const row = page.getByTestId("traffic-panel").getByRole("row", { name: /PGT123/ });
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
  await page.getByRole("main").getByRole("link", { name: /Compare/ }).click();
  await expect(page).toHaveURL(/\/compare\?a=LTFJ$/);
  await expect(page.getByTestId("compare-a")).toContainText("LTFJ");
});

test("compare page charts both airports' capacity from their TAFs", async ({ mocked: page }) => {
  await mockSteadyTaf(page);
  await page.goto("/compare?a=LTFM&b=LTFJ");
  const outlook = page.getByTestId("compare-forecast");
  await expect(outlook).toContainText(/Lowest: LTFM \d+\/h at \d\dZ, LTFJ \d+\/h at \d\dZ/);
  await expect(outlook.locator("svg polyline[stroke='#f97316']")).toHaveCount(1);
});

test("the arrival sequence flags a follower too close behind a heavy", async ({ page }) => {
  // A 777 on a 4 NM final and an A321 only 1.5 NM behind it on the same final.
  const heavy = { ...LTFJ_ARRIVAL, id: "4bb1c3", callsign: "THY7", type: "B77W" };
  const follower = { ...LTFJ_ARRIVAL, lat: LTFJ_ARRIVAL.lat + 0.01096, lon: LTFJ_ARRIVAL.lon + 0.02975, altitudeFt: 2000 };
  await mockApis(page, [follower, heavy]);
  await openAirport(page, "/airport/LTFJ");

  const seq = page.getByTestId("arrival-sequence");
  await expect(seq).toContainText("2 inbound in the next 15 min");
  const rows = seq.getByRole("row");
  await expect(rows.nth(1)).toContainText("THY7");
  await expect(rows.nth(1)).toContainText("final 24L");
  await expect(rows.nth(2)).toContainText("PGT123");
  await expect(seq).toContainText("1 pair(s) closer than wake spacing");
});

test("runway change alerts notify shortly before a forecast change", async ({ page }) => {
  // 15 minutes before the top of the hour; the TAF turns the wind at that hour.
  const changeAt = Math.ceil(Date.now() / 3_600_000 + 1) * 3600;
  await page.clock.setFixedTime(changeAt * 1000 - 15 * 60_000);
  // Record notifications instead of showing them.
  await page.addInitScript(() => {
    const sent: { title: string; body?: string }[] = [];
    (window as unknown as { __sent: typeof sent }).__sent = sent;
    // Permission lives in sessionStorage so it survives the reload, like a real grant.
    class FakeNotification {
      static get permission() {
        return sessionStorage.getItem("fake-permission") ?? "default";
      }
      static async requestPermission() {
        sessionStorage.setItem("fake-permission", "granted");
        return "granted";
      }
      constructor(title: string, options?: NotificationOptions) {
        sent.push({ title, body: options?.body });
      }
    }
    Object.defineProperty(window, "Notification", { value: FakeNotification, configurable: true });
  });
  await mockApis(page);
  await mockChangingTaf(page, changeAt);
  await openAirport(page, "/airport/LTFJ");

  const alerts = page.getByTestId("runway-alerts");
  await alerts.getByRole("button", { name: "Alert me about runway changes" }).click();
  await expect(alerts.getByRole("button", { name: "Runway change alerts on" })).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __sent: { title: string; body?: string }[] }).__sent))
    .toEqual([{ title: "LTFJ: runway change in 15 min", body: expect.stringContaining("24L → 06") }]);

  // The preference survives a reload, and the same change isn't notified twice.
  await page.reload();
  await expect(page.getByTestId("runway-alerts").getByRole("button", { name: "Runway change alerts on" })).toBeVisible();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as { __sent: unknown[] }).__sent)).toEqual([]);
});

test("demo mode replays a recorded busy hour at Heathrow", async ({ mocked: page }) => {
  await page.goto("/");
  await page.getByTestId("home-demo").click();
  await expect(page).toHaveURL(/\/airport\/EGLL\?demo=1$/);

  await expect(page.getByTestId("demo-banner")).toContainText("Traffic recorded at London Heathrow Airport");
  // The recording is busy: dozens of aircraft and a queue of arrivals.
  const nearby = page.getByTestId("traffic-panel").getByText(/\d+ aircraft within 25 NM/);
  await expect(nearby).toBeVisible();
  expect(Number((await nearby.textContent())!.match(/\d+/)![0])).toBeGreaterThan(20);
  await expect(page.getByTestId("arrival-sequence").getByRole("row")).not.toHaveCount(0);
  await expect(page.getByTestId("arrival-sequence")).toContainText(/\d+ inbound in the next 15 min/);

  await page.getByRole("link", { name: "Back to live data" }).click();
  await expect(page).toHaveURL(/\/airport\/EGLL$/);
  await expect(page.getByTestId("demo-banner")).toHaveCount(0);
  await expect(page.getByTestId("demo-enter")).toBeVisible();
});

test("a quiet airport points to the recorded busy hour", async ({ page }) => {
  await mockApis(page, [LTFJ_ARRIVAL]);
  await openAirport(page, "/airport/LTFJ");
  await expect(page.getByTestId("demo-hint").getByRole("link")).toHaveAttribute("href", "/airport/EGLL?demo=1");
});

test("the runway forecast shows a delay outlook from live demand", async ({ page }) => {
  await mockApis(page, [LTFJ_ARRIVAL]);
  await mockSteadyTaf(page);
  await openAirport(page, "/airport/LTFJ");
  const outlook = page.getByTestId("delay-outlook");
  // One aircraft on a 4 NM final is light demand: delays stay low all day.
  await expect(outlook).toContainText(/Demand from live traffic: ≈ \d+ arrivals/);
  await expect(outlook).toContainText("Delays stay low");
  await expect(outlook.getByRole("listitem")).toHaveCount(30);
});

test("the public API documents itself and rejects bad codes", async ({ mocked: page, request }) => {
  // The live embed previews would fetch real weather on the server.
  await page.route("**/embed/**", (route) => route.fulfill({ contentType: "text/html", body: "<p>card</p>" }));
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "API" }).click();
  await expect(page).toHaveURL(/\/developers$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Public API");
  await expect(page.getByText("/api/v1/runway/{icao}")).toBeVisible();

  const unknown = await request.get("/api/v1/runway/ZZZZ");
  expect(unknown.status()).toBe(404);
  expect(unknown.headers()["access-control-allow-origin"]).toBe("*");
  expect((await request.get("/api/v1/runway/ab")).status()).toBe(400);

  const spec = await request.get("/api/v1/openapi.json");
  expect(spec.status()).toBe(200);
  expect((await spec.json()).openapi).toBe("3.1.0");

  const embed = page.getByTestId("embed-docs");
  await expect(embed).toContainText('<iframe src="https://runway-ops-nu.vercel.app/embed/LTFM');
  await expect(embed.locator("iframe")).toHaveCount(2);
  const missing = await request.get("/embed/ZZZZ");
  expect(missing.status()).toBe(404);
  expect(missing.headers()["content-type"]).toContain("text/html");
});

test("the units switch converts lengths and speeds", async ({ mocked: page }) => {
  await openAirport(page, "/airport/LTFJ");
  const weather = page.getByText(/^240° \/ /);
  await expect(weather).toHaveText("240° / 12 kt");
  await page.getByRole("combobox", { name: "Units" }).selectOption("ft-kmh");
  await expect(weather).toHaveText("240° / 22 km/h");
  await expect(page.getByText(/^Elevation$/).locator("..")).toContainText("ft (");

  // The choice is kept in a cookie.
  await page.reload();
  await expect(page.getByRole("combobox", { name: "Units" })).toHaveValue("ft-kmh");
  await expect(weather).toHaveText("240° / 22 km/h");
});
