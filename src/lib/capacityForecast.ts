/**
 * Hour-by-hour runway capacity from the TAF runway forecast: each hour's
 * runway direction and headwind go through the capacity model.
 */
import { defaultRoles, FLEET_PRESETS, runwayServers, saturationCapacity, type FleetMix } from "./capacity";
import type { HourForecast } from "./taf";
import type { Airport } from "./types";

/** Minutes of capacity lost while traffic turns around for a runway change. */
export const RUNWAY_CHANGE_LOSS_MIN = 15;

export interface HourCapacity {
  time: number;
  /** Movements per hour (balanced arrivals/departures); 0 when no runway is within limits. */
  capacity: number;
  /** Runway ends in use that hour. */
  active: string[];
  /** A runway change happens during this hour (its capacity is reduced). */
  change: boolean;
  /** A temporary (TEMPO/PROB) wind could put the runway out of limits. */
  risk: boolean;
}

export function capacityForecast(
  hours: readonly HourForecast[],
  airport: Airport,
  mix: FleetMix = FLEET_PRESETS.shortHaul,
): HourCapacity[] {
  // Many hours share the same runways and similar wind: compute each case once.
  const cache = new Map<string, number>();
  const capacityFor = (active: string[], headwind: number) => {
    const servers = runwayServers(airport, active);
    const key = `${servers.map((s) => s.idents.join("/")).join(",")}|${headwind}`;
    let cap = cache.get(key);
    if (cap === undefined) {
      cap = servers.length
        ? saturationCapacity(0.5, mix, { headwindKt: headwind, minRadarNm: 3, roles: defaultRoles(servers.length) })
        : 0;
      cache.set(key, cap);
    }
    return cap;
  };

  let prevActive: string[] | null = null;
  return hours.map((h) => {
    const active = h.best === null ? [] : h.active;
    // Round the headwind to 5 kt steps: capacity changes little within that.
    const headwind = Math.round((h.headwindKt ?? 0) / 5) * 5;
    let capacity = active.length ? capacityFor(active, headwind) : 0;
    const change =
      prevActive !== null && h.best !== null && !prevActive.includes(h.best) && prevActive.length > 0;
    if (change) capacity *= 1 - RUNWAY_CHANGE_LOSS_MIN / 60;
    prevActive = active;
    return {
      time: h.time,
      capacity: Math.round(capacity),
      active,
      change,
      risk: h.temporary?.differs ?? false,
    };
  });
}
