/**
 * TAF (Terminal Aerodrome Forecast) normalisation and an hour-by-hour
 * runway-direction forecast built on the same wind analysis as the METAR.
 */
import type { Runway } from "./types";
import { activeEnds, recommendRunway, type RunwayEndAnalysis } from "./wind";

export type TafChange = "BASE" | "FM" | "BECMG" | "TEMPO" | "PROB";

export interface TafGroup {
  change: TafChange;
  /** Unix seconds. */
  from: number;
  to: number;
  /** BECMG: time by which the change is complete. */
  becomingEnd: number | null;
  probability: number | null;
  /** Degrees true; null when variable (VRB) or not forecast. */
  windDir: number | null;
  /** Null when the group doesn't forecast wind. */
  windSpeedKt: number | null;
  windGustKt: number | null;
}

export interface Taf {
  icao: string;
  raw: string;
  issuedAt: string;
  validFrom: number;
  validTo: number;
  groups: TafGroup[];
}

/** Shape of a TAF in the aviationweather.gov JSON API (fields we use). */
export interface AwcTaf {
  icaoId: string;
  rawTAF: string;
  issueTime: string;
  validTimeFrom: number;
  validTimeTo: number;
  fcsts: {
    timeFrom: number;
    timeTo: number;
    timeBec: number | null;
    fcstChange: string | null;
    probability: number | null;
    wdir: number | string | null;
    wspd: number | null;
    wgst: number | null;
  }[];
}

const CHANGES = new Set<TafChange>(["FM", "BECMG", "TEMPO", "PROB"]);

export function normalizeTaf(t: AwcTaf): Taf {
  return {
    icao: t.icaoId,
    raw: t.rawTAF,
    issuedAt: t.issueTime,
    validFrom: t.validTimeFrom,
    validTo: t.validTimeTo,
    groups: t.fcsts.map((f) => {
      const change = f.fcstChange && CHANGES.has(f.fcstChange as TafChange) ? (f.fcstChange as TafChange) : "BASE";
      return {
        change,
        from: f.timeFrom,
        to: f.timeTo,
        becomingEnd: f.timeBec,
        probability: f.probability,
        windDir: typeof f.wdir === "number" ? f.wdir : null,
        windSpeedKt: f.wspd,
        windGustKt: f.wgst,
      };
    }),
  };
}

export interface Wind {
  dir: number | null;
  speedKt: number;
  gustKt: number | null;
}

export interface HourForecast {
  /** Start of the hour, unix seconds. */
  time: number;
  wind: Wind | null;
  /** A BECMG change is in progress during this hour. */
  transition: boolean;
  /** Recommended runway end (null when none is within limits). */
  best: string | null;
  /** All ends in use, including parallels. */
  active: string[];
  calm: boolean;
  /** Kept the previous runway although another one has slightly more headwind. */
  kept: boolean;
  headwindKt: number | null;
  crosswindKt: number | null;
  /** Strongest temporary (TEMPO / PROB) wind forecast for this hour, if any. */
  temporary: {
    wind: Wind;
    probability: number | null;
    /** Runway end that wind would favour. */
    best: string | null;
    /** That wind would need a different runway direction (or none fits). */
    differs: boolean;
  } | null;
}

export interface RunwayChange {
  time: number;
  from: string | null;
  to: string | null;
}

/**
 * Tower practice: the runway in use is kept while it stays within limits
 * and its tailwind and crosswind stay moderate, unless another direction
 * offers clearly more headwind.
 */
export const KEEP_TAILWIND_KT = 5;
export const KEEP_CROSSWIND_KT = 20;
export const KEEP_HEADWIND_MARGIN_KT = 8;

function windOf(g: TafGroup): Wind | null {
  if (g.windSpeedKt === null) return null;
  return { dir: g.windDir, speedKt: g.windSpeedKt, gustKt: g.windGustKt };
}

/** Prevailing (non-temporary) wind at time `t`, and whether a BECMG change is under way. */
export function prevailingWind(groups: TafGroup[], t: number): { wind: Wind | null; transition: boolean } {
  let wind: Wind | null = null;
  let transition = false;
  for (const g of groups) {
    const w = windOf(g);
    if (g.change === "BASE" && w) wind = w;
    else if (g.change === "FM" && t >= g.from && w) wind = w;
    else if (g.change === "BECMG") {
      const done = g.becomingEnd ?? g.from;
      if (t >= done) {
        if (w) wind = w;
      } else if (t >= g.from && w) transition = true;
    }
  }
  return { wind, transition };
}

/** Strongest TEMPO / PROB wind valid at time `t`. */
function temporaryWind(groups: TafGroup[], t: number) {
  let best: { wind: Wind; probability: number | null } | null = null;
  for (const g of groups) {
    if ((g.change !== "TEMPO" && g.change !== "PROB") || t < g.from || t >= g.to) continue;
    const w = windOf(g);
    if (!w) continue;
    const strength = Math.max(w.speedKt, w.gustKt ?? 0);
    if (!best || strength > Math.max(best.wind.speedKt, best.wind.gustKt ?? 0)) best = { wind: w, probability: g.probability };
  }
  return best;
}

const idents = (list: RunwayEndAnalysis[]) => list.map((a) => a.end.ident);

/**
 * Hour-by-hour runway forecast from a TAF, starting from the runway ends in
 * use now (recommended end first). Calm or variable wind and moderate
 * tail/crosswinds keep the current runway, as towers do.
 */
/**
 * Runway choice for a wind, given the runway in use before it. Like a tower,
 * the current runway is kept in calm or variable wind, or while it stays
 * comfortably usable and the alternative isn't clearly better.
 */
export function chooseRunway(runways: Runway[], wind: Wind, prevBest: string | null) {
  const rec = recommendRunway(runways, wind.dir, wind.speedKt, wind.gustKt);
  let chosen = rec.best;
  let active = rec.active;
  let kept = false;
  const previous: RunwayEndAnalysis | undefined = prevBest ? rec.ranked.find((r) => r.end.ident === prevBest) : undefined;
  const comfortable =
    previous !== undefined &&
    previous.maxTailwind <= KEEP_TAILWIND_KT &&
    previous.maxCrosswind <= KEEP_CROSSWIND_KT &&
    (rec.best?.steady.headwind ?? 0) - previous.steady.headwind <= KEEP_HEADWIND_MARGIN_KT;
  if (previous && previous.withinLimits && (rec.calm || wind.dir === null || comfortable)) {
    kept = !rec.calm && wind.dir !== null && !rec.active.includes(previous);
    chosen = previous;
    active = activeEnds(rec.ranked, previous);
  }
  return { rec, chosen, active, kept };
}

/** A new direction: the new runway isn't one of the ends already in use. */
export function sameDirection(best: string | null, prevBest: string | null, prevActive: readonly string[]) {
  return best === prevBest || (best !== null && prevActive.includes(best));
}

export function runwayForecast(
  taf: Taf,
  runways: Runway[],
  current: readonly string[],
  from = taf.validFrom,
): { hours: HourForecast[]; changes: RunwayChange[] } {
  const hours: HourForecast[] = [];
  const changes: RunwayChange[] = [];
  let prevBest: string | null = current[0] ?? null;
  let prevActive: string[] = [...current];
  const start = Math.max(taf.validFrom, Math.floor(from / 3600) * 3600);

  for (let t = start; t < taf.validTo; t += 3600) {
    const { wind, transition } = prevailingWind(taf.groups, t);
    if (!wind) {
      hours.push({ time: t, wind: null, transition, best: prevBest, active: prevActive, calm: false, kept: false, headwindKt: null, crosswindKt: null, temporary: null });
      continue;
    }
    const { rec, chosen, active, kept } = chooseRunway(runways, wind, prevBest);

    const best: string | null = chosen?.end.ident ?? null;
    const activeIds = idents(active);
    if (!sameDirection(best, prevBest, prevActive) && (prevBest !== null || hours.length > 0)) changes.push({ time: t, from: prevBest, to: best });

    const temp = temporaryWind(taf.groups, t);
    let temporary: HourForecast["temporary"] = null;
    if (temp) {
      const tr = recommendRunway(runways, temp.wind.dir, temp.wind.speedKt, temp.wind.gustKt);
      const stillOk = chosen ? tr.ranked.find((r) => r.end.ident === chosen.end.ident)?.withinLimits ?? false : false;
      temporary = {
        wind: temp.wind,
        probability: temp.probability,
        best: tr.best?.end.ident ?? null,
        differs: !stillOk,
      };
    }

    hours.push({
      time: t,
      wind,
      transition,
      best,
      active: activeIds,
      calm: rec.calm,
      kept,
      headwindKt: chosen ? chosen.steady.headwind : null,
      crosswindKt: chosen ? chosen.steady.crosswind : null,
      temporary,
    });
    prevBest = best;
    prevActive = activeIds;
  }
  return { hours, changes };
}

