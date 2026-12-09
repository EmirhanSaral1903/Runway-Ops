"use client";

import { useI18n } from "@/i18n/I18nProvider";
import { fmtHeading, ftToM } from "@/lib/geo";
import { DEFAULT_LIMITS, type RunwayEndAnalysis } from "@/lib/wind";

interface Props {
  ranked: RunwayEndAnalysis[];
  bestIdent: string | null;
  /** All ends in use, including parallels of the best one. */
  activeIdents: readonly string[];
  calm: boolean;
  hasWind: boolean;
}

const SURFACES: Record<string, { en: string; tr: string }> = {
  ASP: { en: "Asphalt", tr: "Asfalt" },
  CON: { en: "Concrete", tr: "Beton" },
  GRS: { en: "Grass", tr: "Çim" },
  GRE: { en: "Gravel", tr: "Çakıl" },
  GVL: { en: "Gravel", tr: "Çakıl" },
};

function surfaceName(code: string, locale: "en" | "tr") {
  const key = code.toUpperCase().slice(0, 3);
  return SURFACES[key]?.[locale] ?? code;
}

export function RunwayTable({ ranked, bestIdent, activeIdents, calm, hasWind }: Props) {
  const { t, format, locale } = useI18n();
  const best = ranked.find((r) => r.end.ident === bestIdent);

  // Show ends grouped by physical runway, preserving the ranking order.
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">{t.runways.title}</h2>
        <span className="text-xs text-slate-400">
          {format(t.runways.limits, { xw: DEFAULT_LIMITS.maxCrosswindKt, tw: DEFAULT_LIMITS.maxTailwindKt })}
        </span>
      </header>

      {hasWind && (
        <div className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
          {best ? (
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <div className="text-xs uppercase tracking-wider text-emerald-400/80">{t.runways.recommendedFor}</div>
                <div className="font-mono text-4xl font-black text-emerald-300">{best.end.ident}</div>
                {activeIdents.length > 1 && (
                  <div className="mt-1 text-xs text-emerald-200/70">
                    {t.runways.inUse}: {activeIdents.join(", ")}
                  </div>
                )}
              </div>
              <div className="text-sm text-emerald-100/80">
                {calm ? (
                  t.runways.calmNote
                ) : (
                  <>
                    <div>
                      {t.runways.headwind}: <b>{Math.round(best.steady.headwind)} kt</b>
                    </div>
                    <div>
                      {t.runways.crosswind}: <b>{Math.round(Math.abs(best.steady.crosswind))} kt</b>
                    </div>
                  </>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-amber-300">{t.runways.noneWithinLimits}</p>
          )}
        </div>
      )}

      <div className="-mx-5 overflow-x-auto px-5">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-left text-xs text-slate-400">
              <th className="py-2 pr-3 font-medium">{t.runways.end}</th>
              <th className="py-2 pr-3 font-medium">{t.runways.heading}</th>
              <th className="py-2 pr-3 font-medium">{t.runways.length}</th>
              <th className="py-2 pr-3 font-medium">{t.runways.surface}</th>
              {hasWind && (
                <>
                  <th className="py-2 pr-3 font-medium">
                    {t.runways.headwind} / {t.runways.tailwind}
                  </th>
                  <th className="py-2 font-medium">{t.runways.crosswind}</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {ranked.map((r) => {
              const isBest = r.end.ident === bestIdent;
              const isActive = activeIdents.includes(r.end.ident);
              const hw = Math.round(r.steady.headwind);
              const xw = Math.round(r.steady.crosswind);
              return (
                <tr
                  key={`${r.runwayId}-${r.end.ident}`}
                  className={`border-b border-slate-800/60 ${isActive ? "bg-emerald-500/5" : ""} ${!r.withinLimits && hasWind ? "opacity-60" : ""}`}
                >
                  <td className="py-2.5 pr-3">
                    <span className={`font-mono text-base font-bold ${isActive ? "text-emerald-300" : "text-slate-100"}`}>
                      {r.end.ident}
                    </span>
                    {isBest && (
                      <span className="ml-2 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                        {t.runways.recommended}
                      </span>
                    )}
                    {isActive && !isBest && (
                      <span className="ml-2 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-400/80">
                        {t.runways.parallel}
                      </span>
                    )}
                    {!r.withinLimits && hasWind && (
                      <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                        {t.runways.outOfLimits}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-slate-300">{fmtHeading(r.end.headingTrue)}°</td>
                  <td className="py-2.5 pr-3 text-slate-300">
                    {r.lengthFt.toLocaleString(locale)} ft
                    <span className="ml-1 text-xs text-slate-300">
                      ({Math.round(ftToM(r.lengthFt)).toLocaleString(locale)} m)
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 text-slate-300">{surfaceName(r.surface, locale)}</td>
                  {hasWind && (
                    <>
                      <td className={`py-2.5 pr-3 font-mono ${hw >= 0 ? "text-emerald-300" : "text-rose-200"}`}>
                        {hw >= 0 ? `↓ ${hw}` : `↑ ${-hw}`} kt
                      </td>
                      <td className="py-2.5 font-mono text-slate-300">
                        {xw === 0
                          ? "0 kt"
                          : `${Math.abs(xw)} kt ${xw > 0 ? t.runways.fromRight : t.runways.fromLeft}`}
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
