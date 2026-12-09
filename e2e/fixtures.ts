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

/** Mock the weather and traffic APIs and block map tiles. */
export async function mockApis(page: Page, aircraft: object[] = []) {
  await page.route("**/api/metar/*", (route) => {
    const icao = route.request().url().split("/").pop()!.toUpperCase();
    return route.fulfill({ json: { metar: metar(icao) } });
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

export const test = base.extend<{ mocked: Page }>({
  mocked: async ({ page }, provide) => {
    await mockApis(page);
    await provide(page);
  },
});
export { expect } from "@playwright/test";
