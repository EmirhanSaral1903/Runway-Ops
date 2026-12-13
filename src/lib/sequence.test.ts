import { describe, expect, it } from "vitest";
import { arrivalSequence, sequenceRate, wakeCategory } from "./sequence";
import type { Aircraft, AircraftStatus } from "./traffic";
import { fromLocalMeters } from "./geo";
import type { Airport } from "./types";

const REF = { lat: 40, lon: 30 };
const at = (x: number, y: number) => fromLocalMeters(x, y, REF.lat, REF.lon);
const airport: Airport = {
  icao: "TEST",
  iata: null,
  name: "Test",
  city: "",
  country: "",
  type: "large_airport",
  ...REF,
  elevationFt: 0,
  runways: [],
};
const NM = 1852;

// Due south of the field, flying north towards it at 150 kt.
const inbound = (id: string, nmSouth: number, type = "A320", over: Partial<Aircraft> = {}): Aircraft => ({
  id,
  callsign: id.toUpperCase(),
  type,
  registration: null,
  ...at(0, -nmSouth * NM),
  altitudeFt: 4000,
  onGround: false,
  groundSpeedKt: 150,
  trackDeg: 0,
  verticalRateFpm: -500,
  ageSec: 0,
  ...over,
});

describe("wakeCategory", () => {
  it("maps type designators to ICAO wake categories", () => {
    expect(wakeCategory("A388")).toBe("J");
    expect(wakeCategory("B77W")).toBe("H");
    expect(wakeCategory("A359")).toBe("H");
    expect(wakeCategory("A320")).toBe("M");
    expect(wakeCategory("C172")).toBe("L");
    expect(wakeCategory(null)).toBe("M");
  });
});

describe("arrivalSequence", () => {
  const statuses: Record<string, AircraftStatus> = {};

  it("orders inbound aircraft by ETA and ignores the rest", () => {
    const seq = arrivalSequence(
      [
        inbound("c", 20),
        inbound("a", 5),
        inbound("b", 10),
        inbound("away", 8, "A320", { trackDeg: 180 }),
        inbound("parked", 0, "A320", { onGround: true, groundSpeedKt: 0 }),
      ],
      statuses,
      airport,
    );
    expect(seq.map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(seq[0].gapMin).toBeNull();
    // 5 NM × 1.2 at 150 kt = 2.4 min apart.
    expect(seq[1].gapMin).toBeCloseTo(2.4, 1);
    expect(seq[1].tight).toBe(false);
  });

  it("flags a follower too close behind a heavy", () => {
    // Medium 3 NM behind a heavy needs 5 NM (2 min at 150 kt).
    const seq = arrivalSequence([inbound("h", 5, "B77W"), inbound("m", 7.5)], statuses, airport);
    expect(seq[1].requiredMin).toBeCloseTo(2, 1);
    expect(seq[1].tight).toBe(true);
    // The same gap behind a medium is fine (3 NM radar minimum ≈ 1.2 min).
    const ok = arrivalSequence([inbound("a", 5), inbound("b", 7.5)], statuses, airport);
    expect(ok[1].tight).toBe(false);
  });

  it("uses the runway end for aircraft already on final", () => {
    const seq = arrivalSequence(
      [inbound("f", 4)],
      { f: { kind: "arrival", runwayEnd: "36", runwayId: "18/36", distanceNm: 4 } },
      airport,
    );
    expect(seq[0].runwayEnd).toBe("36");
    expect(seq[0].etaMin).toBeCloseTo(1.6, 1);
  });

  it("derives a landing rate from the sequence", () => {
    const seq = arrivalSequence([inbound("a", 5), inbound("b", 10), inbound("c", 15)], statuses, airport);
    expect(sequenceRate(seq)).toBeCloseTo(25, 0);
    expect(sequenceRate(seq.slice(0, 1))).toBeNull();
  });
});
