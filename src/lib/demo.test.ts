import { describe, expect, it } from "vitest";
import { demoMetar, demoOffsetS, demoSnapshot, demoTaf, isDemoAirport, type DemoRecording } from "./demo";
import type { Aircraft } from "./traffic";

const HOUR = 3_600_000;
const recordedAt = Date.parse("2026-12-15T19:10:00Z");
const ac = (id: string, lat: number): Aircraft => ({
  id,
  callsign: id.toUpperCase(),
  type: "A320",
  registration: null,
  lat,
  lon: -0.45,
  altitudeFt: 2000,
  onGround: false,
  groundSpeedKt: 150,
  trackDeg: 270,
  verticalRateFpm: -700,
  ageSec: 1,
});

const rec: DemoRecording = {
  icao: "EGLL",
  recordedAt: new Date(recordedAt).toISOString(),
  stepS: 15,
  metar: {
    icao: "EGLL",
    raw: "EGLL 151850Z 24012KT CAVOK",
    observedAt: "2026-12-15T18:50:00.000Z",
    windDir: 240,
    windSpeedKt: 12,
    windGustKt: null,
    tempC: 8,
    dewpointC: 4,
    altimeterHpa: 1012,
    visibility: "10+",
    flightCategory: "VFR",
    clouds: [],
  },
  taf: {
    icao: "EGLL",
    raw: "TAF EGLL",
    issuedAt: "2026-12-15T17:00:00.000Z",
    validFrom: recordedAt / 1000 - 3600,
    validTo: recordedAt / 1000 + 23 * 3600,
    groups: [
      { change: "BASE", from: recordedAt / 1000 - 3600, to: recordedAt / 1000 + 23 * 3600, becomingEnd: null, probability: null, windDir: 240, windSpeedKt: 12, windGustKt: null },
      { change: "BECMG", from: recordedAt / 1000 + 3600, to: recordedAt / 1000 + 23 * 3600, becomingEnd: recordedAt / 1000 + 7200, probability: null, windDir: 60, windSpeedKt: 10, windGustKt: null },
    ],
  },
  frames: [
    { t: 0, aircraft: [ac("a", 51.47)] },
    { t: 15, aircraft: [ac("a", 51.471), ac("b", 51.5)] },
    { t: 30, aircraft: [ac("b", 51.49)] },
  ],
};

describe("demo mode", () => {
  it("knows which airports have a recording", () => {
    expect(isDemoAirport("egll")).toBe(true);
    expect(isDemoAirport("LTFM")).toBe(false);
  });

  it("steps through the frames with the wall clock and loops", () => {
    const t0 = 15_000 * 3 * 100; // the start of loop 100, frame 0
    expect(demoSnapshot(rec, t0).aircraft.map((a) => a.id)).toEqual(["a~100"]);
    expect(demoSnapshot(rec, t0 + 16_000).aircraft.map((a) => a.id)).toEqual(["a~100", "b~100"]);
    expect(demoSnapshot(rec, t0 + 31_000).aircraft.map((a) => a.id)).toEqual(["b~100"]);
    // Back to the first frame, as a new loop: new ids, so no false go-arounds.
    expect(demoSnapshot(rec, t0 + 46_000).aircraft.map((a) => a.id)).toEqual(["a~101"]);
    expect(demoSnapshot(rec, t0).fetchedAt).toBe(new Date(t0).toISOString());
  });

  it("moves the forecast forward by whole hours and keeps the METAR as recorded", () => {
    const now = recordedAt + 5 * HOUR + 20 * 60_000;
    expect(demoOffsetS(rec, now)).toBe(5 * 3600);
    expect(demoMetar(rec)?.observedAt).toBe("2026-12-15T18:50:00.000Z");
    const taf = demoTaf(rec, now)!;
    expect(taf.validFrom).toBe(rec.taf!.validFrom + 5 * 3600);
    expect(taf.groups[1].becomingEnd).toBe(rec.taf!.groups[1].becomingEnd! + 5 * 3600);
    expect(taf.groups[0].becomingEnd).toBeNull();
    expect(taf.issuedAt).toBe("2026-12-15T22:00:00.000Z");
  });

  it("copes with a recording without weather", () => {
    const bare = { ...rec, metar: null, taf: null };
    expect(demoMetar(bare)).toBeNull();
    expect(demoTaf(bare, recordedAt)).toBeNull();
  });
});
