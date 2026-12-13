import { describe, expect, it } from "vitest";
import { capacityForecast, delayLevel, delayOutlook, RUNWAY_CHANGE_LOSS_MIN } from "./capacityForecast";
import { fromLocalMeters } from "./geo";
import type { HourForecast } from "./taf";
import type { Airport } from "./types";

const REF = { lat: 40, lon: 30 };
const end = (ident: string, x: number, y: number, headingTrue: number) => ({
  ident,
  ...fromLocalMeters(x, y, REF.lat, REF.lon),
  headingTrue,
  elevationFt: 0,
  displacedThresholdFt: 0,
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
    { id: "09L/27R", lengthFt: 10000, widthFt: 150, surface: "ASP", lighted: true, ends: [end("09L", -1500, 800, 90), end("27R", 1500, 800, 270)] },
    { id: "09R/27L", lengthFt: 10000, widthFt: 150, surface: "ASP", lighted: true, ends: [end("09R", -1500, -800, 90), end("27L", 1500, -800, 270)] },
  ],
};

const hour = (i: number, best: string | null, active: string[], headwindKt: number, tempo = false): HourForecast => ({
  time: 1_800_000_000 + i * 3600,
  wind: { dir: 270, speedKt: 10, gustKt: null },
  transition: false,
  best,
  active,
  calm: false,
  kept: false,
  headwindKt,
  crosswindKt: 0,
  temporary: tempo ? { wind: { dir: 360, speedKt: 30, gustKt: null }, probability: null, best: null, differs: true } : null,
});

describe("capacityForecast", () => {
  const west = ["27L", "27R"];
  const east = ["09L", "09R"];
  const result = capacityForecast(
    [
      hour(0, "27L", west, 5),
      hour(1, "27L", west, 5),
      hour(2, "09R", east, 5),
      hour(3, "09R", east, 5, true),
      hour(4, null, [], 0),
      hour(5, "09R", ["09R"], 5),
    ],
    airport,
  );

  it("gives steady hours the same capacity", () => {
    expect(result[0].capacity).toBeGreaterThan(40);
    expect(result[1].capacity).toBe(result[0].capacity);
  });

  it("reduces the capacity of the hour with a runway change", () => {
    expect(result[2].change).toBe(true);
    expect(result[2].capacity).toBe(Math.round(result[3].capacity * (1 - RUNWAY_CHANGE_LOSS_MIN / 60)));
  });

  it("flags temporary winds and hours without a usable runway", () => {
    expect(result[3].risk).toBe(true);
    expect(result[4].capacity).toBe(0);
  });

  it("is lower on one runway than on two", () => {
    expect(result[5].capacity).toBeLessThan(result[3].capacity);
  });

  it("drops capacity in a strong headwind", () => {
    const [calm, windy] = capacityForecast([hour(0, "27L", west, 0), hour(1, "27L", west, 30)], airport);
    expect(windy.capacity).toBeLessThan(calm.capacity);
  });
});

describe("delayOutlook", () => {
  const two = ["27L", "27R"];

  it("keeps delays low when demand is well below capacity", () => {
    const out = delayOutlook([hour(0, "27R", two, 10), hour(1, "27R", two, 10)], airport, { arrivals: 20, departures: 20 });
    expect(out.every((h) => h.level === "low")).toBe(true);
  });

  it("grows with demand", () => {
    const hours = [hour(0, "27R", two, 10)];
    const light = delayOutlook(hours, airport, { arrivals: 20, departures: 20 })[0].delayMin!;
    const heavy = delayOutlook(hours, airport, { arrivals: 40, departures: 40 })[0].delayMin!;
    expect(heavy).toBeGreaterThan(light);
  });

  it("adds delay in a runway-change hour", () => {
    const out = delayOutlook(
      [hour(0, "27R", two, 10), hour(1, "09L", ["09L", "09R"], 10), hour(2, "09L", ["09L", "09R"], 10)],
      airport,
      { arrivals: 35, departures: 35 },
    );
    expect(out[1].change).toBe(true);
    expect(out[1].delayMin!).toBeGreaterThan(out[2].delayMin!);
  });

  it("has no delay figure when no runway is within limits", () => {
    const out = delayOutlook([hour(0, null, [], 0)], airport, { arrivals: 20, departures: 20 });
    expect(out[0].delayMin).toBeNull();
    expect(out[0].level).toBeNull();
  });
});

describe("delayLevel", () => {
  it("uses the capacity panel's thresholds", () => {
    expect(delayLevel(3.9)).toBe("low");
    expect(delayLevel(4)).toBe("moderate");
    expect(delayLevel(10)).toBe("severe");
  });
});
