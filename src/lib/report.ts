/**
 * The public JSON report for one airport (`/api/v1/runway/[icao]`): runway
 * data, the wind-based runway choice, capacity in the current wind and the
 * TAF runway forecast. Built from the same functions as the dashboard.
 */
import { capacityForecast } from "./capacityForecast";
import { summarizeAirport } from "./compare";
import { runwayForecast, type Taf } from "./taf";
import type { Airport, Metar } from "./types";
import { DEFAULT_LIMITS, recommendRunway } from "./wind";

export const REPORT_VERSION = 1;

const iso = (unixSeconds: number) => new Date(unixSeconds * 1000).toISOString();
const round1 = (v: number) => Math.round(v * 10) / 10;

export interface RunwayReport {
  version: number;
  generatedAt: string;
  airport: {
    icao: string;
    iata: string | null;
    name: string;
    city: string;
    country: string;
    lat: number;
    lon: number;
    elevationFt: number | null;
    runways: { id: string; lengthFt: number; surface: string; ends: { ident: string; headingTrue: number }[] }[];
  };
  weather: {
    raw: string;
    observedAt: string;
    windDir: number | null;
    windSpeedKt: number;
    windGustKt: number | null;
    flightCategory: string | null;
  } | null;
  runwayInUse: {
    calm: boolean;
    /** Recommended runway end; null when none is within the wind limits. */
    recommended: string | null;
    /** Every end used with it (parallel runways). */
    active: string[];
    independentRunways: number;
    /** Every runway end, best first. Tailwind and crosswind include gusts. */
    ends: { ident: string; headwindKt: number; crosswindKt: number; tailwindKt: number; withinLimits: boolean }[];
  } | null;
  capacity: { movementsPerHour: number; assumptions: string } | null;
  forecast: {
    issuedAt: string;
    validTo: string;
    changes: { time: string; from: string | null; to: string | null }[];
    hourly: { time: string; runway: string | null; capacity: number }[];
  } | null;
  /** Data sources that failed for this request. */
  unavailable: ("metar" | "taf")[];
  limits: { maxCrosswindKt: number; maxTailwindKt: number };
  disclaimer: string;
}

export function buildRunwayReport(
  airport: Airport,
  metar: Metar | null,
  taf: Taf | null,
  nowSeconds: number,
  unavailable: ("metar" | "taf")[] = [],
): RunwayReport {
  const summary = summarizeAirport(airport, metar);
  const rec = metar ? recommendRunway(airport.runways, metar.windDir, metar.windSpeedKt, metar.windGustKt) : null;
  const forecast = taf ? runwayForecast(taf, airport.runways, summary.active, nowSeconds) : null;
  const hourly = forecast ? capacityForecast(forecast.hours, airport) : null;

  return {
    version: REPORT_VERSION,
    generatedAt: iso(nowSeconds),
    airport: {
      icao: airport.icao,
      iata: airport.iata,
      name: airport.name,
      city: airport.city,
      country: airport.country,
      lat: airport.lat,
      lon: airport.lon,
      elevationFt: airport.elevationFt,
      runways: airport.runways.map((r) => ({
        id: r.id,
        lengthFt: r.lengthFt,
        surface: r.surface,
        ends: r.ends.map((e) => ({ ident: e.ident, headingTrue: round1(e.headingTrue) })),
      })),
    },
    weather: metar
      ? {
          raw: metar.raw,
          observedAt: metar.observedAt,
          windDir: metar.windDir,
          windSpeedKt: metar.windSpeedKt,
          windGustKt: metar.windGustKt,
          flightCategory: metar.flightCategory,
        }
      : null,
    runwayInUse:
      metar && rec
        ? {
            calm: rec.calm,
            recommended: rec.best?.end.ident ?? null,
            active: summary.active,
            independentRunways: summary.independent,
            ends: rec.ranked.map((r) => ({
              ident: r.end.ident,
              headwindKt: round1(r.steady.headwind),
              crosswindKt: round1(r.maxCrosswind),
              tailwindKt: round1(r.maxTailwind),
              withinLimits: r.withinLimits,
            })),
          }
        : null,
    capacity:
      summary.capacity !== null
        ? {
            movementsPerHour: summary.capacity,
            assumptions: "Balanced arrivals and departures, short-haul fleet mix, 3 NM radar separation, wind-based runway choice.",
          }
        : null,
    forecast:
      taf && forecast && hourly
        ? {
            issuedAt: taf.issuedAt,
            validTo: iso(taf.validTo),
            changes: forecast.changes.map((c) => ({ time: iso(c.time), from: c.from, to: c.to })),
            hourly: hourly.map((h, i) => ({ time: iso(h.time), runway: forecast.hours[i].best, capacity: h.capacity })),
          }
        : null,
    unavailable,
    limits: { ...DEFAULT_LIMITS },
    disclaimer: "Educational project. Not for operational, navigational or flight-planning use.",
  };
}
