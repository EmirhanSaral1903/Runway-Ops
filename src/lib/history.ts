/**
 * Wind history from the last day of METARs: the runway direction each
 * observation implies (with the same tower-style hysteresis as the TAF
 * forecast), the runway changes, and a wind rose.
 */
import { chooseRunway, sameDirection, type RunwayChange, type Wind } from "./taf";
import type { Metar, Runway } from "./types";

export interface HistoryPoint {
  /** Observation time, unix seconds. */
  time: number;
  wind: Wind;
  best: string | null;
  active: string[];
  calm: boolean;
  headwindKt: number | null;
  crosswindKt: number | null;
}

/** A stretch of time with one runway direction. */
export interface HistorySegment {
  from: number;
  to: number;
  best: string | null;
  active: string[];
}

export interface RunwayHistory {
  points: HistoryPoint[];
  changes: RunwayChange[];
  segments: HistorySegment[];
}

/** Observations sorted oldest first, one per timestamp. */
export function sortObservations(metars: readonly Metar[]): { time: number; wind: Wind }[] {
  const byTime = new Map<number, Wind>();
  for (const m of metars) {
    const time = Math.floor(Date.parse(m.observedAt) / 1000);
    if (!Number.isFinite(time)) continue;
    byTime.set(time, { dir: m.windDir, speedKt: m.windSpeedKt, gustKt: m.windGustKt });
  }
  return [...byTime.entries()].sort((a, b) => a[0] - b[0]).map(([time, wind]) => ({ time, wind }));
}

/**
 * Runway direction implied by each observation. `now` (unix seconds) closes
 * the last segment.
 */
export function runwayHistory(metars: readonly Metar[], runways: Runway[], now: number): RunwayHistory {
  const points: HistoryPoint[] = [];
  const changes: RunwayChange[] = [];
  const segments: HistorySegment[] = [];
  let prevBest: string | null = null;
  let prevActive: string[] = [];

  for (const { time, wind } of sortObservations(metars)) {
    const { rec, chosen, active } = chooseRunway(runways, wind, prevBest);
    const best = chosen?.end.ident ?? null;
    const activeIds = active.map((a) => a.end.ident);

    if (points.length === 0 || !sameDirection(best, prevBest, prevActive)) {
      if (points.length > 0) changes.push({ time, from: prevBest, to: best });
      const last = segments[segments.length - 1];
      if (last) last.to = time;
      segments.push({ from: time, to: time, best, active: activeIds });
    }
    points.push({
      time,
      wind,
      best,
      active: activeIds,
      calm: rec.calm,
      headwindKt: chosen ? chosen.steady.headwind : null,
      crosswindKt: chosen ? chosen.steady.crosswind : null,
    });
    prevBest = best;
    prevActive = activeIds;
  }
  const last = segments[segments.length - 1];
  if (last) last.to = Math.max(now, last.from);
  return { points, changes, segments };
}

/** Upper bounds of the wind-rose speed bins, kt. */
export const ROSE_BINS = [10, 20, Infinity] as const;
/** Below this speed (or variable) an observation counts as calm. */
export const ROSE_CALM_KT = 3;

export interface WindRose {
  /** Sector centre directions, degrees. */
  directions: number[];
  /** Share of all observations per sector and speed bin (0–1). */
  shares: number[][];
  calm: number;
  total: number;
}

/** Wind rose with `sectors` direction sectors and the ROSE_BINS speed bins. */
export function windRose(winds: readonly Wind[], sectors = 16): WindRose {
  const width = 360 / sectors;
  const counts = Array.from({ length: sectors }, () => ROSE_BINS.map(() => 0));
  let calm = 0;
  for (const w of winds) {
    if (w.dir === null || w.speedKt < ROSE_CALM_KT) {
      calm++;
      continue;
    }
    const sector = Math.round((((w.dir % 360) + 360) % 360) / width) % sectors;
    const bin = ROSE_BINS.findIndex((max) => w.speedKt < max);
    counts[sector][bin]++;
  }
  const total = winds.length;
  return {
    directions: counts.map((_, i) => i * width),
    shares: counts.map((row) => row.map((c) => (total ? c / total : 0))),
    calm: total ? calm / total : 0,
    total,
  };
}
