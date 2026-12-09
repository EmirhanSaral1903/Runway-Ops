import { describe, expect, it } from "vitest";
import { normalizeTaf, prevailingWind, runwayForecast, type Taf, type TafGroup } from "./taf";
import { fromLocalMeters } from "./geo";
import type { Runway } from "./types";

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

const H = 3600;
const T0 = 1_800_000_000 - (1_800_000_000 % H);
const g = (change: TafGroup["change"], fromH: number, toH: number, wind: [number | null, number, number?] | null, extra: Partial<TafGroup> = {}): TafGroup => ({
  change,
  from: T0 + fromH * H,
  to: T0 + toH * H,
  becomingEnd: null,
  probability: null,
  windDir: wind ? wind[0] : null,
  windSpeedKt: wind ? wind[1] : null,
  windGustKt: wind?.[2] ?? null,
  ...extra,
});

const taf: Taf = {
  icao: "TEST",
  raw: "",
  issuedAt: "",
  validFrom: T0,
  validTo: T0 + 16 * H,
  groups: [
    g("BASE", 0, 3, [270, 15]),
    g("TEMPO", 1, 3, [360, 25, 35]),
    g("BECMG", 3, 10, [90, 12], { becomingEnd: T0 + 5 * H }),
    g("FM", 8, 10, [null, 0]),
    g("FM", 10, 12, [270, 4]),
    g("FM", 12, 16, [270, 12]),
  ],
};

describe("prevailingWind", () => {
  it("applies BECMG only once the change is complete, flagging the transition", () => {
    expect(prevailingWind(taf.groups, T0 + 3 * H)).toEqual({ wind: { dir: 270, speedKt: 15, gustKt: null }, transition: true });
    expect(prevailingWind(taf.groups, T0 + 5 * H).wind?.dir).toBe(90);
  });

  it("ignores TEMPO groups and follows FM groups", () => {
    expect(prevailingWind(taf.groups, T0 + H).wind?.dir).toBe(270);
    expect(prevailingWind(taf.groups, T0 + 12 * H).wind).toEqual({ dir: 270, speedKt: 12, gustKt: null });
  });
});

describe("runwayForecast", () => {
  const { hours, changes } = runwayForecast(taf, runways, ["27"]);
  const at = (h: number) => hours.find((x) => x.time === T0 + h * H)!;

  it("produces one entry per hour of validity", () => {
    expect(hours).toHaveLength(16);
  });

  it("detects a runway change when the wind turns", () => {
    expect(at(4).best).toBe("27");
    expect(at(4).transition).toBe(true);
    expect(at(5).best).toBe("09");
    expect(changes[0]).toEqual({ time: T0 + 5 * H, from: "27", to: "09" });
  });

  it("keeps the runway in use in calm wind and with a light tailwind", () => {
    expect(at(8)).toMatchObject({ best: "09", calm: true });
    // 270/04 is a 4 kt tailwind on 09: tower keeps it rather than turning traffic around.
    expect(at(10)).toMatchObject({ best: "09", kept: true });
    expect(at(12).best).toBe("27");
    expect(changes.map((c) => c.to)).toEqual(["09", "27"]);
  });

  it("flags temporary winds that would put the runway out of limits", () => {
    // TEMPO 360/25G35: a 35 kt crosswind on runway 09/27.
    expect(at(1).temporary).toMatchObject({ differs: true, best: null });
    expect(at(0).temporary).toBeNull();
  });

  it("starts from the requested hour", () => {
    expect(runwayForecast(taf, runways, ["27"], T0 + 6 * H + 600).hours[0].time).toBe(T0 + 6 * H);
  });
});

describe("runwayForecast — when to switch", () => {
  // Add a crossing 36/18 runway so a northerly wind has a better option.
  const two: Runway[] = [
    ...runways,
    { id: "36/18", lengthFt: 9000, widthFt: 150, surface: "ASP", lighted: true, ends: [end("36", 0, 0), end("18", 0, 180)] },
  ];
  const mk = (groups: TafGroup[]): Taf => ({ ...taf, validTo: T0 + 4 * H, groups });

  it("keeps the runway in variable wind", () => {
    const r = runwayForecast(mk([g("BASE", 0, 2, [270, 12]), g("FM", 2, 4, [null, 6])]), two, ["27"]);
    expect(r.changes).toEqual([]);
    expect(r.hours[3].best).toBe("27");
  });

  it("switches when the crosswind on the current runway gets strong", () => {
    // 330/24: 21 kt crosswind on 27, while 36 has 21 kt of headwind.
    const r = runwayForecast(mk([g("BASE", 0, 2, [270, 12]), g("FM", 2, 4, [330, 24])]), two, ["27"]);
    expect(r.changes).toEqual([{ time: T0 + 2 * H, from: "27", to: "36" }]);
  });

  it("keeps the runway when the alternative is only slightly better", () => {
    // 315/14: 27 still has 10 kt of headwind, 36 has 10 kt too.
    const r = runwayForecast(mk([g("BASE", 0, 2, [270, 12]), g("FM", 2, 4, [315, 14])]), two, ["27"]);
    expect(r.changes).toEqual([]);
  });
});

describe("normalizeTaf", () => {
  it("maps aviationweather.gov groups, including VRB and PROB", () => {
    const t = normalizeTaf({
      icaoId: "KDEN",
      rawTAF: "TAF KDEN ...",
      issueTime: "2026-12-09T02:51:00.000Z",
      validTimeFrom: 1,
      validTimeTo: 2,
      fcsts: [
        { timeFrom: 1, timeTo: 2, timeBec: null, fcstChange: null, probability: null, wdir: "VRB", wspd: 6, wgst: null },
        { timeFrom: 1, timeTo: 2, timeBec: null, fcstChange: "PROB", probability: 40, wdir: null, wspd: null, wgst: null },
      ],
    });
    expect(t.groups[0]).toMatchObject({ change: "BASE", windDir: null, windSpeedKt: 6 });
    expect(t.groups[1]).toMatchObject({ change: "PROB", probability: 40, windSpeedKt: null });
  });
});
