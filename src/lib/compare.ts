/**
 * Side-by-side summary of two airports: size, current runway use and the
 * capacity those runways give in the current wind.
 */
import { defaultRoles, FLEET_PRESETS, runwayServers, saturationCapacity, type FleetMix } from "./capacity";
import type { Airport, Metar } from "./types";
import { recommendRunway } from "./wind";

export interface AirportComparison {
  runways: number;
  longestFt: number;
  elevationFt: number | null;
  /** Runway ends the wind favours now (empty without a METAR or when none is within limits). */
  active: string[];
  /** Independent runways among the active ends. */
  independent: number;
  headwindKt: number | null;
  crosswindKt: number | null;
  /** Null when there is no METAR. */
  withinLimits: boolean | null;
  /** Balanced arrivals/departures per hour on the active runways; null without a METAR. */
  capacity: number | null;
}

/** Order the values compare in, when one airport is "better". */
export type Better = "a" | "b" | null;

export function summarizeAirport(
  airport: Airport,
  metar: Metar | null,
  mix: FleetMix = FLEET_PRESETS.shortHaul,
): AirportComparison {
  const base = {
    runways: airport.runways.length,
    longestFt: Math.max(0, ...airport.runways.map((r) => r.lengthFt)),
    elevationFt: airport.elevationFt,
  };
  if (!metar) {
    return { ...base, active: [], independent: 0, headwindKt: null, crosswindKt: null, withinLimits: null, capacity: null };
  }
  const rec = recommendRunway(airport.runways, metar.windDir, metar.windSpeedKt, metar.windGustKt);
  if (!rec.best) {
    const least = rec.ranked[0];
    return {
      ...base,
      active: [],
      independent: 0,
      headwindKt: least ? Math.round(least.steady.headwind) : null,
      crosswindKt: least ? Math.round(Math.abs(least.steady.crosswind)) : null,
      withinLimits: false,
      capacity: 0,
    };
  }
  const active = rec.active.map((a) => a.end.ident);
  const servers = runwayServers(airport, active);
  const capacity = saturationCapacity(0.5, mix, {
    headwindKt: rec.best.steady.headwind,
    minRadarNm: 3,
    roles: defaultRoles(servers.length),
  });
  return {
    ...base,
    active,
    independent: servers.length,
    headwindKt: Math.round(rec.best.steady.headwind),
    crosswindKt: Math.round(Math.abs(rec.best.steady.crosswind)),
    withinLimits: true,
    capacity: Math.round(capacity),
  };
}

/** Which side has the larger value (null on a tie or a missing value). */
export function larger(a: number | null, b: number | null): Better {
  if (a === null || b === null || a === b) return null;
  return a > b ? "a" : "b";
}

/**
 * Two hour-by-hour capacity forecasts on a common time axis: only the hours
 * both TAFs cover, at most `hours` of them.
 */
export function alignForecasts(
  a: readonly { time: number; capacity: number }[],
  b: readonly { time: number; capacity: number }[],
  hours = 24,
): { time: number[]; a: number[]; b: number[] } {
  const byTime = new Map(b.map((h) => [h.time, h.capacity]));
  const time: number[] = [];
  const va: number[] = [];
  const vb: number[] = [];
  for (const h of a) {
    const other = byTime.get(h.time);
    if (other === undefined) continue;
    time.push(h.time);
    va.push(h.capacity);
    vb.push(other);
    if (time.length === hours) break;
  }
  return { time, a: va, b: vb };
}
