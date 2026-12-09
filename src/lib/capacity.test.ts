import { describe, expect, it } from "vitest";
import {
  averageDelay,
  defaultRoles,
  FLEET_PRESETS,
  generateDemand,
  queueOverTime,
  runwayServers,
  planWithClosures,
  saturationCapacity,
  simulate,
  summarize,
  type Flight,
  type SimSettings,
} from "./capacity";
import { fromLocalMeters } from "./geo";
import type { Airport } from "./types";

const MIXED: SimSettings = { headwindKt: 0, minRadarNm: 3, roles: ["mixed"] };
const mix = FLEET_PRESETS.shortHaul;

const arr = (id: number, requested: number, cat: Flight["cat"] = "M"): Flight => ({ id, kind: "arr", cat, requested });
const dep = (id: number, requested: number, cat: Flight["cat"] = "M"): Flight => ({ id, kind: "dep", cat, requested });

describe("simulate — separation", () => {
  it("spaces arrivals by the radar minimum at the follower's ground speed", () => {
    const [a, b] = simulate([arr(0, 0), arr(1, 0)], MIXED);
    // 3 NM at 140 kt ≈ 77 s.
    expect(b.actual - a.actual).toBeCloseTo((3 / 140) * 3600, 0);
  });

  it("applies wake separation behind a heavy and a super", () => {
    const behindHeavy = simulate([arr(0, 0, "H"), arr(1, 0, "M")], MIXED);
    expect(behindHeavy[1].actual).toBeCloseTo((5 / 140) * 3600, 0);
    const behindSuper = simulate([dep(0, 0, "J"), dep(1, 0, "M")], MIXED);
    expect(behindSuper[1].actual).toBe(180);
  });

  it("lets a headwind on final reduce arrival capacity", () => {
    const calm = saturationCapacity(1, mix, MIXED);
    const windy = saturationCapacity(1, mix, { ...MIXED, headwindKt: 25 });
    expect(windy).toBeLessThan(calm);
  });

  it("only releases a departure into a gap that keeps the next arrival 2 NM away", () => {
    // Arrivals 5 minutes apart leave room for a departure in between.
    const out = simulate([arr(0, 0), arr(1, 300), dep(2, 0)], MIXED);
    const d = out.find((f) => f.kind === "dep")!;
    expect(d.actual).toBe(50); // right after the first arrival vacates
    expect(out.find((f) => f.id === 1)!.actual).toBe(300); // not delayed
  });
});

describe("capacity", () => {
  it("is in a realistic range for one runway", () => {
    const arrivalsOnly = saturationCapacity(1, mix, MIXED);
    const mixed = saturationCapacity(0.5, mix, MIXED);
    expect(arrivalsOnly).toBeGreaterThan(35);
    expect(arrivalsOnly).toBeLessThan(50);
    expect(mixed).toBeGreaterThan(arrivalsOnly);
    expect(mixed).toBeLessThan(80);
  });

  it("roughly doubles with a second independent runway", () => {
    const one = saturationCapacity(0.5, mix, MIXED);
    const two = saturationCapacity(0.5, mix, { ...MIXED, roles: ["arrivals", "departures"] });
    expect(two).toBeGreaterThan(one * 1.2);
  });

  it("is lower with more heavy aircraft (longer wake separation)", () => {
    expect(saturationCapacity(1, FLEET_PRESETS.longHaul, MIXED)).toBeLessThan(saturationCapacity(1, mix, MIXED));
  });
});

describe("delay", () => {
  it("grows sharply as demand approaches capacity", () => {
    const seeds = [1, 2, 3];
    const light = averageDelay(10, 10, mix, MIXED, 3, seeds);
    const busy = averageDelay(30, 30, mix, MIXED, 3, seeds);
    const overloaded = averageDelay(40, 40, mix, MIXED, 3, seeds);
    expect(light).toBeLessThan(60);
    expect(busy).toBeGreaterThan(light);
    expect(overloaded).toBeGreaterThan(busy * 2);
  });

  it("serves every flight and never before its requested time", () => {
    const flights = generateDemand(25, 25, mix, 2, 7);
    const out = simulate(flights, MIXED);
    expect(out).toHaveLength(flights.length);
    for (const f of out) expect(f.actual).toBeGreaterThanOrEqual(f.requested);
    const s = summarize(out);
    expect(s.arrivals + s.departures).toBe(flights.length);
    expect(s.p95Delay).toBeLessThanOrEqual(s.maxDelay);
  });

  it("is reproducible for a given seed", () => {
    expect(generateDemand(20, 20, mix, 1, 42)).toEqual(generateDemand(20, 20, mix, 1, 42));
  });

  it("counts waiting aircraft over time", () => {
    const q = queueOverTime(simulate([arr(0, 0), arr(1, 0), arr(2, 0)], MIXED), 0.1, 60);
    expect(q[1]).toMatchObject({ t: 60, arr: 2 });
  });
});

describe("runwayServers", () => {
  const REF = { lat: 40, lon: 30 };
  const end = (ident: string, x: number, y: number, headingTrue: number) => ({
    ident,
    ...fromLocalMeters(x, y, REF.lat, REF.lon),
    headingTrue,
    elevationFt: 0,
    displacedThresholdFt: 0,
  });
  const rw = (id: string, a: ReturnType<typeof end>, b: ReturnType<typeof end>) => ({
    id,
    lengthFt: 10000,
    widthFt: 150,
    surface: "ASP",
    lighted: true,
    ends: [a, b] as [typeof a, typeof b],
  });
  const airport: Airport = {
    icao: "TEST",
    iata: null,
    name: "",
    city: "",
    country: "",
    type: "large_airport",
    ...REF,
    elevationFt: 0,
    runways: [
      rw("36L/18R", end("36L", -200, -1500, 0), end("18R", -200, 1500, 180)),
      rw("36C/18C", end("36C", 200, -1500, 0), end("18C", 200, 1500, 180)),
      rw("36R/18L", end("36R", 1500, -1500, 0), end("18L", 1500, 1500, 180)),
    ],
  };

  it("merges close parallels and keeps distant ones independent", () => {
    expect(runwayServers(airport, ["36L", "36C", "36R"])).toEqual([{ idents: ["36L", "36C"] }, { idents: ["36R"] }]);
  });

  it("picks default roles", () => {
    expect(defaultRoles(1)).toEqual(["mixed"]);
    expect(defaultRoles(3)).toEqual(["arrivals", "arrivals", "departures"]);
  });
});

describe("planWithClosures", () => {
  const REF = { lat: 40, lon: 30 };
  const end = (ident: string, x: number, y: number, headingTrue: number) => ({
    ident,
    ...fromLocalMeters(x, y, REF.lat, REF.lon),
    headingTrue,
    elevationFt: 0,
    displacedThresholdFt: 0,
  });
  const rw = (id: string, a: ReturnType<typeof end>, b: ReturnType<typeof end>, lengthFt = 10000) => ({
    id,
    lengthFt,
    widthFt: 150,
    surface: "ASP",
    lighted: true,
    ends: [a, b] as [typeof a, typeof b],
  });
  const airport: Airport = {
    icao: "TEST",
    iata: null,
    name: "",
    city: "",
    country: "",
    type: "large_airport",
    ...REF,
    elevationFt: 0,
    runways: [
      rw("36L/18R", end("36L", -1000, -1500, 0), end("18R", -1000, 1500, 180)),
      rw("36R/18L", end("36R", 1000, -1500, 0), end("18L", 1000, 1500, 180)),
      rw("09/27", end("09", -1500, 0, 90), end("27", 1500, 0, 270), 8000),
    ],
  };
  const north = { dir: 360, speedKt: 12, gustKt: null };

  it("keeps the remaining parallel in the same direction", () => {
    const plan = planWithClosures(airport, ["36L/18R"], ["36L", "36R"], north);
    expect(plan.idents).toEqual(["36R"]);
    expect(plan.runways.map((r) => r.id)).toEqual(["36R/18L", "09/27"]);
    expect(plan.directionChanged).toBe(false);
    expect(plan.headwindKt).toBeCloseTo(12);
  });

  it("moves traffic to the crossing runway when both parallels close", () => {
    const plan = planWithClosures(airport, ["36L/18R", "36R/18L"], ["36L", "36R"], north);
    expect(plan.directionChanged).toBe(true);
    // A 12 kt north wind is a pure crosswind on 09/27, still within limits.
    expect(["09", "27"]).toContain(plan.idents[0]);
    expect(plan.crosswindKt).toBeCloseTo(12);
    expect(plan.withinLimits).toBe(true);
  });

  it("flags a closure that leaves no runway within limits", () => {
    const plan = planWithClosures(airport, ["36L/18R", "36R/18L"], ["36L", "36R"], { dir: 360, speedKt: 30, gustKt: null });
    expect(plan.withinLimits).toBe(false);
    expect(plan.idents).toHaveLength(1);
  });

  it("uses the longest open runway without wind data", () => {
    const plan = planWithClosures(airport, ["36L/18R", "36R/18L"], ["36L"], null);
    expect(plan.idents).toEqual(["09"]);
  });
});
