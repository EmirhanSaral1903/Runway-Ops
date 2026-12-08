/**
 * Simplified take-off and landing distance model.
 *
 * A first-principles physics model (density, thrust lapse, drag, rolling
 * friction, slope, wind) is calibrated per aircraft type so that it
 * reproduces the published reference field length at the reference
 * condition. The physics then scales that reference to other conditions.
 *
 * All-engines-operating only — no engine-failure (V1 / ASDA) analysis.
 * Educational use only, NOT for flight planning.
 */
import type { AircraftType } from "./aircraft";

const G = 9.80665;
const RHO0 = 1.225;
const KT = 0.514444; // m/s per knot
const SCREEN_TAKEOFF_M = 10.67; // 35 ft
const SCREEN_LANDING_M = 15.24; // 50 ft
const GLIDE_RAD = (3 * Math.PI) / 180;

export type RunwayCondition = "dry" | "wet" | "snow" | "ice";
export const RUNWAY_CONDITIONS: RunwayCondition[] = ["dry", "wet", "snow", "ice"];

/** Rolling resistance during the take-off run (snow ~ slush drag). */
const ROLLING_FRICTION: Record<RunwayCondition, number> = { dry: 0.02, wet: 0.025, snow: 0.05, ice: 0.02 };
/** Average braking deceleration on the landing roll, m/s². */
const BRAKING_DECEL: Record<RunwayCondition, number> = { dry: 3.0, wet: 2.0, snow: 1.3, ice: 0.7 };

const CD_GROUND = 0.08;
const CL_GROUND = 0.5;
const LIFT_TO_DRAG_TAKEOFF = 8;

export interface Conditions {
  /** Runway threshold elevation, ft. */
  elevationFt: number;
  qnhHpa: number;
  oatC: number;
  /** Wind component along the runway, kt; negative = tailwind. */
  headwindKt: number;
  /** Runway slope in the direction of travel, %; positive = uphill. */
  slopePct: number;
  condition: RunwayCondition;
}

export const REFERENCE_CONDITIONS: Conditions = {
  elevationFt: 0,
  qnhHpa: 1013.25,
  oatC: 15,
  headwindKt: 0,
  slopePct: 0,
  condition: "dry",
};

export interface Atmosphere {
  pressureAltitudeFt: number;
  densityAltitudeFt: number;
  /** Air density, kg/m³. */
  density: number;
  /** Density ratio ρ/ρ₀. */
  sigma: number;
}

/** ISA-based atmosphere from field elevation, QNH and outside air temperature. */
export function atmosphere(elevationFt: number, qnhHpa: number, oatC: number): Atmosphere {
  const pressureAltitudeFt = elevationFt + (1013.25 - qnhHpa) * 27;
  const pressure = 101_325 * Math.pow(1 - 6.8756e-6 * pressureAltitudeFt, 5.2559);
  const density = pressure / (287.05 * (oatC + 273.15));
  const sigma = density / RHO0;
  const densityAltitudeFt = (1 - Math.pow(sigma, 1 / 4.2559)) / 6.8756e-6;
  return { pressureAltitudeFt, densityAltitudeFt, density, sigma };
}

/** Regulatory-style wind factoring: 50 % of headwind, 150 % of tailwind. */
export function factoredWind(headwindKt: number): number {
  return headwindKt >= 0 ? 0.5 * headwindKt : 1.5 * headwindKt;
}

interface RawTakeoff {
  distance: number;
  groundRoll: number;
  stallTas: number;
}

function rawTakeoff(ac: AircraftType, massKg: number, c: Conditions): RawTakeoff {
  const atm = atmosphere(c.elevationFt, c.qnhHpa, c.oatC);
  const rho = atm.density;
  const W = massKg * G;
  const S = ac.wingArea;
  const wind = factoredWind(c.headwindKt) * KT;
  const slope = Math.atan(c.slopePct / 100);

  const stallTas = Math.sqrt((2 * W) / (rho * S * ac.clMaxTakeoff));
  const vlof = 1.15 * stallTas;
  const thrust = (v: number) => ac.staticThrust * Math.pow(atm.sigma, 0.75) * (1 - 0.0013 * (v / KT));

  // Mean acceleration evaluated at 0.7 · VLOF (airspeed).
  const v = 0.7 * vlof;
  const q = 0.5 * rho * v * v * S;
  const friction = ROLLING_FRICTION[c.condition] * Math.max(0, W - q * CL_GROUND);
  const accel = (thrust(v) - q * CD_GROUND - friction - W * Math.sin(slope)) / massKg;
  if (accel <= 0) return { distance: Infinity, groundRoll: Infinity, stallTas };

  const groundSpeed = Math.max(0, vlof - wind);
  const groundRoll = (groundSpeed * groundSpeed) / (2 * accel);

  // Airborne segment to 35 ft: transition plus steady climb.
  const gamma = Math.max(0.03, (thrust(vlof) - W / LIFT_TO_DRAG_TAKEOFF) / W);
  const windRatio = groundSpeed / vlof;
  const airborne = (SCREEN_TAKEOFF_M / gamma + 2 * vlof) * windRatio;

  return { distance: 1.15 * (groundRoll + airborne), groundRoll, stallTas };
}

function rawLanding(ac: AircraftType, massKg: number, c: Conditions, condition: RunwayCondition) {
  const rho = atmosphere(c.elevationFt, c.qnhHpa, c.oatC).density;
  const W = massKg * G;
  const wind = factoredWind(c.headwindKt) * KT;
  const slope = Math.atan(c.slopePct / 100);

  const stallTas = Math.sqrt((2 * W) / (rho * ac.wingArea * ac.clMaxLanding));
  const vref = 1.3 * stallTas;
  const groundSpeed = Math.max(1, vref - wind);

  // From 50 ft on a 3° path plus a short flare, then braking.
  const air = (SCREEN_LANDING_M / Math.tan(GLIDE_RAD)) * (groundSpeed / vref) + 2 * groundSpeed;
  const decel = BRAKING_DECEL[condition] + G * Math.sin(slope);
  const ground = 2 * groundSpeed + (groundSpeed * groundSpeed) / (2 * Math.max(0.2, decel));
  return { actual: air + ground, stallTas };
}

/** Required landing distance with operational factors (dry ÷ 0.6, +15 % wet / contaminated). */
function rawLandingRequired(ac: AircraftType, massKg: number, c: Conditions) {
  const dry = rawLanding(ac, massKg, c, "dry");
  if (c.condition === "dry") return { required: dry.actual / 0.6, stallTas: dry.stallTas };
  const actual = rawLanding(ac, massKg, c, c.condition).actual;
  return { required: Math.max((dry.actual / 0.6) * 1.15, 1.15 * actual), stallTas: dry.stallTas };
}

/** Scale factor that makes the model reproduce the published reference values. */
export function calibration(ac: AircraftType) {
  return {
    takeoff: ac.refTakeoffFieldLength / rawTakeoff(ac, ac.mtow, REFERENCE_CONDITIONS).distance,
    landing: ac.refLandingFieldLength / rawLandingRequired(ac, ac.mlw, REFERENCE_CONDITIONS).required,
  };
}

export type Verdict = "ok" | "marginal" | "insufficient";

export interface PerformanceResult {
  requiredM: number;
  availableM: number;
  /** (available − required) / available. */
  margin: number;
  verdict: Verdict;
  atmosphere: Atmosphere;
  /** Indicated airspeeds, kt. */
  speeds: Record<string, number>;
}

function verdictFor(margin: number): Verdict {
  if (margin >= 0.1) return "ok";
  if (margin >= 0) return "marginal";
  return "insufficient";
}

function result(requiredM: number, availableM: number, atm: Atmosphere, speeds: Record<string, number>): PerformanceResult {
  const margin = Number.isFinite(requiredM) ? (availableM - requiredM) / availableM : -Infinity;
  return { requiredM, availableM, margin, verdict: verdictFor(margin), atmosphere: atm, speeds };
}

/** Calibrated take-off distance required (to 35 ft, AEO, +15 %). */
export function takeoffDistance(ac: AircraftType, massKg: number, c: Conditions): number {
  return rawTakeoff(ac, massKg, c).distance * calibration(ac).takeoff;
}

/** Calibrated landing distance required (from 50 ft, factored). */
export function landingDistance(ac: AircraftType, massKg: number, c: Conditions): number {
  return rawLandingRequired(ac, massKg, c).required * calibration(ac).landing;
}

const toIas = (tas: number, sigma: number) => Math.round((tas * Math.sqrt(sigma)) / KT);

export function takeoffPerformance(ac: AircraftType, massKg: number, c: Conditions, availableM: number) {
  const atm = atmosphere(c.elevationFt, c.qnhHpa, c.oatC);
  const raw = rawTakeoff(ac, massKg, c);
  const required = raw.distance * calibration(ac).takeoff;
  return result(required, availableM, atm, {
    vr: toIas(1.1 * raw.stallTas, atm.sigma),
    v2: toIas(1.2 * raw.stallTas, atm.sigma),
  });
}

export function landingPerformance(ac: AircraftType, massKg: number, c: Conditions, availableM: number) {
  const atm = atmosphere(c.elevationFt, c.qnhHpa, c.oatC);
  const raw = rawLandingRequired(ac, massKg, c);
  const required = raw.required * calibration(ac).landing;
  return result(required, availableM, atm, { vref: toIas(1.3 * raw.stallTas, atm.sigma) });
}

/**
 * Heaviest take-off mass (kg) whose required distance fits the runway,
 * capped at MTOW; null if even the empty aircraft doesn't fit.
 */
export function maxTakeoffMass(ac: AircraftType, c: Conditions, availableM: number): number | null {
  const fits = (m: number) => takeoffDistance(ac, m, c) <= availableM;
  if (fits(ac.mtow)) return ac.mtow;
  if (!fits(ac.oew)) return null;
  let lo = ac.oew;
  let hi = ac.mtow;
  while (hi - lo > 50) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return Math.floor(lo / 100) * 100;
}
