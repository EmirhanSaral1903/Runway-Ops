import { describe, expect, it } from "vitest";
import { getAirport, normalize, searchAirports } from "./airports";

describe("airport search", () => {
  it("finds airports by exact ICAO and IATA code", () => {
    expect(searchAirports("LTFM")[0].icao).toBe("LTFM");
    expect(searchAirports("ist")[0].icao).toBe("LTFM");
    expect(searchAirports("JFK")[0].icao).toBe("KJFK");
  });

  it("matches city names regardless of Turkish characters", () => {
    expect(normalize("İstanbul")).toBe("istanbul");
    const icaos = searchAirports("istanbul").map((a) => a.icao);
    expect(icaos).toEqual(expect.arrayContaining(["LTFM", "LTFJ"]));
  });

  it("ignores queries shorter than two characters", () => {
    expect(searchAirports("a")).toEqual([]);
  });

  it("returns runway geometry for an airport", () => {
    const a = getAirport("ltfm");
    expect(a?.runways.length).toBeGreaterThanOrEqual(5);
    for (const rw of a!.runways) {
      const diff = Math.abs(rw.ends[0].headingTrue - rw.ends[1].headingTrue);
      expect(Math.abs(diff - 180)).toBeLessThan(3);
    }
  });
});
