import type { Runway, RunwayEnd } from "./types";

export interface WindComponents {
  /** Positive = headwind, negative = tailwind (kt). */
  headwind: number;
  /** Positive = from the right, negative = from the left (kt). */
  crosswind: number;
}

export interface RunwayEndAnalysis {
  runwayId: string;
  end: RunwayEnd;
  lengthFt: number;
  surface: string;
  steady: WindComponents;
  /** Components using the gust value when present. */
  gust: WindComponents | null;
  /** Worst-case crosswind magnitude (steady or gust). */
  maxCrosswind: number;
  /** Worst-case tailwind magnitude (0 when there is a headwind). */
  maxTailwind: number;
  withinLimits: boolean;
}

export interface WindLimits {
  maxCrosswindKt: number;
  maxTailwindKt: number;
}

export const DEFAULT_LIMITS: WindLimits = { maxCrosswindKt: 25, maxTailwindKt: 10 };

/** Wind below this speed is treated as calm. */
export const CALM_THRESHOLD_KT = 3;

/** Smallest signed angle a − b, in (−180, 180]. */
export function angleDiff(a: number, b: number): number {
  let d = (((a - b) % 360) + 360) % 360;
  if (d > 180) d -= 360;
  return d;
}

/**
 * Decompose a wind (direction it blows FROM, degrees true) relative to a
 * runway heading (degrees true).
 */
export function windComponents(windDir: number, windSpeed: number, runwayHeading: number): WindComponents {
  const rad = (angleDiff(windDir, runwayHeading) * Math.PI) / 180;
  const clean = (n: number) => (Math.abs(n) < 1e-9 ? 0 : n);
  return {
    headwind: clean(windSpeed * Math.cos(rad)),
    crosswind: clean(windSpeed * Math.sin(rad)),
  };
}

/**
 * Analyse every runway end against the wind and return them sorted from most
 * to least suitable. Ranking: ends within limits first, then strongest
 * headwind, then longest runway.
 */
export function analyseRunways(
  runways: Runway[],
  windDir: number | null,
  windSpeed: number,
  gust: number | null = null,
  limits: WindLimits = DEFAULT_LIMITS,
): RunwayEndAnalysis[] {
  const variable = windDir === null;
  const results: RunwayEndAnalysis[] = runways.flatMap((rw) =>
    rw.ends.map((end) => {
      // Variable wind: assume the worst case — full speed as both crosswind and tailwind.
      const steady = variable
        ? { headwind: 0, crosswind: windSpeed }
        : windComponents(windDir, windSpeed, end.headingTrue);
      const gustC =
        gust !== null
          ? variable
            ? { headwind: 0, crosswind: gust }
            : windComponents(windDir, gust, end.headingTrue)
          : null;

      const maxCrosswind = Math.max(Math.abs(steady.crosswind), Math.abs(gustC?.crosswind ?? 0));
      const tail = (c: WindComponents) => Math.max(0, -c.headwind);
      const maxTailwind = variable
        ? Math.max(windSpeed, gust ?? 0)
        : Math.max(tail(steady), gustC ? tail(gustC) : 0);

      return {
        runwayId: rw.id,
        end,
        lengthFt: rw.lengthFt,
        surface: rw.surface,
        steady,
        gust: gustC,
        maxCrosswind,
        maxTailwind,
        withinLimits: maxCrosswind <= limits.maxCrosswindKt && maxTailwind <= limits.maxTailwindKt,
      };
    }),
  );

  return results.sort((a, b) => {
    if (a.withinLimits !== b.withinLimits) return a.withinLimits ? -1 : 1;
    const hw = b.steady.headwind - a.steady.headwind;
    if (Math.abs(hw) > 0.5) return hw;
    return b.lengthFt - a.lengthFt;
  });
}

/**
 * Pick the recommended runway end. In calm conditions all ends are equal
 * wind-wise, so the longest runway wins.
 */
export function recommendRunway(
  runways: Runway[],
  windDir: number | null,
  windSpeed: number,
  gust: number | null = null,
  limits: WindLimits = DEFAULT_LIMITS,
): {
  best: RunwayEndAnalysis | null;
  calm: boolean;
  ranked: RunwayEndAnalysis[];
  active: RunwayEndAnalysis[];
} {
  const calm = windSpeed < CALM_THRESHOLD_KT && (gust ?? 0) < CALM_THRESHOLD_KT;
  const ranked = calm
    ? analyseRunways(runways, windDir ?? 0, 0, null, limits).sort((a, b) => b.lengthFt - a.lengthFt)
    : analyseRunways(runways, windDir, windSpeed, gust, limits);
  const best = ranked.find((r) => r.withinLimits) ?? null;
  return { best, calm, ranked, active: activeEnds(ranked, best) };
}

/** Runway ends this close in heading to the best one are treated as parallel. */
export const PARALLEL_TOLERANCE_DEG = 10;

/**
 * Airports with parallel runways use them together in the same direction
 * (e.g. LTFM 16L/16R/17L/17R/18). Return every usable end aligned with the
 * recommended one.
 */
export function activeEnds(ranked: RunwayEndAnalysis[], best: RunwayEndAnalysis | null): RunwayEndAnalysis[] {
  if (!best) return [];
  return ranked.filter(
    (r) =>
      r.withinLimits &&
      Math.abs(angleDiff(r.end.headingTrue, best.end.headingTrue)) <= PARALLEL_TOLERANCE_DEG,
  );
}
