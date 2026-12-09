/**
 * Go-around detection from successive ADS-B snapshots.
 *
 * A go-around is an aircraft seen on a short final to a runway that then
 * climbs away without ever being on the ground. With 15-second polling the
 * exact moment is missed, so the rule looks at the track as a whole:
 *
 * 1. an "arrival" sample within GA_FINAL_NM of the threshold and below
 *    GA_FINAL_MAX_AGL_FT, then
 * 2. within GA_WINDOW_S, a later airborne sample climbing at least
 *    GA_MIN_CLIMB_FPM that is GA_MIN_GAIN_FT above the lowest point seen
 *    after step 1, and
 * 3. no on-ground sample in between (that would be a landing).
 */
import type { AircraftStatus } from "./traffic";

export const GA_FINAL_NM = 4;
export const GA_FINAL_MAX_AGL_FT = 1500;
export const GA_MIN_CLIMB_FPM = 500;
export const GA_MIN_GAIN_FT = 300;
export const GA_WINDOW_S = 6 * 60;

export interface TrackSample {
  /** Unix ms. */
  time: number;
  status: AircraftStatus;
  /** Height above the airport, ft (null when unknown). */
  aglFt: number | null;
  verticalRateFpm: number | null;
  onGround: boolean;
}

export interface GoAround {
  id: string;
  callsign: string;
  runwayEnd: string;
  /** When the climb was seen (unix ms). */
  time: number;
  /** Lowest height seen on the final, ft. */
  lowestAglFt: number;
}

/** First go-around in a track (samples oldest first), or null. */
export function detectGoAround(
  id: string,
  callsign: string,
  samples: readonly TrackSample[],
): GoAround | null {
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (
      s.status.kind !== "arrival" ||
      s.status.distanceNm > GA_FINAL_NM ||
      s.aglFt === null ||
      s.aglFt > GA_FINAL_MAX_AGL_FT
    ) {
      continue;
    }
    let lowest = s.aglFt;
    for (let j = i + 1; j < samples.length; j++) {
      const t = samples[j];
      if (t.time - s.time > GA_WINDOW_S * 1000) break;
      if (t.onGround) break; // landed
      if (t.aglFt === null) continue;
      lowest = Math.min(lowest, t.aglFt);
      if ((t.verticalRateFpm ?? 0) >= GA_MIN_CLIMB_FPM && t.aglFt - lowest >= GA_MIN_GAIN_FT) {
        return { id, callsign, runwayEnd: s.status.runwayEnd, time: t.time, lowestAglFt: Math.round(lowest) };
      }
    }
  }
  return null;
}
