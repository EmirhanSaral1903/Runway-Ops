import { test as base, type Page } from "@playwright/test";

/** A METAR with wind from 240° at 12 kt: runways 24L/24R are in use at LTFJ. */
export function metar(icao: string) {
  return {
    icao,
    raw: `${icao} 091150Z 24012KT 9999 FEW030 25/12 Q1009 NOSIG`,
    observedAt: new Date().toISOString(),
    windDir: 240,
    windSpeedKt: 12,
    windGustKt: null,
    tempC: 25,
    dewpointC: 12,
    altimeterHpa: 1009,
    visibility: "10+",
    flightCategory: "VFR",
    clouds: [{ cover: "FEW", baseFt: 3000 }],
  };
}

/** An A321 on a 4 NM final to runway 24L at Sabiha Gökçen (LTFJ). */
export const LTFJ_ARRIVAL = {
  id: "4bb1c2",
  callsign: "PGT123",
  type: "A321",
  registration: "TC-RBA",
  lat: 40.92793,
  lon: 29.41952,
  altitudeFt: 1600,
  onGround: false,
  groundSpeedKt: 140,
  trackDeg: 244,
  verticalRateFpm: -700,
  ageSec: 0,
};

/**
 * 24 hours of METARs, one every 30 minutes: wind from 060° for the first
 * 12 hours, then from 240°, so the favoured runway direction changes once.
 */
export function metarHistory(icao: string, now = Date.now()) {
  const start = Math.floor(now / 1_800_000) * 1_800_000 - 24 * 3_600_000;
  return Array.from({ length: 48 }, (_, i) => ({
    ...metar(icao),
    observedAt: new Date(start + (i + 1) * 1_800_000).toISOString(),
    windDir: i < 24 ? 60 : 240,
    windSpeedKt: 10 + (i % 5),
    windGustKt: i === 30 ? 28 : null,
  }));
}

/** Mock the weather and traffic APIs and block map tiles. */
export async function mockApis(page: Page, aircraft: object[] = []) {
  await page.route("**/api/metar/*", (route) => {
    const icao = route.request().url().split("/").pop()!.toUpperCase();
    return route.fulfill({ json: { metar: metar(icao) } });
  });
  await page.route("**/api/metar/*/history", (route) => {
    const icao = route.request().url().split("/").at(-2)!.toUpperCase();
    return route.fulfill({ json: { metars: metarHistory(icao) } });
  });
  await page.route("**/api/taf/*", (route) => route.fulfill({ json: { taf: null } }));
  await page.route("**/api/traffic/*", (route) => {
    const icao = route.request().url().split("/").pop()!.toUpperCase();
    return route.fulfill({
      json: { icao, source: "adsb.lol", fetchedAt: new Date().toISOString(), aircraft },
    });
  });
  await page.route(/openfreemap\.org/, (route) => route.abort());
}

/**
 * Record what the page copies instead of using the system clipboard, which
 * parallel browsers would share.
 */
export async function captureClipboard(page: Page) {
  await page.addInitScript(() => {
    navigator.clipboard.writeText = async (text: string) => {
      (window as unknown as { __copied: string }).__copied = text;
    };
  });
  return () => page.evaluate(() => (window as unknown as { __copied?: string }).__copied ?? "");
}

/** Mock a TAF that keeps the wind of the mocked METAR (240/12) for 30 hours. */
export async function mockSteadyTaf(page: Page) {
  const from = Math.floor(Date.now() / 3_600_000) * 3600;
  await page.route("**/api/taf/*", (route) => {
    const icao = route.request().url().split("/").pop()!.toUpperCase();
    return route.fulfill({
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
}

/** Mock a TAF with the METAR's wind (240/12) until `changeAt` (Unix s), then 060/15. */
export async function mockChangingTaf(page: Page, changeAt: number) {
  const from = changeAt - 3 * 3600;
  await page.route("**/api/taf/*", (route) => {
    const icao = route.request().url().split("/").pop()!.toUpperCase();
    return route.fulfill({
      json: {
        taf: {
          icao,
          raw: `TAF ${icao} 24012KT CAVOK`,
          issuedAt: new Date(from * 1000).toISOString(),
          validFrom: from,
          validTo: from + 30 * 3600,
          groups: [
            { change: "BASE", from, to: changeAt, becomingEnd: null, probability: null, windDir: 240, windSpeedKt: 12, windGustKt: null },
            { change: "FM", from: changeAt, to: from + 30 * 3600, becomingEnd: null, probability: null, windDir: 60, windSpeedKt: 15, windGustKt: null },
          ],
        },
      },
    });
  });
}

/**
 * Open an airport page and wait until it is hydrated: the wind history is
 * fetched on the client, so once it shows, inputs keep what the test sets.
 */
export async function openAirport(page: Page, path: string) {
  await page.goto(path);
  await page.getByTestId("history-panel").locator("dl").waitFor();
}

export const test = base.extend<{ mocked: Page }>({
  mocked: async ({ page }, provide) => {
    await mockApis(page);
    await provide(page);
  },
});
export { expect } from "@playwright/test";
