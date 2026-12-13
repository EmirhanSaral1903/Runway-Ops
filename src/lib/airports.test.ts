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

  it("understands Turkish city names, old spellings and metro codes", () => {
    const first = (q: string) => searchAirports(q).map((a) => a.icao);
    expect(first("Londra")).toEqual(expect.arrayContaining(["EGLL", "EGKK"]));
    expect(first("münih")[0]).toBe("EDDM");
    expect(first("Kahire")[0]).toBe("HECA");
    expect(first("bombay")[0]).toBe("VABB");
    expect(first("NYC")).toEqual(expect.arrayContaining(["KJFK", "KLGA"]));
    expect(first("lefkoşa")[0]).toBe("LCEN");
  });

  it("lists a country's large airports by its English or Turkish name", () => {
    for (const q of ["Germany", "almanya"]) {
      const found = searchAirports(q);
      expect(found.map((a) => a.icao)).toEqual(expect.arrayContaining(["EDDF", "EDDM"]));
      expect(found.every((a) => a.country === "DE")).toBe(true);
    }
    expect(searchAirports("ingiltere", 20).map((a) => a.icao)).toContain("EGLL");
    // A code or city match still beats the country list.
    expect(searchAirports("Türkiye", 30).every((a) => a.country === "TR")).toBe(true);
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
