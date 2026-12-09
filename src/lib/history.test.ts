import { describe, expect, it } from "vitest";
import { runwayHistory, sortObservations, windRose } from "./history";
import { fromLocalMeters } from "./geo";
import type { Metar, Runway } from "./types";

const REF = { lat: 40, lon: 30 };
const end = (ident: string, x: number, headingTrue: number) => ({
  ident,
  ...fromLocalMeters(x, 0, REF.lat, REF.lon),
  headingTrue,
  elevationFt: 0,
  displacedThresholdFt: 0,
});
const runways: Runway[] = [
  { id: "09/27", lengthFt: 10000, widthFt: 150, surface: "ASP", lighted: true, ends: [end("09", -1500, 90), end("27", 1500, 270)] },
];

const T0 = 1_800_000_000;
const metar = (minutes: number, dir: number | null, speed: number, gust: number | null = null): Metar => ({
  icao: "TEST",
  raw: "",
  observedAt: new Date((T0 + minutes * 60) * 1000).toISOString(),
  windDir: dir,
  windSpeedKt: speed,
  windGustKt: gust,
  tempC: null,
  dewpointC: null,
  altimeterHpa: null,
  visibility: null,
  flightCategory: null,
  clouds: [],
});

describe("sortObservations", () => {
  it("sorts oldest first and drops duplicate times", () => {
    const obs = sortObservations([metar(60, 270, 10), metar(0, 90, 5), metar(60, 280, 12)]);
    expect(obs.map((o) => o.time)).toEqual([T0, T0 + 3600]);
    expect(obs[1].wind.dir).toBe(280);
  });
});

describe("runwayHistory", () => {
  it("records a runway change when the wind turns", () => {
    const h = runwayHistory(
      [metar(0, 270, 15), metar(30, 260, 14), metar(60, 90, 15), metar(90, 100, 16)],
      runways,
      T0 + 120 * 60,
    );
    expect(h.points.map((p) => p.best)).toEqual(["27", "27", "09", "09"]);
    expect(h.changes).toEqual([{ time: T0 + 3600, from: "27", to: "09" }]);
    expect(h.segments).toEqual([
      { from: T0, to: T0 + 3600, best: "27", active: ["27"] },
      { from: T0 + 3600, to: T0 + 7200, best: "09", active: ["09"] },
    ]);
  });

  it("keeps the runway in calm and light tailwind, like the forecast", () => {
    const h = runwayHistory([metar(0, 270, 12), metar(30, null, 0), metar(60, 90, 4)], runways, T0 + 5400);
    expect(h.points.map((p) => p.best)).toEqual(["27", "27", "27"]);
    expect(h.changes).toEqual([]);
    expect(h.segments).toHaveLength(1);
  });

  it("returns nothing for no observations", () => {
    expect(runwayHistory([], runways, T0)).toEqual({ points: [], changes: [], segments: [] });
  });
});

describe("windRose", () => {
  it("bins winds by direction sector and speed, with calm separate", () => {
    const rose = windRose([
      { dir: 270, speedKt: 8, gustKt: null },
      { dir: 275, speedKt: 15, gustKt: 25 },
      { dir: 10, speedKt: 25, gustKt: null },
      { dir: 355, speedKt: 5, gustKt: null },
      { dir: null, speedKt: 6, gustKt: null },
      { dir: 90, speedKt: 2, gustKt: null },
    ]);
    expect(rose.total).toBe(6);
    expect(rose.calm).toBeCloseTo(2 / 6);
    expect(rose.directions).toHaveLength(16);
    const w = rose.directions.indexOf(270);
    expect(rose.shares[w]).toEqual([1 / 6, 1 / 6, 0]);
    // 10° and 355° both fall in the north sector.
    expect(rose.shares[0]).toEqual([1 / 6, 0, 1 / 6]);
    const sum = rose.shares.flat().reduce((a, b) => a + b, 0) + rose.calm;
    expect(sum).toBeCloseTo(1);
  });
});
