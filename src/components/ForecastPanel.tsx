"use client";

import { useEffect, useMemo, useState } from "react";
import { useI18n } from "@/i18n/I18nProvider";
import { runwayForecast, type HourForecast, type Taf, type Wind } from "@/lib/taf";
import type { Airport } from "@/lib/types";
import { capacityForecast, delayOutlook, RUNWAY_CHANGE_LOSS_MIN, type DelayLevel, type HourDelay } from "@/lib/capacityForecast";
import { LineChart } from "./LineChart";
import { RunwayAlerts } from "./RunwayAlerts";

interface Props {
  airport: Airport;
  /** Runway ends in use now (recommended end first). */
  activeIdents: readonly string[];
  /** Current demand estimated from live ADS-B traffic, for the delay outlook. */
  demand?: { arrivals: number; departures: number; observedMin: number } | null;
  /** Use the recorded TAF of the demo mode. */
  demo?: boolean;
}

/** Departures need a while of watching before their rate means anything. */
const MIN_DEPARTURE_WATCH_MIN = 10;

const DELAY_TONE: Record<DelayLevel | "none", string> = {
  low: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200",
  moderate: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  severe: "border-rose-500/40 bg-rose-500/15 text-rose-200",
  none: "border-slate-700 bg-slate-800/60 text-slate-400",
};

const REFRESH_MS = 30 * 60 * 1000;

type Tone = "same" | "change" | "none";
const TONE: Record<Tone, string> = {
  same: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  change: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  none: "border-rose-500/40 bg-rose-500/15 text-rose-300",
};

const hourUtc = (t: number) => `${String(new Date(t * 1000).getUTCHours()).padStart(2, "0")}Z`;

function windText(w: Wind | null, calm: string) {
  if (!w) return "–";
  if (w.speedKt < 1) return calm;
  const dir = w.dir === null ? "VRB" : String(w.dir).padStart(3, "0");
  return `${dir}/${w.speedKt}${w.gustKt ? `G${w.gustKt}` : ""}`;
}

export function ForecastPanel({ airport, activeIdents, demand = null, demo = false }: Props) {
  const { t, format, locale } = useI18n();
  const f = t.forecast;
  const [data, setData] = useState<{ taf: Taf | null; now: number } | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(demo ? `/api/demo/${airport.icao}/taf` : `/api/taf/${airport.icao}`);
        if (!res.ok) throw new Error(String(res.status));
        const json = (await res.json()) as { taf: Taf | null };
        if (cancelled) return;
        setData({ taf: json.taf, now: Math.floor(Date.now() / 1000) });
        setState("ready");
      } catch {
        if (!cancelled) setState("error");
      }
    };
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [airport.icao, demo]);

  const forecast = useMemo(
    () => (data?.taf ? runwayForecast(data.taf, airport.runways, activeIdents, data.now) : null),
    [data, airport.runways, activeIdents],
  );

  const capacity = useMemo(
    () => (forecast ? capacityForecast(forecast.hours, airport) : null),
    [forecast, airport],
  );
  // Until departures have been watched long enough, assume as many as arrivals.
  const demandArr = demand?.arrivals ?? null;
  const demandDep = demand ? (demand.observedMin >= MIN_DEPARTURE_WATCH_MIN ? demand.departures : demand.arrivals) : null;
  const delays = useMemo(
    () =>
      forecast && demandArr !== null && demandDep !== null
        ? delayOutlook(forecast.hours, airport, { arrivals: demandArr, departures: demandDep })
        : null,
    [forecast, airport, demandArr, demandDep],
  );
  const worst = delays?.reduce<HourDelay | null>((w, h) => {
    if (h.delayMin === null) return w;
    return !w || h.delayMin > (w.delayMin ?? 0) ? h : w;
  }, null);
  const noRunwayHour = delays?.find((h) => h.delayMin === null);

  const lowest = capacity?.reduce<(typeof capacity)[number] | null>(
    (low, h) => (!low || h.capacity < low.capacity ? h : low),
    null,
  );

  const dayTime = (sec: number) =>
    new Date(sec * 1000).toLocaleString(locale, {
      timeZone: "UTC",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
    }) + " UTC";

  const current = activeIdents.length ? activeIdents : (forecast?.hours[0]?.active ?? []);
  const toneOf = (h: HourForecast): Tone => (h.best === null ? "none" : current.includes(h.best) ? "same" : "change");
  const tempoHours = forecast?.hours.filter((h) => h.temporary?.differs) ?? [];

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5" data-testid="forecast-panel">
      <header className="mb-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">{f.title}</h2>
        <p className="mt-1 text-xs text-slate-400">{f.subtitle}</p>
        <RunwayAlerts icao={airport.icao} changes={forecast?.changes ?? null} current={activeIdents[0] ?? null} />
      </header>

      {state === "loading" && <p className="text-sm text-slate-400">{f.loading}</p>}
      {state === "error" && <p className="text-sm text-rose-300">{f.error}</p>}
      {state === "ready" && !data?.taf && <p className="text-sm text-slate-400">{f.unavailable}</p>}

      {forecast && data?.taf && (
        <>
          {/* Headline */}
          {forecast.changes.length > 0 ? (
            <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
              <div className="text-xs uppercase tracking-wider text-amber-300/80">{f.changeExpected}</div>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-mono text-3xl font-black text-amber-200">
                  {forecast.changes[0].from ?? "–"} → {forecast.changes[0].to ?? f.noRunway}
                </span>
                <span className="text-sm text-amber-100/80">{format(f.around, { time: dayTime(forecast.changes[0].time) })}</span>
              </div>
              {forecast.changes.length > 1 && (
                <ul className="mt-2 flex flex-wrap gap-2 text-xs text-amber-100/80">
                  {forecast.changes.slice(1).map((c) => (
                    <li key={c.time} className="rounded-md bg-amber-500/10 px-2 py-1">
                      <span className="font-mono font-bold">
                        {c.from ?? "–"} → {c.to ?? f.noRunway}
                      </span>{" "}
                      · {dayTime(c.time)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <div className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <div className="text-xs uppercase tracking-wider text-emerald-300/80">{f.noChange}</div>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-3">
                <span className="font-mono text-3xl font-black text-emerald-200">{current[0] ?? "–"}</span>
                <span className="text-sm text-emerald-100/80">{format(f.until, { time: dayTime(data.taf.validTo) })}</span>
              </div>
            </div>
          )}

          {tempoHours.length > 0 && (
            <p className="mb-4 rounded-lg border border-slate-700 bg-slate-950/60 px-3 py-2 text-xs text-slate-300">
              ⚠ {format(f.tempoWarning, { from: hourUtc(tempoHours[0].time), to: hourUtc(tempoHours[tempoHours.length - 1].time + 3600) })}
            </p>
          )}

          {/* Hourly strip */}
          <div className="-mx-5 overflow-x-auto px-5 pb-2">
            <ol className="flex min-w-max gap-1.5">
              {forecast.hours.map((h) => (
                <HourCell key={h.time} h={h} tone={toneOf(h)} calm={f.calm} labels={f} />
              ))}
            </ol>
          </div>

          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
            <Legend className={TONE.same} label={f.legend.same} />
            <Legend className={TONE.change} label={f.legend.change} />
            <Legend className={TONE.none} label={f.legend.none} />
            <li className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-sm border border-dashed border-slate-400" />
              {f.legend.transition}
            </li>
            <li className="flex items-center gap-1.5">
              <span className="text-amber-300">▲</span>
              {f.legend.tempo}
            </li>
          </ul>

          {capacity && capacity.length > 1 && lowest && (
            <figure className="mt-6" data-testid="capacity-forecast">
              <figcaption className="mb-1 text-sm font-medium text-slate-300">{f.capacity.title}</figcaption>
              <p className="mb-2 text-xs text-slate-400">
                {format(f.capacity.lowest, {
                  cap: `${lowest.capacity.toLocaleString(locale)}${t.capacity.perHour}`,
                  time: hourUtc(lowest.time),
                  runways: lowest.active.join(" / ") || f.noRunway,
                })}
                {lowest.change ? ` ${f.capacity.duringChange}` : ""}
                {lowest.capacity === 0 ? ` ${f.capacity.noneInLimits}` : ""}
              </p>
              <LineChart
                x={capacity.map((h) => h.time)}
                series={[{ name: f.capacity.series, color: "#0ea5e9", values: capacity.map((h) => h.capacity) }]}
                xFormat={hourUtc}
                yFormat={(v) => String(Math.round(v))}
                xLabel={f.capacity.time}
                yLabel={f.capacity.axis}
                marker={
                  forecast.changes[0]
                    ? { x: forecast.changes[0].time, label: `→ ${forecast.changes[0].to ?? f.noRunway}` }
                    : undefined
                }
                ariaLabel={f.capacity.title}
              />
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                {format(f.capacity.note, { loss: RUNWAY_CHANGE_LOSS_MIN })}
              </p>
            </figure>
          )}

          {delays && demandArr !== null && demandDep !== null && (
            <figure className="mt-6" data-testid="delay-outlook">
              <figcaption className="mb-1 text-sm font-medium text-slate-300">{f.delay.title}</figcaption>
              <p className="mb-2 text-xs text-slate-400">
                {format(f.delay.demand, { arr: demandArr, dep: demandDep })}
                {demand && demand.observedMin < MIN_DEPARTURE_WATCH_MIN ? ` ${f.delay.assumed}` : ""}
              </p>
              <p className="mb-2 text-sm text-slate-200">
                {worst && worst.level !== "low"
                  ? format(f.delay.worst, {
                      min: Math.round(worst.delayMin ?? 0),
                      time: hourUtc(worst.time),
                      runways: worst.active.join(" / "),
                    }) + (worst.change ? ` ${f.capacity.duringChange}` : "")
                  : f.delay.allLow}
                {noRunwayHour ? ` ${format(f.delay.noRunway, { time: hourUtc(noRunwayHour.time) })}` : ""}
              </p>
              <div className="-mx-5 overflow-x-auto px-5 pb-2">
                <ol className="flex min-w-max gap-1.5">
                  {delays.map((h) => (
                    <li
                      key={h.time}
                      title={h.active.join(" / ") || f.noRunway}
                      className={`flex w-16 flex-col items-center gap-0.5 rounded-lg border px-1 py-1.5 ${DELAY_TONE[h.level ?? "none"]}`}
                    >
                      <span className="font-mono text-[11px] opacity-80">{hourUtc(h.time)}</span>
                      <span className="font-mono text-sm font-bold">{h.delayMin === null ? "—" : h.delayMin < 1 ? "<1" : `${Math.round(h.delayMin)}`}</span>
                      <span className="text-[10px] opacity-80">{h.delayMin === null ? f.noRunway : f.delay.unit}</span>
                    </li>
                  ))}
                </ol>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{format(f.delay.note, { loss: RUNWAY_CHANGE_LOSS_MIN })}</p>
            </figure>
          )}

          <details className="mt-4 text-xs text-slate-400">
            <summary className="cursor-pointer text-slate-400 hover:text-slate-200">
              {f.raw} · {format(f.issued, { time: dayTime(Date.parse(data.taf.issuedAt) / 1000) })}
            </summary>
            <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-950/80 p-3 font-mono text-slate-300">{data.taf.raw}</pre>
          </details>
          <p className="mt-3 text-xs leading-relaxed text-slate-400">{f.method}</p>
        </>
      )}
    </section>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <li className="flex items-center gap-1.5">
      <span className={`inline-block h-3 w-3 rounded-sm border ${className}`} />
      {label}
    </li>
  );
}

function HourCell({
  h,
  tone,
  calm,
  labels,
}: {
  h: HourForecast;
  tone: Tone;
  calm: string;
  labels: { becoming: string; kept: string; tempoTitle: string };
}) {
  const isMidnight = new Date(h.time * 1000).getUTCHours() === 0;
  const tempo = h.temporary;
  const title = [
    `${hourUtc(h.time)} · ${windText(h.wind, calm)}`,
    h.transition ? labels.becoming : null,
    h.kept ? labels.kept : null,
    tempo ? `${labels.tempoTitle}: ${windText(tempo.wind, calm)}${tempo.probability ? ` (PROB${tempo.probability})` : ""}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <li
      title={title}
      className={`relative flex w-16 flex-col items-center gap-1 rounded-lg border px-1 py-2 ${
        h.transition ? "border-dashed border-slate-500" : "border-slate-800"
      } ${isMidnight ? "ml-2" : ""} bg-slate-950/50`}
    >
      {tempo?.differs && <span className="absolute -top-1.5 right-1 text-[10px] text-amber-300">▲</span>}
      <span className="font-mono text-[11px] text-slate-400">{hourUtc(h.time)}</span>
      <WindArrow wind={h.wind} />
      <span className="font-mono text-[10px] text-slate-300">{windText(h.wind, calm)}</span>
      <span className={`mt-0.5 w-full rounded border text-center font-mono text-xs font-bold ${TONE[tone]}`}>{h.best ?? "—"}</span>
    </li>
  );
}

/** Arrow pointing where the wind blows to (meteorological direction + 180°). */
function WindArrow({ wind }: { wind: Wind | null }) {
  if (!wind || wind.dir === null || wind.speedKt < 1) {
    return <span className="flex h-5 items-center text-xs text-slate-400">{wind && wind.dir === null && wind.speedKt >= 1 ? "↻" : "·"}</span>;
  }
  return (
    <svg viewBox="0 0 20 20" className="h-5 w-5" aria-hidden>
      <g transform={`rotate(${(wind.dir + 180) % 360} 10 10)`}>
        <line x1="10" y1="16" x2="10" y2="4" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
        <path d="M6 8 L10 3 L14 8" fill="none" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}
