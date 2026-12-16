"use client";

import Link from "next/link";
import { DEMO_AIRPORTS } from "@/lib/demo";
import { useI18n } from "@/i18n/I18nProvider";
import type { AirportSummary } from "@/lib/types";
import { AirportSearch } from "./AirportSearch";

interface Props {
  featured: (AirportSummary & { runways: number })[];
  stats: { airports: number; runways: number };
}

export function HomeView({ featured, stats }: Props) {
  const { t, format, locale } = useI18n();
  return (
    <div className="relative overflow-hidden">
      {/* Decorative runway centreline */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(ellipse_at_top,rgba(14,165,233,0.18),transparent_60%)]"
      />
      <section className="mx-auto max-w-3xl px-4 pt-20 pb-12 text-center sm:px-6">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-sky-400">{t.home.tagline}</p>
        <h1 className="mt-4 text-4xl font-black tracking-tight text-white sm:text-5xl">{t.home.headline}</h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-slate-400">{t.home.intro}</p>
        <div className="mx-auto mt-10 max-w-xl text-left">
          <AirportSearch autoFocus />
        </div>
        <p className="mt-4 text-xs text-slate-400">
          {format(t.home.stats, {
            airports: stats.airports.toLocaleString(locale),
            runways: stats.runways.toLocaleString(locale),
          })}
        </p>
      </section>

      <section className="mx-auto max-w-5xl px-4 pb-20 sm:px-6">
        <p className="mb-6 text-center text-sm">
          <Link href={`/airport/${DEMO_AIRPORTS[0]}?demo=1`} className="text-violet-300 underline-offset-2 hover:underline" data-testid="home-demo">
            {t.demo.home}
          </Link>
        </p>
        <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-slate-400">{t.home.featured}</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {featured.map((a) => (
            <li key={a.icao}>
              <Link
                href={`/airport/${a.icao}`}
                className="group block rounded-xl border border-slate-800 bg-slate-900/50 p-4 transition hover:border-sky-500/50 hover:bg-slate-900"
              >
                <div className="flex items-baseline justify-between">
                  <span className="font-mono text-lg font-bold text-white group-hover:text-sky-300">{a.icao}</span>
                  <span className="font-mono text-xs text-slate-400">{a.iata}</span>
                </div>
                <p className="mt-1 truncate text-sm text-slate-300">{a.city || a.name}</p>
                <p className="mt-2 text-xs text-slate-400">
                  {a.runways} {t.airport.runways.toLocaleLowerCase(locale)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
