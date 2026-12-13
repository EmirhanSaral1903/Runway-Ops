import { describe, expect, it } from "vitest";
import { getAirport } from "./airports";
import { openApiDocument, RUNWAY_REPORT_SCHEMA } from "./openapi";
import { buildRunwayReport } from "./report";
import type { Taf } from "./taf";
import type { Metar } from "./types";

type Schema = Record<string, unknown>;

/**
 * Just enough JSON Schema to check the report: type (incl. arrays of types),
 * required, additionalProperties: false, properties, items, enum and const.
 * Returns the paths that don't match.
 */
function validate(value: unknown, schema: Schema, path = "$"): string[] {
  const types = ([] as string[]).concat((schema.type as string | string[]) ?? []);
  const typeOf = (v: unknown) =>
    v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v;
  const actual = typeOf(value);
  if (types.length && !types.includes(actual) && !(actual === "integer" && types.includes("number"))) {
    return [`${path}: expected ${types.join("|")}, got ${actual}`];
  }
  if ("const" in schema && value !== schema.const) return [`${path}: expected ${String(schema.const)}`];
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) return [`${path}: ${String(value)} not in enum`];
  const errors: string[] = [];
  if (actual === "object" && schema.properties) {
    const obj = value as Record<string, unknown>;
    const props = schema.properties as Record<string, Schema>;
    for (const key of (schema.required as string[]) ?? []) if (!(key in obj)) errors.push(`${path}.${key}: missing`);
    for (const [key, v] of Object.entries(obj)) {
      if (props[key]) errors.push(...validate(v, props[key], `${path}.${key}`));
      else if (schema.additionalProperties === false) errors.push(`${path}.${key}: not documented`);
    }
  }
  if (actual === "array" && schema.items) {
    (value as unknown[]).forEach((v, i) => errors.push(...validate(v, schema.items as Schema, `${path}[${i}]`)));
  }
  return errors;
}

const NOW = 1_800_000_000;
const metar: Metar = {
  icao: "LTFJ",
  raw: "LTFJ 010000Z 24012G25KT CAVOK 15/05 Q1013",
  observedAt: "2027-01-15T08:00:00Z",
  windDir: 240,
  windSpeedKt: 12,
  windGustKt: 25,
  tempC: 15,
  dewpointC: 5,
  altimeterHpa: 1013,
  visibility: "10+",
  flightCategory: "VFR",
  clouds: [],
};
const taf: Taf = {
  icao: "LTFJ",
  raw: "TAF LTFJ",
  issuedAt: "2027-01-15T08:00:00Z",
  validFrom: NOW,
  validTo: NOW + 24 * 3600,
  groups: [
    { change: "BASE", from: NOW, to: NOW + 12 * 3600, becomingEnd: null, probability: null, windDir: 240, windSpeedKt: 12, windGustKt: null },
    { change: "FM", from: NOW + 12 * 3600, to: NOW + 24 * 3600, becomingEnd: null, probability: null, windDir: 60, windSpeedKt: 15, windGustKt: null },
  ],
};

describe("OpenAPI description", () => {
  it("matches full reports for several airports", () => {
    for (const icao of ["LTFJ", "EGLL", "KJFK", "LTFM"]) {
      const report = buildRunwayReport(getAirport(icao)!, { ...metar, icao }, { ...taf, icao }, NOW);
      expect(validate(report, RUNWAY_REPORT_SCHEMA), icao).toEqual([]);
    }
  });

  it("matches reports with missing weather, calm wind and variable wind", () => {
    const ltfj = getAirport("LTFJ")!;
    const reports = [
      buildRunwayReport(ltfj, null, null, NOW, ["metar", "taf"]),
      buildRunwayReport(ltfj, { ...metar, windDir: 0, windSpeedKt: 0, windGustKt: null }, null, NOW),
      buildRunwayReport(ltfj, { ...metar, windDir: null, windSpeedKt: 4, windGustKt: null, flightCategory: null }, taf, NOW),
    ];
    for (const r of reports) expect(validate(r, RUNWAY_REPORT_SCHEMA)).toEqual([]);
  });

  it("catches a field the description doesn't know about", () => {
    const report = { ...buildRunwayReport(getAirport("LTFJ")!, metar, taf, NOW), extra: 1 };
    expect(validate(report, RUNWAY_REPORT_SCHEMA)).toEqual(["$.extra: not documented"]);
  });

  it("is a well-formed OpenAPI 3.1 document", () => {
    const doc = openApiDocument("https://example.test");
    expect(doc.openapi).toBe("3.1.0");
    expect(doc.servers[0].url).toBe("https://example.test");
    const op = doc.paths["/api/v1/runway/{icao}"].get;
    expect(Object.keys(op.responses)).toEqual(["200", "400", "404"]);
    // Every $ref points at a defined schema.
    const refs = JSON.stringify(doc).match(/#\/components\/schemas\/\w+/g) ?? [];
    for (const ref of refs) expect(doc.components.schemas).toHaveProperty(ref.split("/").pop()!);
  });
});
