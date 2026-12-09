import { describe, expect, it } from "vitest";
import { capacityQuery, parseScenario, performanceQuery } from "./scenario";

describe("parseScenario", () => {
  it("reads closed runways and drops malformed ids", () => {
    expect(parseScenario("?closed=06R/24L,bad,16l/34r").capacity).toEqual({ closed: ["06R/24L", "16L/34R"] });
  });

  it("returns nulls for an empty query", () => {
    expect(parseScenario("")).toEqual({ performance: null, capacity: null });
  });

  it("reads a performance scenario", () => {
    const { performance } = parseScenario("?mode=landing&ac=b738&mass=60000&rwy=06&cond=wet&oat=25&qnh=1009&wdir=240&wspd=12");
    expect(performance).toEqual({
      mode: "landing",
      type: "B738",
      massKg: 60000,
      rwy: "06",
      condition: "wet",
      oatC: 25,
      qnhHpa: 1009,
      windDir: 240,
      windSpeedKt: 12,
    });
  });

  it("drops unknown values and clamps numbers", () => {
    const { performance, capacity } = parseScenario(
      "?mode=cruise&ac=C172&cond=lava&rwy=<script>&oat=500&wspd=abc&arr=999&radar=1&fleet=jumbo",
    );
    expect(performance).toEqual({ oatC: 60 });
    expect(capacity).toEqual({ arrivals: 80, minRadarNm: 2.5 });
  });

  it("reads a capacity scenario with runway roles", () => {
    const { capacity } = parseScenario("?arr=40&dep=38&fleet=hub&hw=10&radar=2.5&roles=27L:arrivals,27R:departures,bad&seed=3");
    expect(capacity).toEqual({
      arrivals: 40,
      departures: 38,
      fleet: "hub",
      headwindKt: 10,
      minRadarNm: 2.5,
      roles: { "27L": "arrivals", "27R": "departures" },
      seed: 3,
    });
  });

  it("round-trips through the query builders", () => {
    const perf = {
      mode: "takeoff" as const,
      type: "A21N",
      massKg: 90000,
      rwy: "35L",
      condition: "snow" as const,
      oatC: -5,
      qnhHpa: 1020,
      windDir: 350,
      windSpeedKt: 8,
    };
    const cap = {
      arrivals: 30,
      departures: 25,
      fleet: "longHaul" as const,
      headwindKt: 5,
      minRadarNm: 3,
      roles: { "16L/16R": "mixed" as const, "07": "arrivals" as const },
      seed: 7,
      closed: ["16L/34R", "07/25"],
    };
    const query = new URLSearchParams([...performanceQuery(perf), ...capacityQuery(cap)]);
    expect(parseScenario(query)).toEqual({ performance: perf, capacity: cap });
  });
});
