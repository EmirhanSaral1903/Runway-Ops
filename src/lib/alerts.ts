/**
 * Runway-change alerts: which forecast changes are due for a browser
 * notification, and the per-airport on/off preference kept in localStorage.
 */
import type { RunwayChange } from "./taf";

/** Notify this many minutes before a forecast runway change. */
export const ALERT_LEAD_MIN = 30;
/** A change that was missed (tab asleep) is still worth a notification for this long, s. */
const LATE_GRACE_S = 10 * 60;

export const alertKey = (icao: string, c: Pick<RunwayChange, "time" | "to">) => `${icao}|${c.time}|${c.to ?? "none"}`;

/**
 * Forecast changes that should be notified now: starting within the lead
 * time (or just past), and not notified before.
 */
export function dueAlerts(
  icao: string,
  changes: readonly RunwayChange[],
  nowSec: number,
  sent: ReadonlySet<string>,
  leadMin = ALERT_LEAD_MIN,
): RunwayChange[] {
  return changes.filter(
    (c) => c.time - leadMin * 60 <= nowSec && nowSec < c.time + LATE_GRACE_S && !sent.has(alertKey(icao, c)),
  );
}

const storageKey = (icao: string) => `runway-alerts:${icao}`;
const CHANGE_EVENT = "runway-alerts-change";

export function alertsEnabled(icao: string): boolean {
  try {
    return localStorage.getItem(storageKey(icao)) === "1";
  } catch {
    return false;
  }
}

export function setAlertsEnabled(icao: string, on: boolean) {
  try {
    if (on) localStorage.setItem(storageKey(icao), "1");
    else localStorage.removeItem(storageKey(icao));
  } catch {
    // Storage blocked: the toggle just won't stick.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** For useSyncExternalStore: other tabs (storage) and this one (custom event). */
export function subscribeAlerts(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}
