import type { Airport, Runway, RunwayEnd } from "./types";
import { toLocalMeters } from "./geo";
import { angleDiff } from "./wind";

/** A single aircraft position, normalised across ADS-B providers. */
export interface Aircraft {
  /** ICAO 24-bit address (hex). */
  id: string;
  callsign: string | null;
  /** ICAO type designator, e.g. "A321". */
  type: string | null;
  registration: string | null;
  lat: number;
  lon: number;
  /** Barometric altitude in feet; null when unknown. */
  altitudeFt: number | null;
  onGround: boolean;
  groundSpeedKt: number | null;
  /** Track over ground, degrees true. */
  trackDeg: number | null;
  /** Feet per minute, positive = climbing. */
  verticalRateFpm: number | null;
  /** Seconds since this position was received. */
  ageSec: number;
}

export interface TrafficSnapshot {
  icao: string;
  source: "adsb.lol" | "opensky";
  /** ISO time the snapshot was taken by the server. */
  fetchedAt: string;
  aircraft: Aircraft[];
}

export type MovementKind = "arrival" | "departure" | "rolling";

export interface Movement {
  kind: MovementKind;
  /** Runway end the aircraft is using, e.g. "35R". */
  runwayEnd: string;
  runwayId: string;
  /** Distance to the threshold (arrivals) or from the runway end (departures), NM. */
  distanceNm: number;
}

export type AircraftStatus = Movement | { kind: "ground" } | { kind: "airborne" };

const M_PER_NM = 1852;
const FT_PER_M = 3.28084;

// Detection thresholds — tuned to be permissive enough for real ADS-B noise
// while rejecting overflights and aircraft on parallel arrivals to other fields.
const APPROACH_MAX_NM = 12;
const DEPARTURE_MAX_NM = 10;
const MAX_TRACK_DIFF_DEG = 20;
const ROLL_MAX_TRACK_DIFF_DEG = 15;
const BASE_LATERAL_M = 0.4 * M_PER_NM;
const MIN_ROLL_SPEED_KT = 40;

interface Frame {
  /** Distance along the runway heading from the threshold (m), negative = before it. */
  along: number;
  /** Perpendicular distance from the extended centreline (m). */
  cross: number;
}

/** Aircraft position relative to a runway end, in metres. */
export function runwayFrame(end: RunwayEnd, lat: number, lon: number): Frame {
  const p = toLocalMeters(lat, lon, end.lat, end.lon);
  const h = (end.headingTrue * Math.PI) / 180;
  const ux = Math.sin(h);
  const uy = Math.cos(h);
  return { along: p.x * ux + p.y * uy, cross: p.x * uy - p.y * ux };
}

function runwayLengthM(rw: Runway): number {
  const [a, b] = rw.ends;
  const d = toLocalMeters(b.lat, b.lon, a.lat, a.lon);
  return Math.hypot(d.x, d.y);
}

/**
 * Work out what an aircraft is doing relative to the airport's runways:
 * on final approach, climbing out after take-off, rolling on a runway,
 * taxiing, or just flying nearby.
 */
export function classifyAircraft(ac: Aircraft, airport: Airport): AircraftStatus {
  const elevation = airport.elevationFt ?? 0;
  const agl = ac.onGround ? 0 : ac.altitudeFt !== null ? ac.altitudeFt - elevation : null;
  const gs = ac.groundSpeedKt ?? 0;

  if (ac.onGround && gs < MIN_ROLL_SPEED_KT) return { kind: "ground" };
  if (ac.trackDeg === null) return ac.onGround ? { kind: "ground" } : { kind: "airborne" };

  // Every runway end the aircraft plausibly matches; the one closest to its
  // extended centreline wins (separates parallel runways).
  const candidates: (Movement & { lateral: number })[] = [];
  const consider = (m: Movement & { lateral: number }) => candidates.push(m);

  for (const rw of airport.runways) {
    const length = runwayLengthM(rw);
    const halfWidth = ((rw.widthFt ?? 150) / FT_PER_M) / 2;

    for (const end of rw.ends) {
      const trackDiff = Math.abs(angleDiff(ac.trackDeg, end.headingTrue));
      const { along, cross } = runwayFrame(end, ac.lat, ac.lon);
      const lateral = Math.abs(cross);

      // Take-off or landing roll: fast, on the runway surface, aligned.
      const lowEnough = agl !== null && agl < 100;
      if (
        (ac.onGround || lowEnough) &&
        gs >= MIN_ROLL_SPEED_KT &&
        trackDiff <= ROLL_MAX_TRACK_DIFF_DEG &&
        along >= -100 &&
        along <= length + 100 &&
        lateral <= halfWidth + 60
      ) {
        consider({ kind: "rolling", runwayEnd: end.ident, runwayId: rw.id, distanceNm: 0, lateral });
        continue;
      }
      if (ac.onGround || agl === null || trackDiff > MAX_TRACK_DIFF_DEG) continue;

      // Final approach: before the threshold, on the extended centreline,
      // low enough to be on a plausible descent path and not climbing.
      const distBefore = -along;
      if (distBefore > -200 && distBefore < APPROACH_MAX_NM * M_PER_NM) {
        const nm = Math.max(0, distBefore) / M_PER_NM;
        const maxLateral = BASE_LATERAL_M + 0.06 * Math.max(0, distBefore);
        // ~318 ft/NM is a 3° glide path; allow generous margin above it.
        const maxAgl = Math.min(4500, nm * 318 * 1.6 + 600);
        const notClimbing = ac.verticalRateFpm === null || ac.verticalRateFpm <= 300;
        if (lateral <= maxLateral && agl <= maxAgl && notClimbing) {
          consider({ kind: "arrival", runwayEnd: end.ident, runwayId: rw.id, distanceNm: nm, lateral });
          continue;
        }
      }

      // Departure: beyond the far end of the runway, aligned, climbing.
      const distPast = along - length;
      if (distPast > -300 && distPast < DEPARTURE_MAX_NM * M_PER_NM) {
        const maxLateral = BASE_LATERAL_M + 0.08 * Math.max(0, distPast);
        const climbing =
          ac.verticalRateFpm !== null ? ac.verticalRateFpm >= 200 : agl < 3000;
        if (lateral <= maxLateral && agl < 6000 && climbing) {
          consider({
            kind: "departure",
            runwayEnd: end.ident,
            runwayId: rw.id,
            distanceNm: Math.max(0, distPast) / M_PER_NM,
            lateral,
          });
        }
      }
    }
  }

  if (candidates.length > 0) {
    const best = candidates.reduce((a, b) => (b.lateral < a.lateral ? b : a));
    return { kind: best.kind, runwayEnd: best.runwayEnd, runwayId: best.runwayId, distanceNm: best.distanceNm };
  }
  return ac.onGround ? { kind: "ground" } : { kind: "airborne" };
}

export interface ObservedEnd {
  ident: string;
  arrivals: number;
  departures: number;
}

export type Agreement = "match" | "partial" | "mismatch" | "insufficient";

export interface RunwayUseObservation {
  /** Runway ends with observed traffic, busiest first. */
  observed: ObservedEnd[];
  movements: number;
  agreement: Agreement;
}

/**
 * Summarise which runway ends are actually in use and compare them with the
 * ends recommended from the wind.
 */
export function observeRunwayUse(
  statuses: AircraftStatus[],
  recommended: readonly string[],
): RunwayUseObservation {
  const byEnd = new Map<string, ObservedEnd>();
  let movements = 0;
  for (const s of statuses) {
    if (s.kind !== "arrival" && s.kind !== "departure" && s.kind !== "rolling") continue;
    movements++;
    const entry = byEnd.get(s.runwayEnd) ?? { ident: s.runwayEnd, arrivals: 0, departures: 0 };
    // A roll could be either; count it as a movement in that direction only.
    if (s.kind === "arrival") entry.arrivals++;
    else if (s.kind === "departure") entry.departures++;
    byEnd.set(s.runwayEnd, entry);
  }

  const observed = [...byEnd.values()].sort(
    (a, b) => b.arrivals + b.departures - (a.arrivals + a.departures) || a.ident.localeCompare(b.ident),
  );

  let agreement: Agreement = "insufficient";
  if (movements > 0 && recommended.length > 0) {
    const rec = new Set(recommended);
    const inRec = observed.filter((o) => rec.has(o.ident)).length;
    agreement = inRec === observed.length ? "match" : inRec === 0 ? "mismatch" : "partial";
  }
  return { observed, movements, agreement };
}

/** Bounding box of a circle around a point, for providers that query by box. */
export function boundingBox(lat: number, lon: number, radiusNm: number) {
  const dLat = radiusNm / 60;
  const dLon = radiusNm / (60 * Math.cos((lat * Math.PI) / 180));
  return { lamin: lat - dLat, lamax: lat + dLat, lomin: lon - dLon, lomax: lon + dLon };
}

/** Great-circle distance in NM (equirectangular — fine for < 50 NM). */
export function distanceNm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p = toLocalMeters(lat2, lon2, lat1, lon1);
  return Math.hypot(p.x, p.y) / M_PER_NM;
}

/**
 * The aircraft as it is estimated to be when the snapshot was taken: its
 * last reported position dead-reckoned forward by the report's age.
 * Ground aircraft that are (nearly) stationary are left in place.
 */
export function currentPosition(ac: Aircraft): Aircraft {
  if (ac.ageSec <= 0 || (ac.onGround && (ac.groundSpeedKt ?? 0) <= 5)) return ac;
  return { ...ac, ...extrapolate(ac, ac.ageSec), ageSec: 0 };
}

/**
 * Dead-reckon an aircraft forward by `seconds` along its track, so markers
 * move smoothly between polls.
 */
export function extrapolate(ac: Aircraft, seconds: number): { lat: number; lon: number } {
  if (ac.groundSpeedKt === null || ac.trackDeg === null || seconds <= 0) return { lat: ac.lat, lon: ac.lon };
  const dist = ac.groundSpeedKt * M_PER_NM * (seconds / 3600);
  const h = (ac.trackDeg * Math.PI) / 180;
  const dLat = (dist * Math.cos(h)) / 111_320;
  const dLon = (dist * Math.sin(h)) / (111_320 * Math.cos((ac.lat * Math.PI) / 180));
  return { lat: ac.lat + dLat, lon: ac.lon + dLon };
}

/** Look-ahead window for counting inbound aircraft, minutes. */
export const DEMAND_WINDOW_MIN = 10;

/**
 * Minutes until an aircraft could land, or null if it doesn't look like an
 * arrival: airborne, below ~12,000 ft above the field, not climbing and
 * heading roughly towards the airport (or already on final).
 */
export function inboundEtaMin(ac: Aircraft, status: AircraftStatus, airport: Airport): number | null {
  if (ac.onGround || ac.groundSpeedKt === null || ac.groundSpeedKt < 80) return null;
  const dist = distanceNm(ac.lat, ac.lon, airport.lat, airport.lon);
  if (status.kind === "arrival") return (status.distanceNm / ac.groundSpeedKt) * 60;
  const agl = ac.altitudeFt !== null ? ac.altitudeFt - (airport.elevationFt ?? 0) : null;
  if (agl === null || agl > 12_000 || (ac.verticalRateFpm ?? 0) > 300 || ac.trackDeg === null) return null;
  const toAirport = toLocalMeters(airport.lat, airport.lon, ac.lat, ac.lon);
  const bearing = (Math.atan2(toAirport.x, toAirport.y) * 180) / Math.PI;
  if (Math.abs(angleDiff(ac.trackDeg, bearing)) > 45) return null;
  // Vectoring onto final adds roughly a fifth to the straight-line distance.
  return ((dist * 1.2) / ac.groundSpeedKt) * 60;
}

/** Arrival rate (per hour) implied by aircraft that could land within the window. */
export function estimateArrivalRate(
  aircraft: Aircraft[],
  statuses: Record<string, AircraftStatus>,
  airport: Airport,
  windowMin = DEMAND_WINDOW_MIN,
): number {
  let n = 0;
  for (const ac of aircraft) {
    const eta = inboundEtaMin(ac, statuses[ac.id] ?? { kind: "airborne" }, airport);
    if (eta !== null && eta <= windowMin) n++;
  }
  return (n * 60) / windowMin;
}

/**
 * Departure rate (per hour) from a log of when each departing aircraft was
 * first seen. Uses the last `windowMin` minutes, or the time observed so far
 * (at least 3 minutes, roughly how long a departure stays in view).
 */
export function estimateDepartureRate(
  firstSeen: ReadonlyMap<string, number>,
  nowMs: number,
  observingSinceMs: number,
  windowMin = DEMAND_WINDOW_MIN,
): number {
  const windowMs = windowMin * 60_000;
  let n = 0;
  for (const t of firstSeen.values()) if (nowMs - t <= windowMs) n++;
  const observedMin = Math.min(windowMin, Math.max(3, (nowMs - observingSinceMs) / 60_000));
  return (n * 60) / observedMin;
}
