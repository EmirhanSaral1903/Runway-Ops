/**
 * OpenAPI 3.1 description of the public API, served at /api/v1/openapi.json.
 * A unit test checks real reports against `RunwayReport` below, so the
 * description can't drift from what the endpoint returns.
 */
import { REPORT_VERSION } from "./report";

type Schema = Record<string, unknown>;

const str: Schema = { type: "string" };
const num: Schema = { type: "number" };
const int: Schema = { type: "integer" };
const bool: Schema = { type: "boolean" };
const dateTime: Schema = { type: "string", format: "date-time" };
const nullable = (s: Schema): Schema => ({ ...s, type: [s.type as string, "null"] });
const object = (properties: Record<string, Schema>, description?: string): Schema => ({
  type: "object",
  ...(description ? { description } : {}),
  required: Object.keys(properties),
  additionalProperties: false,
  properties,
});
const nullableObject = (properties: Record<string, Schema>, description: string): Schema => ({
  ...object(properties, description),
  type: ["object", "null"],
});
const array = (items: Schema): Schema => ({ type: "array", items });

export const RUNWAY_REPORT_SCHEMA: Schema = object({
  version: { type: "integer", const: REPORT_VERSION },
  generatedAt: dateTime,
  airport: object({
    icao: str,
    iata: nullable(str),
    name: str,
    city: str,
    country: { type: "string", description: "ISO 3166-1 alpha-2 country code." },
    lat: num,
    lon: num,
    elevationFt: nullable(num),
    runways: array(
      object({
        id: { type: "string", examples: ["06L/24R"] },
        lengthFt: num,
        surface: str,
        ends: array(object({ ident: str, headingTrue: { type: "number", description: "Degrees true." } })),
      }),
    ),
  }),
  weather: nullableObject(
    {
      raw: str,
      observedAt: dateTime,
      windDir: { type: ["integer", "null"], description: "Degrees true; null when variable." },
      windSpeedKt: num,
      windGustKt: nullable(num),
      flightCategory: { type: ["string", "null"], examples: ["VFR", "MVFR", "IFR", "LIFR"] },
    },
    "Latest METAR; null when none is available.",
  ),
  runwayInUse: nullableObject(
    {
      calm: bool,
      recommended: { type: ["string", "null"], description: "Runway end the wind favours; null when none is within limits." },
      active: { ...array(str), description: "Every end used with the recommended one (parallel runways)." },
      independentRunways: int,
      ends: {
        ...array(object({ ident: str, headwindKt: num, crosswindKt: num, tailwindKt: num, withinLimits: bool })),
        description: "Every runway end, best first. Crosswind and tailwind include gusts.",
      },
    },
    "Wind-based runway choice; null without a METAR.",
  ),
  capacity: nullableObject(
    { movementsPerHour: int, assumptions: str },
    "Movements per hour the runways in use can handle in this wind.",
  ),
  forecast: nullableObject(
    {
      issuedAt: dateTime,
      validTo: dateTime,
      changes: array(object({ time: dateTime, from: nullable(str), to: nullable(str) })),
      hourly: array(object({ time: dateTime, runway: nullable(str), capacity: int })),
    },
    "Runway forecast from the TAF; null without a TAF.",
  ),
  unavailable: array({ type: "string", enum: ["metar", "taf"] }),
  limits: object({ maxCrosswindKt: num, maxTailwindKt: num }),
  disclaimer: str,
});

const error = (description: string) => ({
  description,
  content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
});

export function openApiDocument(serverUrl: string) {
  return {
    openapi: "3.1.0",
    info: {
      title: "Runway Ops API",
      version: `${REPORT_VERSION}.0.0`,
      description:
        "Runway in use, wind components, capacity and the TAF runway forecast for about 4,400 airports. Free, no key, open CORS. Educational project: not for operational, navigational or flight-planning use.",
    },
    servers: [{ url: serverUrl }],
    paths: {
      "/api/v1/runway/{icao}": {
        get: {
          operationId: "getRunwayReport",
          summary: "Runway report for one airport",
          parameters: [
            {
              name: "icao",
              in: "path",
              required: true,
              description: "Four-letter ICAO code, e.g. LTFM.",
              schema: { type: "string", pattern: "^[A-Za-z0-9]{4}$" },
            },
          ],
          responses: {
            "200": {
              description: "The report. Cached for about 5 minutes.",
              content: { "application/json": { schema: { $ref: "#/components/schemas/RunwayReport" } } },
            },
            "400": error("Malformed ICAO code."),
            "404": error("Airport not covered."),
          },
        },
      },
    },
    components: {
      schemas: {
        RunwayReport: RUNWAY_REPORT_SCHEMA,
        Error: object({ error: str }),
      },
    },
  };
}
