"use client";

import { useEffect, useMemo, useState } from "react";
import { useI18n } from "@/i18n/I18nProvider";
import { ROSE_BINS, runwayHistory, windRose, type HistorySegment, type WindRose } from "@/lib/history";
import { convertSpeed } from "@/lib/units";
import type { Airport, Metar } from "@/lib/types";
import { LineChart } from "./LineChart";

interface Props {
  airport: Airport;
  /** Runway ends in use now (recommended end first). */
  activeIdents: readonly string[];
}

const REFRESH_MS = 10 * 60 * 1000;
const SPEED_COLOR = "#0ea5e9";
const GUST_COLOR = "#d97706";
/** Wind-rose speed bins, dim → bright as the wind gets stronger. */
const ROSE_COLORS = ["#075985", "#0ea5e9", "#7dd3fc"];

const r2 = (n: number) => Math.round(n * 100) / 100;
const hhmm = (sec: number) => {
  const d = new Date(sec * 1000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}Z`;
};
const hourZ = (sec: number) => `${String(new Date(sec * 1000).getUTCHours()).padStart(2, "0")}Z`;

export function HistoryPanel({ airport, activeIdents }: Props) {
  const { t, format, locale, spd, spdUnit, units } = useI18n();
  const h = t.history;
  const [data, setData] = useState<{ metars: Metar[]; now: number } | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`/api/metar/${airport.icao}/history`);
        if (!res.ok) throw new Error(String(res.status));
        const json = (await res.json()) as { metars: Metar[] };
        if (cancelled) return;
        setData({ metars: json.metars, now: Math.floor(Date.now() / 1000) });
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
  }, [airport.icao]);

  const history = useMemo(
    () => (data ? runwayHistory(data.metars, airport.runways, data.now) : null),
    [data, airport.runways],
  );
  const rose = useMemo(() => (history ? windRose(history.points.map((p) => p.wind)) : null), [history]);

  const points = history?.points ?? [];
  const current = activeIdents.length ? activeIdents : (history?.segments.at(-1)?.active ?? []);
  const lastSegment = history?.segments.at(-1);
  const strongest = points.reduce<{ kt: number; time: number } | null>((best, p) => {
    const kt = p.wind.gustKt ?? p.wind.speedKt;
    return !best || kt > best.kt ? { kt, time: p.time } : best;
  }, null);
  const prevailing = rose ? prevailingSector(rose) : null;
  const compass = [h.compass.n, h.compass.ne, h.compass.e, h.compass.se, h.compass.s, h.compass.sw, h.compass.w, h.compass.nw];

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5" data-testid="history-panel">
      <header className="mb-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">{h.title}</h2>
        <p className="mt-1 text-xs text-slate-400">{h.subtitle}</p>
      </header>

      {state === "loading" && <p className="text-sm text-slate-400">{h.loading}</p>}
      {state === "error" && <p className="text-sm text-rose-300">{h.error}</p>}
      {state === "ready" && points.length === 0 && <p className="text-sm text-slate-400">{h.unavailable}</p>}

      {history && rose && points.length > 0 && (
        <>
          {/* Summary */}
          <dl className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label={h.changes} value={String(history.changes.length)} />
            <Stat label={h.since} value={
                lastSegment
                  ? `${lastSegment.best ?? h.noRunway} · ${history.changes.length ? hhmm(lastSegment.from) : h.allDay}`
                  : "–"
              } />
            <Stat
              label={h.strongest}
              value={strongest ? `${spd(strongest.kt)} · ${hhmm(strongest.time)}` : "–"}
            />
            <Stat
              label={h.prevailing}
              value={
                prevailing
                  ? `${compass[Math.round(prevailing.dir / 45) % 8]} (${String(Math.round(prevailing.dir) % 360).padStart(3, "0")}°) · ${Math.round(prevailing.share * 100)}%`
                  : h.calmOnly
              }
            />
          </dl>

          {/* Runway direction timeline */}
          <div className="mb-1 text-xs text-slate-400">{h.timeline}</div>
          <Timeline segments={history.segments} current={current} start={points[0].time} end={data!.now} noRunway={h.noRunway} />
          {history.changes.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-2 text-xs text-slate-300">
              {history.changes.map((c) => (
                <li key={c.time} className="rounded-md bg-slate-950/60 px-2 py-1">
                  {hhmm(c.time)} ·{" "}
                  <span className="font-mono font-bold">
                    {c.from ?? h.noRunway} → {c.to ?? h.noRunway}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
            <Legend className="bg-emerald-500/60" label={h.legend.current} />
            <Legend className="bg-amber-500/60" label={h.legend.other} />
            <Legend className="bg-rose-500/60" label={h.legend.none} />
          </ul>

          <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
            <figure>
              <figcaption className="mb-2 text-sm font-medium text-slate-300">{h.windChart}</figcaption>
              <LineChart
                x={points.map((p) => p.time)}
                // Gusts first, so the wind line is drawn on top and the gust
                // line only shows where it rises above it.
                series={[
                  { name: h.gust, color: GUST_COLOR, values: points.map((p) => convertSpeed(p.wind.gustKt ?? p.wind.speedKt, units.speed)) },
                  { name: h.speed, color: SPEED_COLOR, values: points.map((p) => convertSpeed(p.wind.speedKt, units.speed)) },
                ]}
                xFormat={hourZ}
                yFormat={(v) => `${Math.round(v)} ${spdUnit}`}
                xLabel={h.time}
                yLabel={spdUnit}
                ariaLabel={h.windChart}
              />
            </figure>
            <figure>
              <figcaption className="mb-2 text-sm font-medium text-slate-300">{h.rose}</figcaption>
              <Rose rose={rose} compass={[h.compass.n, h.compass.e, h.compass.s, h.compass.w]} label={h.rose} />
              <ul className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-slate-400">
                {h.roseBins.map((template, i) => {
                  const label = format(template, {
                    a: convertSpeed(ROSE_BINS[0], units.speed),
                    b: convertSpeed(ROSE_BINS[1], units.speed),
                    u: spdUnit,
                  });
                  return (
                    <li key={template} className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: ROSE_COLORS[i] }} />
                      {label}
                    </li>
                  );
                })}
                <li>{format(h.calm, { pct: `${Math.round(rose.calm * 100).toLocaleString(locale)}%` })}</li>
              </ul>
            </figure>
          </div>

          <p className="mt-4 text-[11px] leading-relaxed text-slate-400">
            {format(h.method, { count: points.length })}
          </p>
        </>
      )}
    </section>
  );
}

/** Sector with the largest share of non-calm winds. */
function prevailingSector(rose: WindRose) {
  let best: { dir: number; share: number } | null = null;
  rose.shares.forEach((row, i) => {
    const share = row.reduce((a, b) => a + b, 0);
    if (share > 0 && (!best || share > best.share)) best = { dir: rose.directions[i], share };
  });
  return best as { dir: number; share: number } | null;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-950/60 px-3 py-2">
      <dt className="text-xs text-slate-400">{label}</dt>
      <dd className="mt-0.5 font-mono text-sm font-bold text-slate-100">{value}</dd>
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <li className="flex items-center gap-1.5">
      <span className={`h-2.5 w-4 rounded-sm ${className}`} />
      {label}
    </li>
  );
}

function Timeline({
  segments,
  current,
  start,
  end,
  noRunway,
}: {
  segments: HistorySegment[];
  current: readonly string[];
  start: number;
  end: number;
  noRunway: string;
}) {
  const span = Math.max(1, end - start);
  // Hour ticks every 6 hours.
  const firstTick = Math.ceil(start / 21600) * 21600;
  const ticks: number[] = [];
  for (let tk = firstTick; tk <= end; tk += 21600) ticks.push(tk);
  return (
    <div>
      <div className="flex h-9 w-full overflow-hidden rounded-lg border border-slate-800">
        {segments.map((s) => {
          const pct = ((s.to - s.from) / span) * 100;
          const tone =
            s.best === null
              ? "bg-rose-500/25 text-rose-200"
              : current.includes(s.best) || s.active.some((a) => current.includes(a))
                ? "bg-emerald-500/25 text-emerald-200"
                : "bg-amber-500/25 text-amber-200";
          return (
            <div
              key={s.from}
              className={`flex min-w-0 items-center justify-center border-r border-slate-950/60 font-mono text-xs font-bold last:border-r-0 ${tone}`}
              style={{ width: `${r2(pct)}%` }}
              title={`${hhmm(s.from)}–${hhmm(s.to)} · ${s.active.join(" / ") || noRunway}`}
            >
              <span className="truncate px-1">{pct > 6 ? (s.best ?? noRunway) : ""}</span>
            </div>
          );
        })}
      </div>
      <div className="relative mt-1 h-4 text-[11px] text-slate-400">
        {ticks.map((tk) => {
          const left = ((tk - start) / span) * 100;
          return (
            <span
              key={tk}
              className="absolute -translate-x-1/2"
              style={{ left: `${r2(Math.min(97, Math.max(3, left)))}%` }}
            >
              {hourZ(tk)}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function Rose({ rose, compass, label }: { rose: WindRose; compass: string[]; label: string }) {
  const size = 260;
  const c = size / 2;
  const rMax = 100;
  const totals = rose.shares.map((row) => row.reduce((a, b) => a + b, 0));
  const maxShare = Math.max(0.05, ...totals);
  const step = maxShare > 0.3 ? 0.1 : maxShare > 0.12 ? 0.05 : 0.02;
  const rings: number[] = [];
  for (let v = step; v <= maxShare + 1e-9; v += step) rings.push(v);
  const scale = rMax / (rings.at(-1) ?? maxShare);
  const half = 360 / rose.directions.length / 2;

  const point = (deg: number, r: number) => {
    const a = (deg * Math.PI) / 180;
    return `${r2(c + r * Math.sin(a))} ${r2(c - r * Math.cos(a))}`;
  };
  const wedge = (dir: number, r0: number, r1: number) => {
    const a0 = dir - half + 1;
    const a1 = dir + half - 1;
    return `M ${point(a0, r0)} L ${point(a0, r1)} A ${r2(r1)} ${r2(r1)} 0 0 1 ${point(a1, r1)} L ${point(a1, r0)} A ${r2(r0)} ${r2(r0)} 0 0 0 ${point(a0, r0)} Z`;
  };

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto w-full max-w-[280px]" role="img" aria-label={label}>
      {rings.map((v) => (
        <g key={v}>
          <circle cx={c} cy={c} r={r2(v * scale)} fill="none" stroke="#1e293b" />
          <text x={c + 3} y={r2(c - v * scale - 2)} fontSize={9} fill="#94a3b8">
            {Math.round(v * 100)}%
          </text>
        </g>
      ))}
      {rose.directions.map((dir, i) => {
        let r0 = 6;
        return rose.shares[i].map((share, bin) => {
          if (share <= 0) return null;
          const r1 = r0 + share * scale;
          const d = wedge(dir, r0, r1);
          r0 = r1;
          return <path key={`${dir}-${bin}`} d={d} fill={ROSE_COLORS[bin]} stroke="#020617" strokeWidth={0.5} />;
        });
      })}
      {compass.map((label, i) => {
        const [x, y] = point(i * 90, rMax + 16).split(" ");
        return (
          <text key={label} x={x} y={y} fontSize={11} fill="#cbd5e1" textAnchor="middle" dominantBaseline="central">
            {label}
          </text>
        );
      })}
    </svg>
  );
}

