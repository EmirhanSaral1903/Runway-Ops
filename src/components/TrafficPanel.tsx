"use client";

import { useI18n } from "@/i18n/I18nProvider";
import type { Airport } from "@/lib/types";
import { distanceNm, type Aircraft, type AircraftStatus, type RunwayUseObservation, type TrafficSnapshot } from "@/lib/traffic";
import { STATUS_COLORS } from "@/lib/statusColors";
import { matchAircraftType } from "@/lib/aircraft";
import type { GoAround } from "@/lib/goaround";
import { DEMO_AIRPORTS } from "@/lib/demo";

interface Props {
  airport: Airport;
  snapshot: TrafficSnapshot | null;
  statuses: Record<string, AircraftStatus>;
  observation: RunwayUseObservation | null;
  state: "loading" | "ready" | "error";
  /** Open the performance calculator for an aircraft. */
  onSelect?: (id: string) => void;
  /** Go-arounds detected while the page has been open (last hour, newest first). */
  goArounds?: readonly GoAround[];
  /** When traffic polling started (ms), to say how long we have been watching. */
  since?: number | null;
  /** Offer the recorded demo when there is little traffic. */
  demoHint?: boolean;
}

const AGREEMENT_STYLES = {
  match: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  partial: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  mismatch: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  insufficient: "border-slate-700 bg-slate-800/40 text-slate-400",
} as const;

/** Fewer aircraft than this in range counts as a quiet moment. */
const QUIET_AIRCRAFT = 10;

const ORDER: Record<AircraftStatus["kind"], number> = { rolling: 0, arrival: 1, departure: 2, ground: 3, airborne: 4 };

export function TrafficPanel({ airport, snapshot, statuses, observation, state, onSelect, goArounds = [], since = null, demoHint = false }: Props) {
  const { t, format, locale, spd } = useI18n();

  const rows = (snapshot?.aircraft ?? [])
    .map((ac) => ({
      ac,
      status: statuses[ac.id] ?? ({ kind: "airborne" } as AircraftStatus),
      dist: distanceNm(airport.lat, airport.lon, ac.lat, ac.lon),
    }))
    .sort((a, b) => ORDER[a.status.kind] - ORDER[b.status.kind] || a.dist - b.dist);

  const statusText = (s: AircraftStatus) => {
    switch (s.kind) {
      case "arrival":
        return format(t.traffic.status.arrival, { rwy: s.runwayEnd, nm: s.distanceNm.toFixed(1) });
      case "departure":
        return format(t.traffic.status.departure, { rwy: s.runwayEnd });
      case "rolling":
        return format(t.traffic.status.rolling, { rwy: s.runwayEnd });
      default:
        return t.traffic.status[s.kind];
    }
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5" data-testid="traffic-panel">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2.5 w-2.5">
            {state === "ready" && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
            )}
            <span
              className={`relative inline-flex h-2.5 w-2.5 rounded-full ${state === "error" ? "bg-rose-500" : "bg-emerald-400"}`}
            />
          </span>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">{t.traffic.title}</h2>
          {snapshot && (
            <span className="text-xs text-slate-400">· {format(t.traffic.nearby, { n: snapshot.aircraft.length })}</span>
          )}
        </div>
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-400">
          {(Object.keys(t.traffic.legend) as AircraftStatus["kind"][]).map((k) => (
            <li key={k} className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLORS[k] }} />
              {t.traffic.legend[k]}
            </li>
          ))}
        </ul>
      </header>

      {state === "loading" && !snapshot && <p className="text-sm text-slate-400">{t.traffic.loading}</p>}
      {state === "error" && !snapshot && <p className="text-sm text-rose-400">{t.traffic.error}</p>}
      {demoHint && snapshot && snapshot.aircraft.length < QUIET_AIRCRAFT && (
        <p className="mb-4 rounded-lg border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-sm text-violet-100" data-testid="demo-hint">
          {t.demo.quiet}{" "}
          <a href={`/airport/${DEMO_AIRPORTS[0]}?demo=1`} className="font-medium text-violet-200 underline-offset-2 hover:underline">
            {t.demo.quietLink}
          </a>
        </p>
      )}

      {snapshot && observation && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div>
            <h3 className="mb-2 text-xs uppercase tracking-wider text-slate-400">{t.traffic.observed}</h3>
            {observation.observed.length > 0 && (
              <ul className="mb-3 flex flex-wrap gap-2">
                {observation.observed.map((o) => (
                  <li key={o.ident} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2">
                    <div className="font-mono text-xl font-black text-white">{o.ident}</div>
                    <div className="text-xs text-slate-400">
                      {[
                        o.arrivals ? format(t.traffic.arrivals, { n: o.arrivals }) : null,
                        o.departures ? format(t.traffic.departures, { n: o.departures }) : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "–"}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className={`rounded-lg border px-3 py-2 text-sm ${AGREEMENT_STYLES[observation.agreement]}`}>
              {t.traffic.agreement[observation.agreement]}
            </p>
            {(observation.agreement === "mismatch" || observation.agreement === "partial") && (
              <p className="mt-2 text-xs text-slate-400">{t.traffic.mismatchHint}</p>
            )}
            <p className="mt-3 text-xs text-slate-400">
              {format(t.traffic.source, {
                source: snapshot.source === "opensky" ? "OpenSky Network" : "adsb.lol",
                time:
                  new Date(snapshot.fetchedAt).toLocaleTimeString(locale, {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                    timeZone: "UTC",
                  }) + " UTC",
              })}
            </p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3" data-testid="go-arounds">
            <h3 className="mb-1 text-xs uppercase tracking-wider text-slate-400">{t.traffic.goAround.title}</h3>
            {goArounds.length === 0 ? (
              <p className="text-sm text-slate-400">
                {format(t.traffic.goAround.none, {
                  min: since ? Math.max(1, Math.round((Date.parse(snapshot.fetchedAt) - since) / 60000)) : 0,
                })}
              </p>
            ) : (
              <ul className="space-y-1 text-sm">
                {goArounds.map((g) => (
                  <li key={g.id + g.time} className="flex flex-wrap gap-x-2 text-amber-300">
                    <span className="font-mono font-semibold">{g.callsign}</span>
                    <span>
                      {format(t.traffic.goAround.entry, {
                        rwy: g.runwayEnd,
                        ft: Math.max(0, g.lowestAglFt).toLocaleString(locale),
                        time:
                          new Date(g.time).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + "Z",
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-1 text-xs text-slate-400">{t.traffic.goAround.note}</p>
          </div>

          <div className="-mx-5 max-h-80 overflow-auto px-5 lg:mx-0 lg:px-0">
            {rows.length === 0 ? (
              <p className="text-sm text-slate-400">{t.traffic.none}</p>
            ) : (
              <table className="w-full min-w-[480px] text-sm">
                <thead className="sticky top-0 bg-slate-900">
                  <tr className="border-b border-slate-800 text-left text-xs text-slate-400">
                    <th className="py-2 pr-3 font-medium">{t.traffic.columns.callsign}</th>
                    <th className="py-2 pr-3 font-medium">{t.traffic.columns.type}</th>
                    <th className="py-2 pr-3 font-medium">{t.traffic.columns.altitude}</th>
                    <th className="py-2 pr-3 font-medium">{t.traffic.columns.speed}</th>
                    <th className="py-2 pr-3 font-medium">{t.traffic.columns.status}</th>
                    <th className="py-2 font-medium">
                      <span className="sr-only">{t.performance.calculate}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ ac, status }) => (
                    <TrafficRow
                      key={ac.id}
                      ac={ac}
                      status={status}
                      label={statusText(status)}
                      locale={locale}
                      speed={spd}
                      action={onSelect && matchAircraftType(ac.type) ? { label: t.performance.calculate, run: () => onSelect(ac.id) } : null}
                    />
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function TrafficRow({
  ac,
  status,
  label,
  locale,
  speed,
  action,
}: {
  ac: Aircraft;
  status: AircraftStatus;
  label: string;
  locale: string;
  speed: (kt: number) => string;
  action: { label: string; run: () => void } | null;
}) {
  const color = STATUS_COLORS[status.kind];
  return (
    <tr className="border-b border-slate-800/60">
      <td className="py-2 pr-3 font-mono font-bold text-slate-100">{ac.callsign ?? ac.id.toUpperCase()}</td>
      <td className="py-2 pr-3 font-mono text-slate-400">{ac.type ?? "–"}</td>
      <td className="py-2 pr-3 text-slate-300">
        {ac.onGround ? "GND" : ac.altitudeFt !== null ? `${Math.round(ac.altitudeFt).toLocaleString(locale)} ft` : "–"}
      </td>
      <td className="py-2 pr-3 text-slate-300">
        {ac.groundSpeedKt !== null ? speed(ac.groundSpeedKt) : "–"}
      </td>
      <td className="py-2 pr-3">
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap" style={{ color }}>
          <span className="h-2 w-2 rounded-full" style={{ background: color }} />
          {label}
        </span>
      </td>
      <td className="py-2 text-right">
        {action && (
          <button
            type="button"
            onClick={action.run}
            className="whitespace-nowrap rounded-md border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-[11px] text-sky-300 transition hover:bg-sky-500/25"
          >
            {action.label} →
          </button>
        )}
      </td>
    </tr>
  );
}
