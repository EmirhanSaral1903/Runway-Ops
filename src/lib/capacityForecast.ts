/**
 * Hour-by-hour runway capacity from the TAF runway forecast: each hour's
 * runway direction and headwind go through the capacity model.
 */
import { averageDelay, defaultRoles, FLEET_PRESETS, runwayServers, saturationCapacity, type FleetMix } from "./capacity";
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

export type DelayLevel = "low" | "moderate" | "severe";

/** Same thresholds as the capacity panel: under 4 min is low, under 10 min moderate. */
export function delayLevel(minutes: number): DelayLevel {
  return minutes < 4 ? "low" : minutes < 10 ? "moderate" : "severe";
}

export interface HourDelay {
  time: number;
  /** Average delay in minutes if the given demand continued; null when no runway is within limits. */
  delayMin: number | null;
  level: DelayLevel | null;
  change: boolean;
  active: string[];
}

/**
 * Expected delay per forecast hour if today's demand carried on: each hour's
 * runways and headwind go through the queue simulation (two hours of traffic,
 * two random seeds). In a runway-change hour the same traffic has to fit into
 * the 45 minutes that are left, so its demand is scaled up accordingly.
 */
export function delayOutlook(
  hours: readonly HourForecast[],
  airport: Airport,
  demand: { arrivals: number; departures: number },
  mix: FleetMix = FLEET_PRESETS.shortHaul,
): HourDelay[] {
  const cache = new Map<string, number>();
  const delayFor = (active: string[], headwind: number, scale: number) => {
    const servers = runwayServers(airport, active);
    const key = `${servers.map((s) => s.idents.join("/")).join(",")}|${headwind}|${scale}`;
    let d = cache.get(key);
    if (d === undefined) {
      const set = { headwindKt: headwind, minRadarNm: 3, roles: defaultRoles(servers.length) };
      d = averageDelay(demand.arrivals * scale, demand.departures * scale, mix, set, 2, [1, 2]) / 60;
      cache.set(key, d);
    }
    return d;
  };

  let prevActive: string[] | null = null;
  return hours.map((h) => {
    const active = h.best === null ? [] : h.active;
    const change = prevActive !== null && h.best !== null && !prevActive.includes(h.best) && prevActive.length > 0;
    prevActive = active;
    if (!active.length) return { time: h.time, delayMin: null, level: null, change, active };
    const headwind = Math.round((h.headwindKt ?? 0) / 5) * 5;
    const scale = change ? 60 / (60 - RUNWAY_CHANGE_LOSS_MIN) : 1;
    const delayMin = Math.round(delayFor(active, headwind, scale) * 10) / 10;
    return { time: h.time, delayMin, level: delayLevel(delayMin), change, active };
  });
}
