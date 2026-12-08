import { describe, expect, it } from "vitest";
import { analyseRunways, angleDiff, recommendRunway, windComponents } from "./wind";
import type { Runway } from "./types";

const rw = (id: string, h1: number, h2: number, lengthFt = 10000): Runway => {
  const [a, b] = id.split("/");
  return {
    id,
    lengthFt,
    widthFt: 150,
    surface: "ASP",
    lighted: true,
    ends: [
      { ident: a, lat: 0, lon: 0, headingTrue: h1, elevationFt: 0, displacedThresholdFt: 0 },
      { ident: b, lat: 0, lon: 0, headingTrue: h2, elevationFt: 0, displacedThresholdFt: 0 },
    ],
  };
};

describe("angleDiff", () => {
  it("wraps around north", () => {
    expect(angleDiff(10, 350)).toBe(20);
    expect(angleDiff(350, 10)).toBe(-20);
    expect(angleDiff(180, 0)).toBe(180);
  });
});

describe("windComponents", () => {
  it("is a pure headwind when wind is aligned", () => {
    const c = windComponents(90, 20, 90);
    expect(c.headwind).toBeCloseTo(20);
    expect(c.crosswind).toBeCloseTo(0);
  });

  it("is a pure tailwind from behind", () => {
    expect(windComponents(270, 15, 90).headwind).toBeCloseTo(-15);
  });

  it("gives a right crosswind at 90° to the right", () => {
    const c = windComponents(180, 10, 90);
    expect(c.headwind).toBeCloseTo(0);
    expect(c.crosswind).toBeCloseTo(10);
  });

  it("splits a 30° wind correctly", () => {
    const c = windComponents(60, 20, 30);
    expect(c.headwind).toBeCloseTo(20 * Math.cos(Math.PI / 6));
    expect(c.crosswind).toBeCloseTo(10);
  });
});

describe("recommendRunway", () => {
  const runways = [rw("09/27", 90, 270), rw("18/36", 180, 360, 6000)];

  it("picks the runway most into wind", () => {
    expect(recommendRunway(runways, 260, 15).best?.end.ident).toBe("27");
    expect(recommendRunway(runways, 350, 15).best?.end.ident).toBe("36");
  });

  it("prefers the longest runway when calm", () => {
    const r = recommendRunway(runways, 0, 0);
    expect(r.calm).toBe(true);
    expect(r.best?.runwayId).toBe("09/27");
  });

  it("rejects ends with excessive crosswind", () => {
    const r = recommendRunway([rw("09/27", 90, 270)], 180, 40);
    expect(r.best).toBeNull();
  });

  it("uses gusts for limit checks", () => {
    const ranked = analyseRunways([rw("09/27", 90, 270)], 270, 5, 15);
    const end09 = ranked.find((x) => x.end.ident === "09")!;
    expect(end09.maxTailwind).toBeCloseTo(15);
    expect(end09.withinLimits).toBe(false);
  });

  it("activates all parallel runway ends in the same direction", () => {
    const parallel = [rw("17L/35R", 179, 359), rw("17R/35L", 179, 359), rw("09/27", 89, 269)];
    const r = recommendRunway(parallel, 200, 15);
    expect(r.active.map((a) => a.end.ident).sort()).toEqual(["17L", "17R"]);
  });

  it("treats variable wind as worst case", () => {
    const ranked = analyseRunways([rw("09/27", 90, 270)], null, 5);
    expect(ranked.every((x) => x.maxCrosswind === 5 && x.maxTailwind === 5)).toBe(true);
  });
});
