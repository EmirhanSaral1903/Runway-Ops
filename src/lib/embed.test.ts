import { describe, expect, it } from "vitest";
import { renderEmbedCard } from "./embed";
import type { RunwayReport } from "./report";

const report: RunwayReport = {
  version: 1,
  generatedAt: "2026-06-01T12:00:00.000Z",
  airport: {
    icao: "LTFM",
    iata: "IST",
    name: "Istanbul <Airport>",
    city: "Istanbul",
    country: "TR",
    lat: 41.26,
    lon: 28.74,
    elevationFt: 325,
    runways: [],
  },
  weather: { raw: "", observedAt: "", windDir: 350, windSpeedKt: 14, windGustKt: 25, flightCategory: "VFR" },
  runwayInUse: { calm: false, recommended: "35L", active: ["35L", "35R"], independentRunways: 2, ends: [] },
  capacity: { movementsPerHour: 99, assumptions: "" },
  forecast: {
    issuedAt: "2026-06-01T11:00:00.000Z",
    validTo: "2026-06-02T12:00:00.000Z",
    changes: [
      { time: "2026-06-01T09:00:00.000Z", from: "17L", to: "35L" },
      { time: "2026-06-01T17:00:00.000Z", from: "35L", to: "17R" },
    ],
    hourly: [],
  },
  unavailable: [],
  limits: { maxCrosswindKt: 25, maxTailwindKt: 10 },
  disclaimer: "",
};

const opts = {
  locale: "en" as const,
  units: { length: "m" as const, speed: "kt" as const },
  theme: "dark" as const,
  dashboardUrl: "https://example.test/airport/LTFM",
};

describe("renderEmbedCard", () => {
  it("shows the runways in use, wind, capacity and the next forecast change", () => {
    const html = renderEmbedCard(report, opts);
    expect(html).toContain("LTFM / IST");
    expect(html).toContain("35L · 35R");
    expect(html).toContain("350° 14 kt G25 kt");
    expect(html).toContain("99 movements/h");
    // The 09Z change is in the past; the next one is at 17Z.
    expect(html).toContain("to 17R at 17:00Z");
    expect(html).toContain('href="https://example.test/airport/LTFM"');
    expect(html).not.toContain("<script");
  });

  it("escapes text and follows language, units and theme", () => {
    const html = renderEmbedCard(report, { ...opts, locale: "tr", units: { length: "m", speed: "kmh" }, theme: "light" });
    expect(html).toContain("Istanbul &lt;Airport&gt;");
    expect(html).toContain("Kullanılan pist");
    expect(html).toContain("26 km/h");
    expect(html).toContain("background:#ffffff");
  });

  it("copes with missing weather and forecast", () => {
    const html = renderEmbedCard({ ...report, weather: null, runwayInUse: null, capacity: null, forecast: null }, opts);
    expect(html).toContain("Weather unavailable");
    expect(html).toContain("No TAF");
  });
});
