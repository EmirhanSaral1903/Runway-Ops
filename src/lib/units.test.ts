import { describe, expect, it } from "vitest";
import { convertSpeed, DEFAULT_UNITS, formatLength, formatSpeed, parseUnits, serializeUnits } from "./units";

describe("units", () => {
  it("round-trips through the cookie and falls back on bad values", () => {
    expect(parseUnits(serializeUnits({ length: "ft", speed: "kmh" }))).toEqual({ length: "ft", speed: "kmh" });
    expect(parseUnits("yards-mph")).toEqual(DEFAULT_UNITS);
    expect(parseUnits(undefined)).toEqual(DEFAULT_UNITS);
  });

  it("converts and formats speeds", () => {
    expect(formatSpeed(12, "kt")).toBe("12 kt");
    expect(formatSpeed(12, "kmh")).toBe("22 km/h");
    expect(convertSpeed(-10, "kmh")).toBe(-19);
  });

  it("converts and formats lengths, optionally with the other unit", () => {
    expect(formatLength(11614, "ft", "en")).toBe("11,614 ft");
    expect(formatLength(11614, "m", "en")).toBe("3,540 m");
    expect(formatLength(325, "m", "en", true)).toBe("99 m (325 ft)");
    expect(formatLength(325, "ft", "en", true)).toBe("325 ft (99 m)");
  });
});
