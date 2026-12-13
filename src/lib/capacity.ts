/**
 * Runway capacity and delay simulation.
 *
 * An event-driven model of one or more runways serving arrival and departure
 * queues under ICAO wake-turbulence separation:
 *
 * - Arrivals are spaced by distance on final (ICAO Doc 4444 wake minima or
 *   the radar minimum), converted to time with the follower's ground speed —
 *   so a headwind on final lowers capacity.
 * - Departures are spaced by time (wake minima or a minimum interval).
 * - On a mixed-mode runway a departure may only roll after the previous
 *   arrival has vacated and while the next arrival is still ≥ 2 NM out.
 *   Arrivals have priority; when departures have waited much longer than
 *   arrivals, controllers open a gap for them.
 *
 * Parallel runways closer than 760 m are treated as one runway (dependent);
 * runways further apart are independent. Educational simplification.
 */
import type { Airport, Runway, RunwayEnd } from "./types";
import { runwayFrame } from "./traffic";
import { angleDiff, recommendRunway } from "./wind";

export type WakeCat = "L" | "M" | "H" | "J";
export const WAKE_CATS: WakeCat[] = ["L", "M", "H", "J"];

export type FleetMix = Record<WakeCat, number>;

export const FLEET_PRESETS = {
  regional: { L: 0.15, M: 0.85, H: 0, J: 0 },
  shortHaul: { L: 0.02, M: 0.9, H: 0.08, J: 0 },
  hub: { L: 0, M: 0.72, H: 0.26, J: 0.02 },
  longHaul: { L: 0, M: 0.5, H: 0.44, J: 0.06 },
} satisfies Record<string, FleetMix>;
export type FleetPreset = keyof typeof FLEET_PRESETS;

/** Typical final-approach speeds, kt. */
const APPROACH_SPEED_KT: Record<WakeCat, number> = { L: 110, M: 140, H: 150, J: 155 };
/** Arrival runway occupancy time (threshold to vacated), s. */
const ARRIVAL_ROT_S: Record<WakeCat, number> = { L: 45, M: 50, H: 55, J: 60 };
/** Departure runway occupancy time (line-up to airborne), s. */
const DEPARTURE_ROT_S: Record<WakeCat, number> = { L: 35, M: 40, H: 50, J: 55 };
/** Minimum interval between successive departures without a wake constraint, s. */
const DEPARTURE_MIN_INTERVAL_S = 75;
/** A departure may roll only while the next arrival is at least this far out. */
const ARRIVAL_CLEAR_NM = 2;
/** Controllers open an arrival gap once departures wait this much longer than arrivals. */
const DEPARTURE_PATIENCE_S = 300;
/** Parallel runways closer than this are operated as one. */
export const DEPENDENT_SPACING_M = 760;

/** ICAO wake-turbulence separation on approach, NM (leader → follower). */
export function arrivalWakeNm(leader: WakeCat, follower: WakeCat): number {
  if (leader === "J") return follower === "J" ? 0 : follower === "H" ? 6 : follower === "M" ? 7 : 8;
  if (leader === "H") return follower === "L" ? 6 : follower === "M" ? 5 : 4;
  if (leader === "M" && follower === "L") return 5;
  return 0;
}

/** ICAO wake-turbulence separation between departures, s (leader → follower). */
function departureWakeS(leader: WakeCat, follower: WakeCat): number {
  if (leader === "J") return follower === "J" ? 0 : follower === "H" ? 120 : 180;
  if (leader === "H" && (follower === "M" || follower === "L")) return 120;
  return 0;
}

export type RunwayRole = "mixed" | "arrivals" | "departures";

export interface SimSettings {
  /** Headwind on final, kt (negative = tailwind). */
  headwindKt: number;
  /** Radar separation minimum on final, NM (3 or 2.5). */
  minRadarNm: number;
  /** Role of each independent runway (server). */
  roles: RunwayRole[];
}

export interface Flight {
  id: number;
  kind: "arr" | "dep";
  cat: WakeCat;
  /** Requested time (arrival ETA at threshold / departure ready time), s. */
  requested: number;
}

export interface ScheduledFlight extends Flight {
  /** Actual landing / take-off time, s. */
  actual: number;
  server: number;
}

interface Op {
  t: number;
  cat: WakeCat;
}
interface Server {
  role: RunwayRole;
  lastArr: Op | null;
  lastDep: Op | null;
}

const groundSpeedMs = (cat: WakeCat, headwindKt: number) =>
  (Math.max(60, APPROACH_SPEED_KT[cat] - headwindKt) * 1852) / 3600;

function earliestArrival(s: Server, f: Flight, set: SimSettings): number {
  let t = f.requested;
  const gs = groundSpeedMs(f.cat, set.headwindKt);
  if (s.lastArr) {
    const sepNm = Math.max(set.minRadarNm, arrivalWakeNm(s.lastArr.cat, f.cat));
    t = Math.max(t, s.lastArr.t + (sepNm * 1852) / gs, s.lastArr.t + ARRIVAL_ROT_S[s.lastArr.cat]);
  }
  if (s.lastDep) {
    // The departure must be airborne before the arrival crosses the threshold,
    // and the arrival must have been ≥ 2 NM out when the departure rolled.
    t = Math.max(t, s.lastDep.t + DEPARTURE_ROT_S[s.lastDep.cat], s.lastDep.t + (ARRIVAL_CLEAR_NM * 1852) / gs);
  }
  return t;
}

function earliestDeparture(s: Server, f: Flight): number {
  let t = f.requested;
  if (s.lastDep) t = Math.max(t, s.lastDep.t + Math.max(DEPARTURE_MIN_INTERVAL_S, departureWakeS(s.lastDep.cat, f.cat)));
  if (s.lastArr) t = Math.max(t, s.lastArr.t + ARRIVAL_ROT_S[s.lastArr.cat]);
  return t;
}

function best(servers: Server[], ok: (s: Server) => boolean, time: (s: Server) => number) {
  let result: { t: number; i: number } | null = null;
  servers.forEach((s, i) => {
    if (!ok(s)) return;
    const t = time(s);
    if (!result || t < result.t) result = { t, i };
  });
  return result as { t: number; i: number } | null;
}

/** Serve all flights and return their actual times. Flights are served first-come first-served per queue. */
export function simulate(flights: Flight[], set: SimSettings): ScheduledFlight[] {
  const servers: Server[] = (set.roles.length ? set.roles : (["mixed"] as RunwayRole[])).map((role) => ({
    role,
    lastArr: null,
    lastDep: null,
  }));
  const arrQ = flights.filter((f) => f.kind === "arr").sort((a, b) => a.requested - b.requested);
  const depQ = flights.filter((f) => f.kind === "dep").sort((a, b) => a.requested - b.requested);
  const takesArr = (s: Server) => s.role !== "departures";
  const takesDep = (s: Server) => s.role !== "arrivals";
  const out: ScheduledFlight[] = [];
  let ai = 0;
  let di = 0;

  const doArr = (t: number, i: number) => {
    const f = arrQ[ai++];
    servers[i].lastArr = { t, cat: f.cat };
    out.push({ ...f, actual: t, server: i });
  };
  const doDep = (t: number, i: number) => {
    const f = depQ[di++];
    servers[i].lastDep = { t, cat: f.cat };
    out.push({ ...f, actual: t, server: i });
  };

  while (ai < arrQ.length || di < depQ.length) {
    const a = ai < arrQ.length ? arrQ[ai] : null;
    const d = di < depQ.length ? depQ[di] : null;
    const bA = a ? best(servers, takesArr, (s) => earliestArrival(s, a, set)) : null;
    const bD = d ? best(servers, takesDep, (s) => earliestDeparture(s, d)) : null;

    // No runway can take this kind of traffic: it is never served.
    if (a && !bA) ai = arrQ.length;
    if (d && !bD) di = depQ.length;
    if (!bA && !bD) continue;
    if (!bA) {
      doDep(bD!.t, bD!.i);
      continue;
    }
    if (!bD) {
      doArr(bA.t, bA.i);
      continue;
    }

    if (bD.t < bA.t) {
      // Would releasing this departure push the next arrival back?
      const s = servers[bD.i];
      const saved = s.lastDep;
      s.lastDep = { t: bD.t, cat: d!.cat };
      const after = best(servers, takesArr, (x) => earliestArrival(x, a!, set))!;
      s.lastDep = saved;
      const depWait = bD.t - d!.requested;
      const arrWait = bA.t - a!.requested;
      if (after.t <= bA.t || depWait - arrWait > DEPARTURE_PATIENCE_S) {
        doDep(bD.t, bD.i);
        continue;
      }
    }
    doArr(bA.t, bA.i);
  }
  return out;
}

/** Small deterministic PRNG so a given seed always gives the same traffic. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleCat(mix: FleetMix, r: number): WakeCat {
  const total = WAKE_CATS.reduce((s, c) => s + mix[c], 0) || 1;
  let acc = 0;
  for (const c of WAKE_CATS) {
    acc += mix[c] / total;
    if (r < acc) return c;
  }
  return "M";
}

/** Random (Poisson) demand: `arrPerHour` arrivals and `depPerHour` departures over `hours`. */
export function generateDemand(
  arrPerHour: number,
  depPerHour: number,
  mix: FleetMix,
  hours: number,
  seed: number,
): Flight[] {
  const rnd = mulberry32(seed);
  const flights: Flight[] = [];
  const end = hours * 3600;
  for (const [kind, rate] of [
    ["arr", arrPerHour],
    ["dep", depPerHour],
  ] as const) {
    if (rate <= 0) continue;
    let t = 0;
    for (;;) {
      t += (-Math.log(1 - rnd()) * 3600) / rate;
      if (t >= end) break;
      flights.push({ id: flights.length, kind, cat: sampleCat(mix, rnd()), requested: t });
    }
  }
  return flights;
}

export interface SimStats {
  arrivals: number;
  departures: number;
  /** Mean delay, s. */
  avgArrDelay: number;
  avgDepDelay: number;
  avgDelay: number;
  /** 95th-percentile delay over all flights, s. */
  p95Delay: number;
  maxDelay: number;
  /** Movements per hour actually handled. */
  throughputPerHour: number;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function summarize(result: ScheduledFlight[]): SimStats {
  const arr = result.filter((f) => f.kind === "arr").map((f) => f.actual - f.requested);
  const dep = result.filter((f) => f.kind === "dep").map((f) => f.actual - f.requested);
  const all = [...arr, ...dep].sort((a, b) => a - b);
  const span = result.length ? Math.max(...result.map((f) => f.actual)) - Math.min(...result.map((f) => f.requested)) : 0;
  return {
    arrivals: arr.length,
    departures: dep.length,
    avgArrDelay: mean(arr),
    avgDepDelay: mean(dep),
    avgDelay: mean(all),
    p95Delay: all.length ? all[Math.min(all.length - 1, Math.floor(all.length * 0.95))] : 0,
    maxDelay: all.length ? all[all.length - 1] : 0,
    throughputPerHour: span > 0 ? (result.length / span) * 3600 : 0,
  };
}

/**
 * Saturation capacity: movements per hour when there is always traffic
 * waiting, with arrivals and departures in the given proportion.
 */
export function saturationCapacity(arrShare: number, mix: FleetMix, set: SimSettings, seed = 1): number {
  const rnd = mulberry32(seed);
  const n = 240;
  // Demand far above any runway's capacity (~200/h), so a queue always waits.
  const flights: Flight[] = Array.from({ length: n }, (_, id) => ({
    id,
    kind: rnd() < arrShare ? "arr" : "dep",
    cat: sampleCat(mix, rnd()),
    requested: id * 18,
  }));
  const out = simulate(flights, set);
  // Ignore the start-up transient: measure the middle of the run.
  const times = out.map((f) => f.actual).sort((a, b) => a - b);
  const lo = Math.floor(n * 0.1);
  const hi = Math.floor(n * 0.9);
  const span = times[hi] - times[lo];
  return span > 0 ? ((hi - lo) / span) * 3600 : 0;
}

/** Waiting aircraft (requested but not yet landed / departed) sampled every `stepS`. */
export function queueOverTime(result: ScheduledFlight[], hours: number, stepS = 300) {
  const points: { t: number; arr: number; dep: number }[] = [];
  for (let t = 0; t <= hours * 3600; t += stepS) {
    let arr = 0;
    let dep = 0;
    for (const f of result) {
      if (f.requested <= t && f.actual > t) {
        if (f.kind === "arr") arr++;
        else dep++;
      }
    }
    points.push({ t, arr, dep });
  }
  return points;
}

/** Mean delay averaged over several random seeds, s. */
export function averageDelay(
  arrPerHour: number,
  depPerHour: number,
  mix: FleetMix,
  set: SimSettings,
  hours: number,
  seeds: number[],
): number {
  return mean(seeds.map((seed) => summarize(simulate(generateDemand(arrPerHour, depPerHour, mix, hours, seed), set)).avgDelay));
}

export interface RunwayServer {
  /** Runway ends operated together as one runway. */
  idents: string[];
}

/**
 * Group the runway ends in use into independent runways: ends whose
 * centrelines are closer than 760 m are operated as one.
 */
export function runwayServers(airport: Airport, activeIdents: readonly string[]): RunwayServer[] {
  const ends: RunwayEnd[] = airport.runways.flatMap((r) => r.ends).filter((e) => activeIdents.includes(e.ident));
  const groups: RunwayEnd[][] = [];
  for (const end of ends) {
    const close = groups.find((g) =>
      g.some(
        (o) =>
          Math.abs(angleDiff(o.headingTrue, end.headingTrue)) <= 15 &&
          Math.abs(runwayFrame(o, end.lat, end.lon).cross) < DEPENDENT_SPACING_M,
      ),
    );
    if (close) close.push(end);
    else groups.push([end]);
  }
  return groups.map((g) => ({ idents: g.map((e) => e.ident) }));
}

/** Sensible default roles: one runway is mixed; with more, split arrivals and departures. */
export function defaultRoles(count: number): RunwayRole[] {
  if (count <= 1) return ["mixed"];
  const arrivals = Math.ceil(count / 2);
  return Array.from({ length: count }, (_, i) => (i < arrivals ? "arrivals" : "departures"));
}

/** Where traffic goes when some runways are closed. */
export interface ClosurePlan {
  /** Runways still open. */
  runways: Runway[];
  /** Runway ends in use after the closure. */
  idents: string[];
  /** Wind on the first end in use (null without wind data). */
  headwindKt: number | null;
  crosswindKt: number | null;
  /** False when no open runway is within the wind limits (the least bad one is used). */
  withinLimits: boolean;
  /** Traffic had to change direction: none of the ends in use before is still open. */
  directionChanged: boolean;
}

/**
 * Runway use after closing the runways in `closedIds` (runway ids such as
 * "06R/24L"). Ends already in use on open runways are kept, as a tower would;
 * otherwise the best open runway for the wind takes over.
 */
export function planWithClosures(
  airport: Airport,
  closedIds: readonly string[],
  activeIdents: readonly string[],
  wind: { dir: number | null; speedKt: number; gustKt: number | null } | null,
): ClosurePlan {
  const runways = airport.runways.filter((r) => !closedIds.includes(r.id));
  const openEnds = new Set(runways.flatMap((r) => r.ends.map((e) => e.ident)));
  const kept = activeIdents.filter((id) => openEnds.has(id));
  if (runways.length === 0) {
    return { runways, idents: [], headwindKt: null, crosswindKt: null, withinLimits: false, directionChanged: true };
  }

  if (!wind) {
    const longest = [...runways].sort((a, b) => b.lengthFt - a.lengthFt)[0];
    const idents = kept.length ? kept : [longest.ends[0].ident];
    return { runways, idents, headwindKt: null, crosswindKt: null, withinLimits: true, directionChanged: kept.length === 0 };
  }

  const rec = recommendRunway(runways, wind.dir, wind.speedKt, wind.gustKt);
  const keptEnd = kept.length ? rec.ranked.find((r) => r.end.ident === kept[0]) : undefined;
  const chosen = keptEnd && keptEnd.withinLimits ? keptEnd : (rec.best ?? rec.ranked[0]);
  const idents = chosen === keptEnd ? kept : rec.best ? rec.active.map((a) => a.end.ident) : [chosen.end.ident];
  return {
    runways,
    idents,
    headwindKt: chosen.steady.headwind,
    crosswindKt: Math.abs(chosen.steady.crosswind),
    withinLimits: chosen.withinLimits,
    directionChanged: !idents.some((id) => activeIdents.includes(id)),
  };
}
