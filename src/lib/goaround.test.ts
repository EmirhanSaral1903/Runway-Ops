import { describe, expect, it } from "vitest";
import { detectGoAround, type TrackSample } from "./goaround";

const T0 = 1_800_000_000_000;
const arrival = (distanceNm: number) => ({ kind: "arrival" as const, runwayEnd: "24L", runwayId: "06R/24L", distanceNm });
const s = (sec: number, status: TrackSample["status"], aglFt: number | null, vr: number, onGround = false): TrackSample => ({
  time: T0 + sec * 1000,
  status,
  aglFt,
  verticalRateFpm: vr,
  onGround,
});

describe("detectGoAround", () => {
  it("detects a climb-away from short final", () => {
    const ga = detectGoAround("abc", "PGT123", [
      s(0, arrival(3), 1000, -700),
      s(15, arrival(2.4), 700, -700),
      s(30, arrival(1.8), 500, 0),
      s(45, { kind: "airborne" }, 900, 2000),
    ]);
    expect(ga).toEqual({ id: "abc", callsign: "PGT123", runwayEnd: "24L", time: T0 + 45_000, lowestAglFt: 500 });
  });

  it("ignores a normal landing", () => {
    expect(
      detectGoAround("abc", "PGT123", [
        s(0, arrival(3), 1000, -700),
        s(15, arrival(1.5), 400, -700),
        s(30, { kind: "rolling", runwayEnd: "24L", runwayId: "06R/24L", distanceNm: 0 }, 0, 0, true),
        s(45, { kind: "ground" }, 0, 0, true),
      ]),
    ).toBeNull();
  });

  it("ignores a departure climbing out (it was never on final)", () => {
    expect(
      detectGoAround("abc", "PGT123", [
        s(0, { kind: "departure", runwayEnd: "24L", runwayId: "06R/24L", distanceNm: 0.5 }, 300, 2500),
        s(15, { kind: "airborne" }, 1200, 2500),
      ]),
    ).toBeNull();
  });

  it("ignores aircraft still high or far out, and short level-offs", () => {
    // Far out and high: an approach that levels off is not a go-around.
    expect(
      detectGoAround("abc", "X", [s(0, arrival(8), 3000, -500), s(15, { kind: "airborne" }, 3400, 800)]),
    ).toBeNull();
    // Climbing, but not enough height gained.
    expect(
      detectGoAround("abc", "X", [s(0, arrival(2), 800, -600), s(15, arrival(1.8), 750, 600), s(30, { kind: "airborne" }, 900, 600)]),
    ).toBeNull();
  });

  it("only looks a few minutes after the final", () => {
    expect(
      detectGoAround("abc", "X", [s(0, arrival(3), 900, -700), s(400, { kind: "airborne" }, 2000, 1500)]),
    ).toBeNull();
  });
});
