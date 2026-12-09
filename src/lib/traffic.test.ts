import { describe, expect, it } from "vitest";
import {
  classifyAircraft,
  currentPosition,
  estimateArrivalRate,
  estimateDepartureRate,
  extrapolate,
  inboundEtaMin,
  observeRunwayUse,
  runwayFrame,
  type Aircraft,
} from "./traffic";
import { fromLocalMeters } from "./geo";
import { fromOpenSky, fromReadsb } from "./adsb";
import type { Airport } from "./types";
import { matchAircraftType } from "./aircraft";

// A synthetic airport at 0/0 with two parallel N–S runways 1,000 m apart,
// each 3,000 m long. Runway 36L/18R is on the west, 36R/18L on the east.
const REF = { lat: 40, lon: 30 };
const at = (x: number, y: number) => fromLocalMeters(x, y, REF.lat, REF.lon);
const end = (ident: string, x: number, y: number, heading: number) => ({
  ident,
  ...at(x, y),
  headingTrue: heading,
  elevationFt: 100,
  displacedThresholdFt: 0,
});

const airport: Airport = {
  icao: "TEST",
  iata: null,
  name: "Test",
  city: "",
  country: "",
  type: "large_airport",
  ...REF,
  elevationFt: 100,
  runways: [
    { id: "36L/18R", lengthFt: 9843, widthFt: 150, surface: "ASP", lighted: true, ends: [end("36L", -500, -1500, 0), end("18R", -500, 1500, 180)] },
    { id: "36R/18L", lengthFt: 9843, widthFt: 150, surface: "ASP", lighted: true, ends: [end("36R", 500, -1500, 0), end("18L", 500, 1500, 180)] },
  ],
};

const NM = 1852;
const plane = (x: number, y: number, over: Partial<Aircraft> = {}): Aircraft => ({
  id: "abc123",
  callsign: "TEST1",
  type: "A320",
  registration: null,
  ...at(x, y),
  altitudeFt: 2000,
  onGround: false,
  groundSpeedKt: 150,
  trackDeg: 0,
  verticalRateFpm: -700,
  ageSec: 0,
  ...over,
});

describe("runwayFrame", () => {
  it("measures along-track and cross-track distance from a threshold", () => {
    const f = runwayFrame(airport.runways[0].ends[0], at(-400, -3500).lat, at(-400, -3500).lon);
    expect(f.along).toBeCloseTo(-2000, -1);
    expect(Math.abs(f.cross)).toBeCloseTo(100, -1);
  });
});

describe("classifyAircraft", () => {
  it("detects an aircraft on final and picks the correct parallel runway", () => {
    // 5 NM south of 36R, descending northbound at 1,700 ft.
    const s = classifyAircraft(plane(520, -1500 - 5 * NM, { altitudeFt: 1700 }), airport);
    expect(s).toMatchObject({ kind: "arrival", runwayEnd: "36R" });
    if (s.kind === "arrival") expect(s.distanceNm).toBeCloseTo(5, 0);

    const west = classifyAircraft(plane(-480, -1500 - 3 * NM, { altitudeFt: 1100 }), airport);
    expect(west).toMatchObject({ kind: "arrival", runwayEnd: "36L" });
  });

  it("detects a departure climbing out beyond the runway end", () => {
    // 2 NM north of the 36R far end, climbing northbound.
    const s = classifyAircraft(plane(500, 1500 + 2 * NM, { altitudeFt: 1800, verticalRateFpm: 2500 }), airport);
    expect(s).toMatchObject({ kind: "departure", runwayEnd: "36R" });
  });

  it("detects a take-off or landing roll on the runway", () => {
    const s = classifyAircraft(plane(-500, 0, { onGround: true, altitudeFt: 0, groundSpeedKt: 120, trackDeg: 180 }), airport);
    expect(s).toMatchObject({ kind: "rolling", runwayEnd: "18R" });
  });

  it("ignores taxiing aircraft and overflights", () => {
    expect(classifyAircraft(plane(0, 0, { onGround: true, groundSpeedKt: 15 }), airport).kind).toBe("ground");
    // Aligned with the runway but far too high for an approach.
    expect(classifyAircraft(plane(500, -1500 - 4 * NM, { altitudeFt: 11000 }), airport).kind).toBe("airborne");
    // Crossing the extended centreline at 90°.
    expect(classifyAircraft(plane(500, -1500 - 4 * NM, { trackDeg: 90 }), airport).kind).toBe("airborne");
  });

  it("does not call a climbing aircraft an arrival", () => {
    const s = classifyAircraft(plane(500, -1500 - 3 * NM, { altitudeFt: 1500, verticalRateFpm: 1500 }), airport);
    expect(s.kind).not.toBe("arrival");
  });
});

describe("observeRunwayUse", () => {
  const arr = (runwayEnd: string) => ({ kind: "arrival" as const, runwayEnd, runwayId: "", distanceNm: 3 });
  const dep = (runwayEnd: string) => ({ kind: "departure" as const, runwayEnd, runwayId: "", distanceNm: 2 });

  it("ranks runway ends by movements and compares with the recommendation", () => {
    const r = observeRunwayUse([arr("36R"), arr("36R"), dep("36L"), { kind: "ground" }], ["36L", "36R"]);
    expect(r.observed).toEqual([
      { ident: "36R", arrivals: 2, departures: 0 },
      { ident: "36L", arrivals: 0, departures: 1 },
    ]);
    expect(r.agreement).toBe("match");
  });

  it("flags opposite-direction operations", () => {
    expect(observeRunwayUse([arr("18L")], ["36L", "36R"]).agreement).toBe("mismatch");
    expect(observeRunwayUse([arr("18L"), arr("36R")], ["36R"]).agreement).toBe("partial");
    expect(observeRunwayUse([{ kind: "airborne" }], ["36R"]).agreement).toBe("insufficient");
  });
});

describe("currentPosition", () => {
  it("moves a stale position report forward before classifying it", () => {
    // Reported 3 NM out on final, but 40 s old at 135 kt → ~1.5 NM out now.
    const stale = plane(500, -1500 - 3 * NM, { altitudeFt: 1000, groundSpeedKt: 135, ageSec: 40 });
    const now = currentPosition(stale);
    expect(now.ageSec).toBe(0);
    const s = classifyAircraft(now, airport);
    expect(s.kind).toBe("arrival");
    if (s.kind === "arrival") expect(s.distanceNm).toBeCloseTo(1.5, 1);
  });

  it("leaves parked aircraft where they are", () => {
    const parked = plane(0, 0, { onGround: true, groundSpeedKt: 0, ageSec: 30 });
    expect(currentPosition(parked)).toBe(parked);
  });
});

describe("extrapolate", () => {
  it("moves an aircraft along its track", () => {
    const a = plane(0, 0, { groundSpeedKt: 360, trackDeg: 90 }); // 6 NM/min east
    const p = extrapolate(a, 60);
    expect(p.lat).toBeCloseTo(a.lat, 4);
    expect(p.lon).toBeGreaterThan(a.lon);
  });
});

describe("provider normalisation", () => {
  it("converts readsb (adsb.lol) records", () => {
    const a = fromReadsb({ hex: "4bc848", flight: "PGT228  ", t: "A20N", lat: 41, lon: 29, alt_baro: "ground", gs: 12, track: 90 });
    expect(a).toMatchObject({ callsign: "PGT228", type: "A20N", onGround: true, altitudeFt: 0 });
    expect(fromReadsb({ hex: "x" })).toBeNull();
  });

  it("drops ground stations and surface vehicles", () => {
    expect(fromReadsb({ hex: "4bf22f", t: "TWR", r: "TWR", lat: 41, lon: 29, alt_baro: "ground" })).toBeNull();
    expect(fromReadsb({ hex: "4bf230", category: "C1", lat: 41, lon: 29, alt_baro: "ground" })).toBeNull();
    expect(fromReadsb({ hex: "4bf231", category: "A3", t: "A321", lat: 41, lon: 29, alt_baro: 3000 })).not.toBeNull();
  });

  it("converts OpenSky state vectors to knots and feet", () => {
    const a = fromOpenSky(["4bc848", "THY1  ", "Turkey", 995, 1000, 29, 41, 1000, false, 100, 180, 5], 1000);
    expect(a?.altitudeFt).toBeCloseTo(3280.84, 1);
    expect(a?.groundSpeedKt).toBeCloseTo(194.384, 2);
    expect(a?.verticalRateFpm).toBeCloseTo(984.25, 1);
    expect(a?.ageSec).toBe(5);
  });
});

describe("live demand estimate", () => {
  it("counts aircraft that could land within the window", () => {
    const statuses = {};
    const near = plane(0, -15 * NM, { id: "a", altitudeFt: 5000, trackDeg: 0, groundSpeedKt: 240 }); // ~4.5 min
    const far = plane(0, -24 * NM, { id: "b", altitudeFt: 9000, trackDeg: 0, groundSpeedKt: 120 }); // ~14 min
    const leaving = plane(0, -10 * NM, { id: "c", altitudeFt: 5000, trackDeg: 180, groundSpeedKt: 250 });
    const climbing = plane(0, -10 * NM, { id: "d", altitudeFt: 5000, verticalRateFpm: 2000 });
    expect(inboundEtaMin(near, { kind: "airborne" }, airport)).toBeCloseTo(4.5, 0);
    expect(inboundEtaMin(leaving, { kind: "airborne" }, airport)).toBeNull();
    expect(inboundEtaMin(climbing, { kind: "airborne" }, airport)).toBeNull();
    expect(estimateArrivalRate([near, far, leaving, climbing], statuses, airport, 10)).toBe(6);
  });

  it("turns a departure log into a rate", () => {
    const now = 1_000_000_000;
    const log = new Map([
      ["x", now - 2 * 60_000],
      ["y", now - 8 * 60_000],
      ["z", now - 30 * 60_000], // outside the 10-minute window
    ]);
    expect(estimateDepartureRate(log, now, now - 60 * 60_000, 10)).toBe(12);
    // Only watched for a minute: treat it as 3 minutes of observation.
    expect(estimateDepartureRate(new Map([["x", now]]), now, now - 60_000, 10)).toBe(20);
  });
});

describe("matchAircraftType", () => {
  it("maps ADS-B designators to the closest modelled type", () => {
    expect(matchAircraftType("A320")?.code).toBe("A20N");
    expect(matchAircraftType("b39m")?.code).toBe("B38M");
    expect(matchAircraftType("B77L")?.code).toBe("B77W");
    expect(matchAircraftType("C172")).toBeNull();
    expect(matchAircraftType(null)).toBeNull();
  });
});
