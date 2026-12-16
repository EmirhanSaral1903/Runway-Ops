/**
 * Demo mode (`?demo=1`): a few recorded minutes of a busy airport, replayed
 * in a loop as if live, with the METAR and TAF from the same moment. Lets a
 * visitor see the traffic panels working at any hour.
 */
import type { Taf } from "./taf";
import type { Aircraft, TrafficSnapshot } from "./traffic";
import type { Metar } from "./types";

/** Airports with a recording in src/data/demo. */
export const DEMO_AIRPORTS = ["EGLL"] as const;

export const isDemoAirport = (icao: string) => (DEMO_AIRPORTS as readonly string[]).includes(icao.toUpperCase());

/** When each recording was made and how long it is, for the demo banner. */
export const DEMO_INFO: Record<string, { recordedAt: string; minutes: number }> = {
  EGLL: { recordedAt: "2026-12-15T19:08:23Z", minutes: 10 },
};

export interface DemoRecording {
  icao: string;
  /** ISO time the recording started. */
  recordedAt: string;
  /** Seconds between frames. */
  stepS: number;
  metar: Metar | null;
  taf: Taf | null;
  frames: { t: number; aircraft: Aircraft[] }[];
}

/**
 * The frame to show at `nowMs`. Frames advance every `stepS` seconds of wall
 * clock and loop; aircraft ids get the loop number, so an aircraft that jumps
 * back to the start of the recording counts as a new one (no false
 * go-arounds or doubled tracks).
 */
export function demoSnapshot(rec: DemoRecording, nowMs: number): TrafficSnapshot {
  const step = Math.floor(nowMs / (rec.stepS * 1000));
  const n = rec.frames.length;
  const frame = rec.frames[step % n];
  const loop = Math.floor(step / n);
  return {
    icao: rec.icao,
    source: "adsb.lol",
    fetchedAt: new Date(nowMs).toISOString(),
    aircraft: frame.aircraft.map((a) => ({ ...a, id: `${a.id}~${loop}` })),
  };
}

/** Whole hours between the recording and now, so forecast hours stay on the hour. */
export function demoOffsetS(rec: DemoRecording, nowMs: number): number {
  return Math.round((nowMs - Date.parse(rec.recordedAt)) / 3_600_000) * 3600;
}

const shiftIso = (iso: string, s: number) => new Date(Date.parse(iso) + s * 1000).toISOString();

/**
 * The recorded METAR as it was: only its time is shown, and it should match
 * the raw text and the date in the demo banner.
 */
export function demoMetar(rec: DemoRecording): Metar | null {
  return rec.metar;
}

/** The recorded TAF moved forward by the same whole hours. */
export function demoTaf(rec: DemoRecording, nowMs: number): Taf | null {
  if (!rec.taf) return null;
  const s = demoOffsetS(rec, nowMs);
  return {
    ...rec.taf,
    issuedAt: shiftIso(rec.taf.issuedAt, s),
    validFrom: rec.taf.validFrom + s,
    validTo: rec.taf.validTo + s,
    groups: rec.taf.groups.map((g) => ({
      ...g,
      from: g.from + s,
      to: g.to + s,
      becomingEnd: g.becomingEnd === null ? null : g.becomingEnd + s,
    })),
  };
}

/** Length of the recording, minutes. */
export const demoMinutes = (rec: DemoRecording) => Math.round((rec.frames.length * rec.stepS) / 60);
