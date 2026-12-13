"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useI18n } from "@/i18n/I18nProvider";
import { alignForecasts, larger, summarizeAirport, type AirportComparison, type Better } from "@/lib/compare";
import { capacityForecast } from "@/lib/capacityForecast";
import { runwayForecast, type Taf } from "@/lib/taf";
import type { Airport, Metar } from "@/lib/types";
import { convertSpeed, speedLabel } from "@/lib/units";
import { AirportSearch } from "./AirportSearch";
import { LineChart } from "./LineChart";

type Load = { icao: string; metar: Metar | null; state: "ready" | "error" };
type TafLoad = { icao: string; taf: Taf | null; now: number };

/** Same colours as arrivals / departures elsewhere, already checked for colour blindness. */
const COLORS = { a: "#0ea5e9", b: "#f97316" } as const;

const hourUtc = (t: number) => `${String(new Date(t * 1000).getUTCHours()).padStart(2, "0")}Z`;

/** Latest TAF for an airport; null while loading (and when it fails). */
function useTaf(icao: string | null): TafLoad | null {
  const [data, setData] = useState<TafLoad | null>(null);
  useEffect(() => {
    if (!icao) return;
    let cancelled = false;
    fetch(`/api/taf/${icao}`)
      .then((res) => (res.ok ? (res.json() as Promise<{ taf: Taf | null }>) : Promise.reject(res.status)))
      .then((json) => !cancelled && setData({ icao, taf: json.taf, now: Math.floor(Date.now() / 1000) }))
      .catch(() => !cancelled && setData({ icao, taf: null, now: 0 }));
    return () => {
      cancelled = true;
    };
  }, [icao]);
  return data && data.icao === icao ? data : null;
}

/** Hour-by-hour capacity from the TAF, starting from the runways in use now. */
function forecastFor(airport: Airport | null, taf: TafLoad | null, summary: AirportComparison | null) {
  if (!airport || !taf?.taf || !summary) return null;
  const { hours } = runwayForecast(taf.taf, airport.runways, summary.active, taf.now);
  return capacityForecast(hours, airport);
}

/** Latest METAR for an airport; null while loading. */
function useMetar(icao: string | null): Load | null {
  const [data, setData] = useState<Load | null>(null);
  useEffect(() => {
    if (!icao) return;
    let cancelled = false;
    fetch(`/api/metar/${icao}`)
      .then((res) => (res.ok ? (res.json() as Promise<{ metar: Metar | null }>) : Promise.reject(res.status)))
      .then((json) => !cancelled && setData({ icao, metar: json.metar, state: "ready" }))
      .catch(() => !cancelled && setData({ icao, metar: null, state: "error" }));
    return () => {
      cancelled = true;
    };
  }, [icao]);
  return data && data.icao === icao ? data : null;
}

export function CompareView({ a, b }: { a: Airport | null; b: Airport | null }) {
  const { t, format, spd, len, units } = useI18n();
  const router = useRouter();
  const metarA = useMetar(a?.icao ?? null);
  const metarB = useMetar(b?.icao ?? null);

  const go = (nextA: string | undefined, nextB: string | undefined) => {
    const q = new URLSearchParams();
    if (nextA) q.set("a", nextA);
    if (nextB) q.set("b", nextB);
    router.replace(`/compare${q.size ? `?${q}` : ""}`, { scroll: false });
  };

  const sumA = useMemo(() => (a && metarA ? summarizeAirport(a, metarA.metar) : null), [a, metarA]);
  const sumB = useMemo(() => (b && metarB ? summarizeAirport(b, metarB.metar) : null), [b, metarB]);
  const tafA = useTaf(a?.icao ?? null);
  const tafB = useTaf(b?.icao ?? null);
  const outlook = useMemo(() => {
    const fa = forecastFor(a, tafA, sumA);
    const fb = forecastFor(b, tafB, sumB);
    if (!fa || !fb) return null;
    const aligned = alignForecasts(fa, fb);
    if (aligned.time.length < 2) return null;
    const lowest = (values: number[]) => {
      const i = values.indexOf(Math.min(...values));
      return { cap: values[i], time: aligned.time[i] };
    };
    return { ...aligned, lowA: lowest(aligned.a), lowB: lowest(aligned.b) };
  }, [a, b, tafA, tafB, sumA, sumB]);
  const outlookPending = !!(a && b) && (!tafA || !tafB || !sumA || !sumB);

  const ft = (v: number | null) => (v === null ? "–" : len(v));
  const kt = (v: number | null) => (v === null ? "–" : spd(v));
  const wind = (m: Metar | null | undefined) =>
    !m
      ? "–"
      : `${m.windDir === null ? "VRB" : `${String(m.windDir).padStart(3, "0")}°`} ${convertSpeed(m.windSpeedKt, units.speed)}${m.windGustKt ? `G${convertSpeed(m.windGustKt, units.speed)}` : ""} ${speedLabel(units.speed)}`;

  type Row = { label: string; a: string; b: string; better?: Better };
  const rows: Row[] =
    a && b
      ? [
          { label: t.compare.rows.runways, a: String(a.runways.length), b: String(b.runways.length), better: larger(a.runways.length, b.runways.length) },
          {
            label: t.compare.rows.longest,
            a: ft(sumA?.longestFt ?? null),
            b: ft(sumB?.longestFt ?? null),
            better: larger(sumA?.longestFt ?? null, sumB?.longestFt ?? null),
          },
          { label: t.compare.rows.elevation, a: ft(a.elevationFt), b: ft(b.elevationFt) },
          { label: t.compare.rows.wind, a: wind(metarA?.metar), b: wind(metarB?.metar) },
          { label: t.compare.rows.active, a: activeText(sumA), b: activeText(sumB) },
          {
            label: t.compare.rows.independent,
            a: sumA?.withinLimits ? String(sumA.independent) : "–",
            b: sumB?.withinLimits ? String(sumB.independent) : "–",
          },
          {
            label: t.compare.rows.headwind,
            a: kt(sumA?.headwindKt ?? null),
            b: kt(sumB?.headwindKt ?? null),
          },
          {
            label: t.compare.rows.crosswind,
            a: kt(sumA?.crosswindKt ?? null),
            b: kt(sumB?.crosswindKt ?? null),
          },
          {
            label: t.compare.rows.capacity,
            a: sumA?.capacity == null ? "–" : format(t.compare.perHour, { n: sumA.capacity }),
            b: sumB?.capacity == null ? "–" : format(t.compare.perHour, { n: sumB.capacity }),
            better: larger(sumA?.capacity ?? null, sumB?.capacity ?? null),
          },
        ]
      : [];

  function activeText(s: AirportComparison | null) {
    if (!s || s.withinLimits === null) return "–";
    if (!s.withinLimits) return t.compare.noneInLimits;
    return s.active.join(" / ");
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <Link href="/" className="text-sm text-slate-400 transition hover:text-sky-400">
        ← {t.airport.back}
      </Link>
      <h1 className="mt-3 text-3xl font-bold text-white">{t.compare.title}</h1>
      <p className="mt-1 text-slate-400">{t.compare.subtitle}</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {([
          ["a", a],
          ["b", b],
        ] as const).map(([side, airport]) => (
          <div key={side} className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4" data-testid={`compare-${side}`}>
            <p className="mb-2 text-xs uppercase tracking-wider text-slate-400">
              {side === "a" ? t.compare.first : t.compare.second}
            </p>
            {airport ? (
              <div className="mb-3">
                <Link href={`/airport/${airport.icao}`} className="font-mono text-2xl font-black text-white hover:text-sky-300">
                  {airport.icao}
                </Link>
                <p className="text-sm text-slate-300">{airport.name}</p>
                <p className="text-xs text-slate-400">{[airport.city, airport.country].filter(Boolean).join(", ")}</p>
              </div>
            ) : (
              <p className="mb-3 text-sm text-slate-400">{t.compare.pick}</p>
            )}
            <AirportSearch
              compact
              label={side === "a" ? t.compare.first : t.compare.second}
              placeholder={t.compare.searchPlaceholder}
              onPick={(p) => (side === "a" ? go(p.icao, b?.icao) : go(a?.icao, p.icao))}
            />
          </div>
        ))}
      </div>

      {a && b && (
        <section className="mt-6 overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60 p-4" data-testid="compare-table">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">{t.compare.now}</h2>
            <button
              type="button"
              onClick={() => go(b.icao, a.icao)}
              className="rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-300 transition hover:border-sky-500 hover:text-sky-300"
            >
              ⇄ {t.compare.swap}
            </button>
          </div>
          {/* Fixed column widths, so the columns don't jump as values arrive. */}
          <table className="w-full min-w-[420px] table-fixed text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-left text-xs text-slate-400">
                <th className="w-[38%] py-2 pr-3 font-medium">
                  <span className="sr-only">{t.compare.metric}</span>
                </th>
                <th className="py-2 pr-3 font-mono font-medium">{a.icao}</th>
                <th className="py-2 font-mono font-medium">{b.icao}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label} className="border-b border-slate-800/60 last:border-0">
                  <th scope="row" className="py-2 pr-3 text-left font-normal text-slate-400">
                    {r.label}
                  </th>
                  <td className={`py-2 pr-3 ${r.better === "a" ? "font-semibold text-emerald-300" : "text-slate-200"}`}>{r.a}</td>
                  <td className={`py-2 ${r.better === "b" ? "font-semibold text-emerald-300" : "text-slate-200"}`}>{r.b}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {/* One status line that is always there, so its text can change without moving anything. */}
          <p className={`mt-3 min-h-4 text-xs ${metarA?.state === "error" || metarB?.state === "error" ? "text-rose-300" : "text-slate-400"}`}>
            {metarA?.state === "error" || metarB?.state === "error"
              ? t.compare.weatherError
              : !metarA || !metarB
                ? t.compare.loading
                : " "}
          </p>
          <p className="mt-3 text-xs text-slate-400">{t.compare.note}</p>
        </section>
      )}

      {a && b && (
        <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/60 p-4" data-testid="compare-forecast">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">{t.compare.forecast.title}</h2>
          {outlook ? (
            <>
              <p className="mt-1 mb-2 text-sm text-slate-300">
                {format(t.compare.forecast.lowest, {
                  a: a.icao,
                  capA: outlook.lowA.cap,
                  timeA: hourUtc(outlook.lowA.time),
                  b: b.icao,
                  capB: outlook.lowB.cap,
                  timeB: hourUtc(outlook.lowB.time),
                })}
              </p>
              <LineChart
                x={outlook.time}
                series={[
                  { name: a.icao, color: COLORS.a, values: outlook.a },
                  { name: b.icao, color: COLORS.b, values: outlook.b },
                ]}
                xFormat={hourUtc}
                yFormat={(v) => String(Math.round(v))}
                xLabel={t.forecast.capacity.time}
                yLabel={t.forecast.capacity.axis}
                ariaLabel={t.compare.forecast.title}
              />
              <p className="mt-2 text-xs text-slate-400">{t.compare.forecast.note}</p>
            </>
          ) : (
            // Roughly the chart's shape, so the page doesn't grow when it arrives.
            <p className="mt-2 flex aspect-[5/2] items-center justify-center text-sm text-slate-400">
              {outlookPending ? t.compare.loading : t.compare.forecast.unavailable}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
