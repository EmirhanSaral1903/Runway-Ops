/**
 * Display units. Calculations stay in aviation units (feet, knots); only what
 * is shown changes. Altitudes and cloud bases stay in feet, as in aviation
 * everywhere, and the calculator inputs stay in knots.
 */
import { ftToM } from "./geo";

export type LengthUnit = "m" | "ft";
export type SpeedUnit = "kt" | "kmh";

export interface Units {
  length: LengthUnit;
  speed: SpeedUnit;
}

export const DEFAULT_UNITS: Units = { length: "m", speed: "kt" };
export const UNITS_COOKIE = "units";

export const KT_TO_KMH = 1.852;

/** Cookie value such as "m-kt" → units; anything unexpected falls back to the default. */
export function parseUnits(value: string | undefined | null): Units {
  const [length, speed] = (value ?? "").split("-");
  return {
    length: length === "m" || length === "ft" ? length : DEFAULT_UNITS.length,
    speed: speed === "kt" || speed === "kmh" ? speed : DEFAULT_UNITS.speed,
  };
}

export function serializeUnits(u: Units): string {
  return `${u.length}-${u.speed}`;
}

export function speedLabel(unit: SpeedUnit): string {
  return unit === "kt" ? "kt" : "km/h";
}

/** Knots in the chosen unit, rounded to a whole number. */
export function convertSpeed(kt: number, unit: SpeedUnit): number {
  return Math.round(unit === "kt" ? kt : kt * KT_TO_KMH);
}

/** "12 kt" / "22 km/h". */
export function formatSpeed(kt: number, unit: SpeedUnit): string {
  return `${convertSpeed(kt, unit)} ${speedLabel(unit)}`;
}

/** Feet in the chosen unit, rounded to a whole number. */
export function convertLength(ft: number, unit: LengthUnit): number {
  return Math.round(unit === "ft" ? ft : ftToM(ft));
}

/**
 * "3,540 m" / "11,614 ft"; with `both`, the other unit follows in brackets:
 * "3,540 m (11,614 ft)".
 */
export function formatLength(ft: number, unit: LengthUnit, locale: string, both = false): string {
  const main = `${convertLength(ft, unit).toLocaleString(locale)} ${unit}`;
  if (!both) return main;
  const other: LengthUnit = unit === "m" ? "ft" : "m";
  return `${main} (${convertLength(ft, other).toLocaleString(locale)} ${other})`;
}
