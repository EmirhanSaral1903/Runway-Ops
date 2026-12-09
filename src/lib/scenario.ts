/**
 * Shareable scenario links: the performance calculator and the capacity
 * simulation store their inputs in the URL query string, so a scenario can
 * be copied and opened again with the same numbers.
 *
 * Parsing is strict: unknown values are dropped and numbers are clamped to
 * the ranges the panels accept, so a hand-edited link can't break a panel.
 */
import { getAircraftType } from "./aircraft";
import { FLEET_PRESETS, type FleetPreset, type RunwayRole } from "./capacity";
import { RUNWAY_CONDITIONS, type RunwayCondition } from "./performance";

export interface PerformanceScenario {
  mode?: "takeoff" | "landing";
  /** ICAO type code of a modelled aircraft. */
  type?: string;
  massKg?: number;
  /** Runway end ident, e.g. "06". */
  rwy?: string;
  condition?: RunwayCondition;
  oatC?: number;
  qnhHpa?: number;
  windDir?: number;
  windSpeedKt?: number;
}

export interface CapacityScenario {
  arrivals?: number;
  departures?: number;
  fleet?: FleetPreset;
  headwindKt?: number;
  minRadarNm?: number;
  /** Role per runway server, keyed by its idents joined with "/" (e.g. "27L/27R"). */
  roles?: Record<string, RunwayRole>;
  seed?: number;
  /** Closed runways, by runway id (e.g. "06R/24L"). */
  closed?: string[];
}

export interface Scenario {
  performance: PerformanceScenario | null;
  capacity: CapacityScenario | null;
}

const ROLES: readonly RunwayRole[] = ["mixed", "arrivals", "departures"];
const RUNWAY_IDENT = /^[0-9]{1,2}[LRCW]?$|^[NSEW]{1,2}$|^H[0-9]?$/i;

function num(value: string | null, min: number, max: number, step = 1): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const n = Number(value);
  if (!Number.isFinite(n)) return undefined;
  const clamped = Math.min(max, Math.max(min, n));
  return Math.round(clamped / step) * step;
}

function oneOf<T extends string>(value: string | null, options: readonly T[]): T | undefined {
  return options.find((o) => o === value);
}

/** Drop undefined fields; null when nothing is left. */
function compact<T extends object>(obj: T): T | null {
  const entries = Object.entries(obj).filter(([, v]) => v !== undefined);
  return entries.length ? (Object.fromEntries(entries) as T) : null;
}

export function parseScenario(search: string | URLSearchParams): Scenario {
  const q = typeof search === "string" ? new URLSearchParams(search) : search;

  const type = q.get("ac")?.toUpperCase();
  const rwy = q.get("rwy")?.toUpperCase();
  const performance = compact<PerformanceScenario>({
    mode: oneOf(q.get("mode"), ["takeoff", "landing"] as const),
    type: type && getAircraftType(type) ? type : undefined,
    massKg: num(q.get("mass"), 10_000, 600_000, 100),
    rwy: rwy && RUNWAY_IDENT.test(rwy) ? rwy : undefined,
    condition: oneOf(q.get("cond"), RUNWAY_CONDITIONS),
    oatC: num(q.get("oat"), -60, 60),
    qnhHpa: num(q.get("qnh"), 900, 1100),
    windDir: num(q.get("wdir"), 0, 360),
    windSpeedKt: num(q.get("wspd"), 0, 99),
  });

  const roles: Record<string, RunwayRole> = {};
  for (const part of (q.get("roles") ?? "").split(",")) {
    const [key, role] = part.split(":");
    const r = oneOf(role ?? null, ROLES);
    if (key && r && key.split("/").every((id) => RUNWAY_IDENT.test(id))) roles[key.toUpperCase()] = r;
  }
  const closed = (q.get("closed") ?? "")
    .split(",")
    .map((id) => id.toUpperCase())
    .filter((id) => id.split("/").length === 2 && id.split("/").every((e) => RUNWAY_IDENT.test(e)));
  const capacity = compact<CapacityScenario>({
    arrivals: num(q.get("arr"), 0, 80),
    departures: num(q.get("dep"), 0, 80),
    fleet: oneOf(q.get("fleet"), Object.keys(FLEET_PRESETS) as FleetPreset[]),
    headwindKt: num(q.get("hw"), -10, 40),
    minRadarNm: num(q.get("radar"), 2.5, 3, 0.5),
    roles: Object.keys(roles).length ? roles : undefined,
    seed: num(q.get("seed"), 1, 1_000_000),
    closed: closed.length ? closed : undefined,
  });

  return { performance, capacity };
}

export function performanceQuery(s: Required<PerformanceScenario>): URLSearchParams {
  return new URLSearchParams({
    mode: s.mode,
    ac: s.type,
    mass: String(Math.round(s.massKg)),
    rwy: s.rwy,
    cond: s.condition,
    oat: String(s.oatC),
    qnh: String(s.qnhHpa),
    wdir: String(s.windDir),
    wspd: String(s.windSpeedKt),
  });
}

export function capacityQuery(s: Required<CapacityScenario>): URLSearchParams {
  const q = new URLSearchParams({
    arr: String(s.arrivals),
    dep: String(s.departures),
    fleet: s.fleet,
    hw: String(s.headwindKt),
    radar: String(s.minRadarNm),
    roles: Object.entries(s.roles)
      .map(([key, role]) => `${key}:${role}`)
      .join(","),
    seed: String(s.seed),
  });
  if (s.closed.length) q.set("closed", s.closed.join(","));
  return q;
}

/** Absolute link to the current page with the given query and section anchor. */
export function shareUrl(query: URLSearchParams, anchor: string): string {
  const { origin, pathname } = window.location;
  // ":", "," and "/" are valid in a query string; keep them readable.
  const qs = query.toString().replace(/%3A/gi, ":").replace(/%2C/gi, ",").replace(/%2F/gi, "/");
  return `${origin}${pathname}?${qs}#${anchor}`;
}
