import { describe, expect, it } from "vitest";
import { AIRCRAFT_TYPES, getAircraftType } from "./aircraft";
import {
  atmosphere,
  factoredWind,
  landingDistance,
  landingPerformance,
  maxTakeoffMass,
  REFERENCE_CONDITIONS as REF,
  takeoffDistance,
  takeoffPerformance,
} from "./performance";

const a320 = getAircraftType("A20N")!;

describe("atmosphere", () => {
  it("matches ISA at sea level", () => {
    const atm = atmosphere(0, 1013.25, 15);
    expect(atm.density).toBeCloseTo(1.225, 2);
    expect(Math.abs(atm.densityAltitudeFt)).toBeLessThan(50);
  });

  it("gives a high density altitude on a hot day at a high airport", () => {
    // Denver-like: 5,434 ft, 35 °C → density altitude well above 8,000 ft.
    const atm = atmosphere(5434, 1013.25, 35);
    expect(atm.densityAltitudeFt).toBeGreaterThan(8500);
    expect(atm.sigma).toBeLessThan(0.8);
  });

  it("raises pressure altitude when QNH is low", () => {
    expect(atmosphere(0, 993, 15).pressureAltitudeFt).toBeCloseTo(547, -1);
  });
});

describe("factoredWind", () => {
  it("counts half the headwind and 150 % of the tailwind", () => {
    expect(factoredWind(20)).toBe(10);
    expect(factoredWind(-10)).toBe(-15);
  });
});

describe("calibration", () => {
  it.each(AIRCRAFT_TYPES.map((t) => [t.code, t] as const))("%s reproduces its reference values", (_, t) => {
    expect(takeoffDistance(t, t.mtow, REF)).toBeCloseTo(t.refTakeoffFieldLength, 0);
    expect(landingDistance(t, t.mlw, REF)).toBeCloseTo(t.refLandingFieldLength, 0);
  });
});

describe("take-off", () => {
  const base = takeoffDistance(a320, a320.mtow, REF);

  it("needs more runway when hot and high", () => {
    expect(takeoffDistance(a320, a320.mtow, { ...REF, elevationFt: 5434, oatC: 35 })).toBeGreaterThan(base * 1.3);
  });

  it("needs less runway with a headwind and more with a tailwind", () => {
    expect(takeoffDistance(a320, a320.mtow, { ...REF, headwindKt: 15 })).toBeLessThan(base);
    expect(takeoffDistance(a320, a320.mtow, { ...REF, headwindKt: -10 })).toBeGreaterThan(base);
  });

  it("needs more runway uphill, heavier or on snow", () => {
    expect(takeoffDistance(a320, a320.mtow, { ...REF, slopePct: 1 })).toBeGreaterThan(base);
    expect(takeoffDistance(a320, 65_000, REF)).toBeLessThan(base);
    expect(takeoffDistance(a320, a320.mtow, { ...REF, condition: "snow" })).toBeGreaterThan(base);
  });

  it("returns a verdict and plausible speeds", () => {
    const r = takeoffPerformance(a320, a320.mtow, REF, 3000);
    expect(r.verdict).toBe("ok");
    expect(r.speeds.vr).toBeGreaterThan(120);
    expect(r.speeds.vr).toBeLessThan(160);
    expect(takeoffPerformance(a320, a320.mtow, REF, 2000).verdict).toBe("marginal");
    expect(takeoffPerformance(a320, a320.mtow, REF, 1500).verdict).toBe("insufficient");
  });
});

describe("landing", () => {
  const base = landingDistance(a320, a320.mlw, REF);

  it("gets longer on wet and contaminated runways", () => {
    const wet = landingDistance(a320, a320.mlw, { ...REF, condition: "wet" });
    const snow = landingDistance(a320, a320.mlw, { ...REF, condition: "snow" });
    const ice = landingDistance(a320, a320.mlw, { ...REF, condition: "ice" });
    expect(wet).toBeCloseTo(base * 1.15, 0);
    expect(snow).toBeGreaterThan(wet);
    expect(ice).toBeGreaterThan(snow);
  });

  it("gets shorter uphill and with a headwind", () => {
    expect(landingDistance(a320, a320.mlw, { ...REF, slopePct: 1 })).toBeLessThan(base);
    expect(landingDistance(a320, a320.mlw, { ...REF, headwindKt: 20 })).toBeLessThan(base);
  });

  it("reports a plausible approach speed", () => {
    const r = landingPerformance(a320, a320.mlw, REF, 3000);
    expect(r.speeds.vref).toBeGreaterThan(120);
    expect(r.speeds.vref).toBeLessThan(150);
  });
});

describe("maxTakeoffMass", () => {
  it("is MTOW on a long runway and lower on a short one", () => {
    expect(maxTakeoffMass(a320, REF, 4000)).toBe(a320.mtow);
    const limited = maxTakeoffMass(a320, REF, 1700)!;
    expect(limited).toBeLessThan(a320.mtow);
    expect(takeoffDistance(a320, limited, REF)).toBeLessThanOrEqual(1700);
    expect(maxTakeoffMass(a320, REF, 300)).toBeNull();
  });
});
