import { describe, expect, it } from "vitest";
import { getAirport } from "./airports";
import { alignForecasts, larger, summarizeAirport } from "./compare";
import type { Metar } from "./types";

const metar = (windDir: number | null, windSpeedKt: number, windGustKt: number | null = null): Metar => ({
  icao: "TEST",
  raw: "",
  observedAt: "2026-01-01T00:00:00Z",
  windDir,
  windSpeedKt,
  windGustKt,
  tempC: 15,
  dewpointC: 5,
  altimeterHpa: 1013,
  visibility: "10+",
  flightCategory: "VFR",
  clouds: [],
});

describe("summarizeAirport", () => {
  const ltfm = getAirport("LTFM")!;
  const ltfj = getAirport("LTFJ")!;

  it("describes the airport without weather", () => {
    const s = summarizeAirport(ltfj, null);
    expect(s.runways).toBe(ltfj.runways.length);
    expect(s.longestFt).toBeGreaterThan(9000);
    expect(s.capacity).toBeNull();
    expect(s.withinLimits).toBeNull();
  });

  it("gives an airport with more independent runways more capacity", () => {
    const wind = metar(180, 10);
    const big = summarizeAirport(ltfm, wind);
    const small = summarizeAirport(ltfj, wind);
    expect(big.independent).toBeGreaterThan(small.independent);
    expect(big.capacity!).toBeGreaterThan(small.capacity!);
    expect(big.active.length).toBeGreaterThan(0);
  });

  it("has no capacity when no runway is within limits", () => {
    const s = summarizeAirport(ltfj, metar(null, 40, 55));
    expect(s.withinLimits).toBe(false);
    expect(s.capacity).toBe(0);
    expect(s.active).toEqual([]);
  });
});

describe("larger", () => {
  it("picks the side with the larger value", () => {
    expect(larger(3, 2)).toBe("a");
    expect(larger(2, 3)).toBe("b");
    expect(larger(2, 2)).toBeNull();
    expect(larger(null, 2)).toBeNull();
  });
});

describe("alignForecasts", () => {
  const hours = (start: number, n: number, cap: number) =>
    Array.from({ length: n }, (_, i) => ({ time: (start + i) * 3600, capacity: cap + i }));

  it("keeps only the hours both forecasts cover", () => {
    const r = alignForecasts(hours(10, 6, 50), hours(12, 6, 80));
    expect(r.time).toEqual([12, 13, 14, 15].map((h) => h * 3600));
    expect(r.a).toEqual([52, 53, 54, 55]);
    expect(r.b).toEqual([80, 81, 82, 83]);
  });

  it("stops at the requested number of hours", () => {
    expect(alignForecasts(hours(0, 30, 1), hours(0, 30, 2), 24).time).toHaveLength(24);
  });

  it("is empty when the forecasts don't overlap", () => {
    expect(alignForecasts(hours(0, 3, 1), hours(5, 3, 1)).time).toEqual([]);
  });
});
