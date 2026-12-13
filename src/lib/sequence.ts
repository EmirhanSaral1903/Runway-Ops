import type { Airport } from "./types";
import { arrivalWakeNm, type WakeCat } from "./capacity";
import { inboundEtaMin, type Aircraft, type AircraftStatus } from "./traffic";

/**
 * ICAO wake-turbulence category for a type designator. A short list of the
 * heavy and super types, plus light aircraft by common prefix; everything
 * else (the airliner majority) is Medium.
 */
export function wakeCategory(type: string | null): WakeCat {
  if (!type) return "M";
  const t = type.toUpperCase();
  if (t === "A388" || t === "A225") return "J";
  if (/^(B74|B76|B77|B78|A30|A310|A33|A34|A35|MD11|IL96|IL76|A124|C17$|C5M|A400|KC10|DC10)/.test(t)) return "H";
  if (/^(C1[0-9]{2}|C2[0-9]{2}|P28|PA[0-9]|SR2|DA[24]|BE[0-9]{2}|TBM|PC12|C25|E50|E55)/.test(t)) return "L";
  return "M";
}

/** Radar separation assumed on final when no wake minimum applies, NM. */
export const MIN_RADAR_NM = 3;

export interface SequencedArrival {
  id: string;
  callsign: string;
  type: string | null;
  wake: WakeCat;
  /** Estimated minutes to touchdown. */
  etaMin: number;
  /** Runway end when the aircraft is already established on final. */
  runwayEnd: string | null;
  /** Minutes behind the aircraft ahead; null for the first. */
  gapMin: number | null;
  /** Minimum spacing behind the aircraft ahead (wake or radar), minutes. */
  requiredMin: number | null;
  /** Gap is shorter than the required spacing: controllers must slow or extend it. */
  tight: boolean;
}

/**
 * Inbound aircraft in estimated landing order, with the time gap to the
 * aircraft ahead compared with the wake-turbulence spacing the follower
 * needs. ETAs are straight-line estimates, so this is a guide to how the
 * queue is building, not an actual arrival manager.
 */
export function arrivalSequence(
  aircraft: readonly Aircraft[],
  statuses: Readonly<Record<string, AircraftStatus>>,
  airport: Airport,
  windowMin = 30,
): SequencedArrival[] {
  const inbound = aircraft
    .map((ac) => {
      const status = statuses[ac.id] ?? ({ kind: "airborne" } as AircraftStatus);
      const eta = inboundEtaMin(ac, status, airport);
      return { ac, status, eta };
    })
    .filter((x): x is { ac: Aircraft; status: AircraftStatus; eta: number } => x.eta !== null && x.eta <= windowMin)
    .sort((a, b) => a.eta - b.eta);

  const out: SequencedArrival[] = [];
  for (const { ac, status, eta } of inbound) {
    const wake = wakeCategory(ac.type);
    const prev = out[out.length - 1];
    let gapMin: number | null = null;
    let requiredMin: number | null = null;
    if (prev) {
      gapMin = eta - prev.etaMin;
      const sepNm = Math.max(MIN_RADAR_NM, arrivalWakeNm(prev.wake, wake));
      // Spacing is flown at approach speed on final, not cruise ground speed.
      const speed = Math.min(ac.groundSpeedKt ?? 140, 160);
      requiredMin = (sepNm / speed) * 60;
    }
    out.push({
      id: ac.id,
      callsign: ac.callsign ?? ac.id.toUpperCase(),
      type: ac.type,
      wake,
      etaMin: eta,
      runwayEnd: status.kind === "arrival" ? status.runwayEnd : null,
      gapMin,
      requiredMin,
      tight: gapMin !== null && requiredMin !== null && gapMin < requiredMin,
    });
  }
  return out;
}

/** Landings per hour implied by the sequence, or null with fewer than two arrivals. */
export function sequenceRate(seq: readonly SequencedArrival[]): number | null {
  if (seq.length < 2) return null;
  const span = seq[seq.length - 1].etaMin - seq[0].etaMin;
  if (span <= 0) return null;
  return ((seq.length - 1) / span) * 60;
}
