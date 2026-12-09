import { describe, expect, it } from "vitest";
import { getAirport } from "./airports";
import { larger, summarizeAirport } from "./compare";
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
