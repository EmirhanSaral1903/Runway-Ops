import { describe, expect, it } from "vitest";
import { getAirport } from "./airports";
import { buildRunwayReport } from "./report";
import type { Taf } from "./taf";
import type { Metar } from "./types";

const NOW = 1_800_000_000;
const ltfj = getAirport("LTFJ")!;

const metar: Metar = {
  icao: "LTFJ",
  raw: "LTFJ 010000Z 24012KT CAVOK 15/05 Q1013",
  observedAt: "2027-01-15T08:00:00Z",
  windDir: 240,
  windSpeedKt: 12,
  windGustKt: null,
  tempC: 15,
  dewpointC: 5,
  altimeterHpa: 1013,
  visibility: "10+",
  flightCategory: "VFR",
  clouds: [],
};

const taf: Taf = {
  icao: "LTFJ",
  raw: "TAF LTFJ 24012KT CAVOK",
  issuedAt: "2027-01-15T08:00:00Z",
  validFrom: NOW,
  validTo: NOW + 24 * 3600,
  groups: [
    { change: "BASE", from: NOW, to: NOW + 12 * 3600, becomingEnd: null, probability: null, windDir: 240, windSpeedKt: 12, windGustKt: null },
    { change: "FM", from: NOW + 12 * 3600, to: NOW + 24 * 3600, becomingEnd: null, probability: null, windDir: 60, windSpeedKt: 15, windGustKt: null },
  ],
};

describe("buildRunwayReport", () => {
  it("reports the runway in use, capacity and the forecast change", () => {
    const r = buildRunwayReport(ltfj, metar, taf, NOW);
    expect(r.version).toBe(1);
    expect(r.airport.icao).toBe("LTFJ");
    expect(r.runwayInUse?.recommended).toMatch(/^24/);
    expect(r.runwayInUse?.ends[0].withinLimits).toBe(true);
    expect(r.runwayInUse?.ends[0].headwindKt).toBeGreaterThan(10);
    expect(r.capacity?.movementsPerHour).toBeGreaterThan(0);
    expect(r.forecast?.hourly).toHaveLength(24);
    expect(r.forecast?.changes[0]).toMatchObject({ time: new Date((NOW + 12 * 3600) * 1000).toISOString() });
    expect(r.forecast?.changes[0].to).toMatch(/^06/);
  });

  it("still describes the airport when weather is unavailable", () => {
    const r = buildRunwayReport(ltfj, null, null, NOW, ["metar", "taf"]);
    expect(r.airport.runways.length).toBe(ltfj.runways.length);
    expect(r.weather).toBeNull();
    expect(r.runwayInUse).toBeNull();
    expect(r.capacity).toBeNull();
    expect(r.forecast).toBeNull();
    expect(r.unavailable).toEqual(["metar", "taf"]);
  });

  it("serialises to plain JSON", () => {
    const r = buildRunwayReport(ltfj, metar, taf, NOW);
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });
});
