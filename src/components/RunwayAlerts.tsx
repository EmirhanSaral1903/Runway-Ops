"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useI18n } from "@/i18n/I18nProvider";
import { ALERT_LEAD_MIN, alertKey, alertsEnabled, dueAlerts, setAlertsEnabled, subscribeAlerts } from "@/lib/alerts";
import type { RunwayChange } from "@/lib/taf";

interface Props {
  icao: string;
  /** Forecast runway changes (times in Unix seconds), or null before the TAF loads. */
  changes: readonly RunwayChange[] | null;
  /** Runway end in use now, from the latest METAR. */
  current: string | null;
}

const CHECK_MS = 60_000;
const SENT_KEY = "runway-alerts-sent";

const supported = () => typeof window !== "undefined" && "Notification" in window;

function loadSent(): Set<string> {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(SENT_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

function saveSent(sent: Set<string>) {
  try {
    sessionStorage.setItem(SENT_KEY, JSON.stringify([...sent].slice(-50)));
  } catch {
    // Without storage a reload may repeat an alert; harmless.
  }
}

function notify(title: string, body: string, tag: string) {
  try {
    new Notification(title, { body, tag, icon: "/favicon.ico" });
  } catch {
    // Some mobile browsers only allow notifications from a service worker.
  }
}

/**
 * A toggle that sends browser notifications, while the page is open, shortly
 * before a forecast runway change and whenever the wind changes the runway
 * in use. Everything happens in the browser; nothing is sent to a server.
 */
export function RunwayAlerts({ icao, changes, current }: Props) {
  const { t, format, locale } = useI18n();
  const a = t.forecast.alerts;
  const isSupported = useSyncExternalStore(subscribeAlerts, supported, () => false);
  const stored = useSyncExternalStore(subscribeAlerts, () => alertsEnabled(icao), () => false);
  const [denied, setDenied] = useState(false);
  const on = isSupported && stored && Notification.permission === "granted";

  // Forecast changes coming up.
  useEffect(() => {
    if (!on || !changes) return;
    const check = () => {
      const sent = loadSent();
      const now = Math.floor(Date.now() / 1000);
      for (const c of dueAlerts(icao, changes, now, sent)) {
        const key = alertKey(icao, c);
        const min = Math.max(0, Math.round((c.time - now) / 60));
        const time =
          new Date(c.time * 1000).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" }) + "Z";
        notify(
          format(a.soonTitle, { icao, min }),
          format(a.soonBody, { from: c.from ?? "–", to: c.to ?? t.forecast.noRunway, time }),
          key,
        );
        sent.add(key);
      }
      saveSent(sent);
    };
    check();
    const id = setInterval(check, CHECK_MS);
    return () => clearInterval(id);
  }, [on, changes, icao, locale, format, a, t.forecast.noRunway]);

  // The runway in use changing with the live wind.
  const previous = useRef<string | null>(null);
  useEffect(() => {
    const before = previous.current;
    previous.current = current;
    if (!on || !before || !current || before === current) return;
    notify(format(a.nowTitle, { icao }), format(a.nowBody, { from: before, to: current }), `${icao}|now|${current}`);
  }, [on, current, icao, format, a]);

  if (!isSupported) return null;

  const toggle = async () => {
    if (on) {
      setAlertsEnabled(icao, false);
      return;
    }
    const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (permission !== "granted") {
      setDenied(true);
      return;
    }
    setDenied(false);
    setAlertsEnabled(icao, true);
  };

  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="runway-alerts">
      <button
        type="button"
        onClick={toggle}
        aria-pressed={on}
        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
          on
            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
            : "border-slate-700 bg-slate-800/60 text-slate-200 hover:border-sky-500/50"
        }`}
      >
        <span aria-hidden>{on ? "🔔" : "🔕"}</span> {on ? a.on : a.off}
      </button>
      <span className="text-xs text-slate-400">{denied ? a.denied : format(a.hint, { lead: ALERT_LEAD_MIN })}</span>
    </div>
  );
}
