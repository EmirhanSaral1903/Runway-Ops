"use client";

import { useI18n } from "@/i18n/I18nProvider";
import { fmtHeading } from "@/lib/geo";
import type { Metar } from "@/lib/types";

const CATEGORY_COLORS: Record<string, string> = {
  VFR: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
  MVFR: "bg-sky-500/15 text-sky-300 ring-sky-500/30",
  IFR: "bg-rose-500/15 text-rose-300 ring-rose-500/30",
  LIFR: "bg-fuchsia-500/15 text-fuchsia-300 ring-fuchsia-500/30",
};

interface Props {
  metar: Metar | null;
  state: "loading" | "ready" | "error";
  onRefresh: () => void;
}

export function WeatherCard({ metar, state, onRefresh }: Props) {
  const { t, format, locale, spd } = useI18n();

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
      <header className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">{t.weather.title}</h2>
        <div className="flex items-center gap-2">
          {metar?.flightCategory && (
            <span
              className={`rounded-md px-2 py-0.5 text-xs font-bold ring-1 ${CATEGORY_COLORS[metar.flightCategory] ?? "bg-slate-800 text-slate-300 ring-slate-700"}`}
            >
              {metar.flightCategory}
            </span>
          )}
          <button
            onClick={onRefresh}
            className="rounded-md border border-slate-700 px-2 py-0.5 text-xs text-slate-400 transition hover:border-slate-500 hover:text-slate-200"
          >
            {t.weather.refresh}
          </button>
        </div>
      </header>

      {/* Keep roughly the loaded card's height so the panels below don't jump when the METAR arrives. */}
      {state === "loading" && !metar && <p className="min-h-[236px] text-sm text-slate-400">{t.weather.loading}</p>}
      {state === "error" && <p className="text-sm text-rose-400">{t.weather.error}</p>}
      {state === "ready" && !metar && <p className="text-sm text-slate-400">{t.weather.unavailable}</p>}

      {metar && (
        <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <Item label={t.weather.wind} wide>
              <span className="text-2xl font-bold text-sky-300">
                {metar.windSpeedKt === 0
                  ? t.weather.calm
                  : `${metar.windDir === null ? t.weather.variable : `${fmtHeading(metar.windDir)}°`} / ${spd(metar.windSpeedKt)}`}
              </span>
              {metar.windGustKt && (
                <span className="ml-2 text-amber-300">{format(t.weather.gusting, { gust: spd(metar.windGustKt) })}</span>
              )}
            </Item>
            <Item label={t.weather.temperature}>
              {metar.tempC ?? "–"}°C / {metar.dewpointC ?? "–"}°C
            </Item>
            <Item label={t.weather.qnh}>{metar.altimeterHpa ? `${Math.round(metar.altimeterHpa)} hPa` : "–"}</Item>
            <Item label={t.weather.visibility}>{formatVisibility(metar.visibility)}</Item>
            <Item label={t.weather.clouds}>
              {metar.clouds.length
                ? metar.clouds.map((c) => `${c.cover}${c.baseFt ? ` ${c.baseFt.toLocaleString(locale)} ft` : ""}`).join(", ")
                : "–"}
            </Item>
          </dl>
          <div className="mt-4">
            <div className="mb-1 flex items-center justify-between text-xs text-slate-400">
              <span>{t.weather.raw}</span>
              <span>
                {format(t.weather.observed, {
                  time: new Date(metar.observedAt).toLocaleTimeString(locale, {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "UTC",
                  }) + " UTC",
                })}
              </span>
            </div>
            <code className="block rounded-lg bg-slate-950 px-3 py-2 font-mono text-xs leading-relaxed break-words text-slate-300">
              {metar.raw}
            </code>
          </div>
        </>
      )}
    </section>
  );
}

function Item({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2" : ""}>
      <dt className="text-xs text-slate-400">{label}</dt>
      <dd className="font-medium text-slate-200">{children}</dd>
    </div>
  );
}

/** AWC reports statute miles, "6+" meaning 10 km or more. */
function formatVisibility(v: string | null) {
  if (!v) return "–";
  if (v === "6+" || v === "10+") return "≥ 10 km";
  const sm = Number(v);
  if (!Number.isFinite(sm)) return v;
  const km = sm * 1.609;
  return km >= 1 ? `${km.toFixed(1)} km` : `${Math.round(km * 1000)} m`;
}
