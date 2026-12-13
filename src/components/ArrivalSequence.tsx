"use client";

import { useI18n } from "@/i18n/I18nProvider";
import { sequenceRate, type SequencedArrival } from "@/lib/sequence";

interface Props {
  sequence: SequencedArrival[] | null;
  windowMin: number;
}

const MAX_ROWS = 12;

const WAKE_STYLES = {
  L: "border-slate-600 text-slate-300",
  M: "border-sky-500/40 text-sky-300",
  H: "border-amber-500/40 text-amber-300",
  J: "border-rose-500/40 text-rose-300",
} as const;

export function ArrivalSequence({ sequence, windowMin }: Props) {
  const { t, format, locale } = useI18n();
  const s = t.sequence;
  const num = (v: number) => v.toLocaleString(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const rate = sequence ? sequenceRate(sequence) : null;
  const tight = sequence?.filter((a) => a.tight).length ?? 0;

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5" data-testid="arrival-sequence">
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">{s.title}</h2>
        {sequence && sequence.length > 0 && (
          <p className="text-sm text-slate-300">
            {format(s.summary, { n: sequence.length, min: windowMin })}
            {rate !== null && <span className="text-slate-400"> · {format(s.rate, { rate: Math.round(rate) })}</span>}
          </p>
        )}
      </header>

      {!sequence ? (
        <p className="text-sm text-slate-400">{s.loading}</p>
      ) : sequence.length === 0 ? (
        <p className="text-sm text-slate-400">{format(s.none, { min: windowMin })}</p>
      ) : (
        <>
          <div className="-mx-5 overflow-x-auto px-5">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-left text-xs text-slate-400">
                  <th className="py-2 pr-3 font-medium">{s.columns.order}</th>
                  <th className="py-2 pr-3 font-medium">{s.columns.callsign}</th>
                  <th className="py-2 pr-3 font-medium">{s.columns.wake}</th>
                  <th className="py-2 pr-3 font-medium">{s.columns.eta}</th>
                  <th className="py-2 pr-3 font-medium">{s.columns.runway}</th>
                  <th className="py-2 font-medium">{s.columns.gap}</th>
                </tr>
              </thead>
              <tbody>
                {sequence.slice(0, MAX_ROWS).map((a, i) => (
                  <tr key={a.id} className="border-b border-slate-800/60">
                    <td className="py-2 pr-3 text-slate-400">{i + 1}</td>
                    <td className="py-2 pr-3">
                      <span className="font-mono font-bold text-slate-100">{a.callsign}</span>
                      {a.type && <span className="ml-2 font-mono text-xs text-slate-400">{a.type}</span>}
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[11px] ${WAKE_STYLES[a.wake]}`}
                        title={s.wake[a.wake]}
                      >
                        {a.wake} <span className="sr-only">{s.wake[a.wake]}</span>
                      </span>
                    </td>
                    <td className="py-2 pr-3 tabular-nums text-slate-200">{format(s.eta, { min: num(a.etaMin) })}</td>
                    <td className="py-2 pr-3 text-slate-300">
                      {a.runwayEnd ? format(s.final, { rwy: a.runwayEnd }) : <span className="text-slate-400">{s.inbound}</span>}
                    </td>
                    <td className={`py-2 tabular-nums ${a.tight ? "text-amber-300" : "text-slate-300"}`}>
                      {a.gapMin === null ? (
                        "–"
                      ) : (
                        <>
                          {format(s.eta, { min: num(a.gapMin) })}
                          {a.requiredMin !== null && (
                            <span className={`ml-1 text-xs ${a.tight ? "" : "text-slate-400"}`}>
                              ({format(s.needs, { req: num(a.requiredMin) })})
                            </span>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {tight > 0 && (
            <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-300">
              {format(s.tight, { n: tight })}
            </p>
          )}
        </>
      )}
      <p className="mt-3 text-xs text-slate-400">{s.note}</p>
    </section>
  );
}
