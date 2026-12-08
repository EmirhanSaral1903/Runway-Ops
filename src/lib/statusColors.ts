import type { AircraftStatus } from "./traffic";

/** Aircraft status colours, shared by the map and the traffic panel legend. */
export const STATUS_COLORS: Record<AircraftStatus["kind"], string> = {
  arrival: "#38bdf8",
  departure: "#f59e0b",
  rolling: "#34d399",
  ground: "#64748b",
  airborne: "#cbd5e1",
};
