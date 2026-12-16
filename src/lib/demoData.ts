import "server-only";
import egll from "@/data/demo/EGLL.json";
import type { DemoRecording } from "./demo";

/** Recordings made with scripts/record-demo.mjs, by ICAO code. */
export const DEMO_RECORDINGS: Record<string, DemoRecording> = {
  EGLL: egll as unknown as DemoRecording,
};
