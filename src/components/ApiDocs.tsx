"use client";

import Link from "next/link";
import { useI18n } from "@/i18n/I18nProvider";

const ENDPOINT = "/api/v1/runway/{icao}";

const EXAMPLE = `{
  "version": 1,
  "generatedAt": "2027-01-15T08:05:00.000Z",
  "airport": { "icao": "LTFJ", "iata": "SAW", "name": "Istanbul Sabiha Gökçen International Airport",
               "elevationFt": 312, "runways": [{ "id": "06L/24R", "lengthFt": 11614, "ends": [...] }, ...] },
  "weather": { "raw": "LTFJ 150750Z 24012KT CAVOK 15/05 Q1013", "windDir": 240, "windSpeedKt": 12, ... },
  "runwayInUse": {
    "calm": false,
    "recommended": "24L",
    "active": ["24L", "24R"],
    "independentRunways": 2,
    "ends": [{ "ident": "24L", "headwindKt": 12, "crosswindKt": 0.6, "tailwindKt": 0, "withinLimits": true }, ...]
  },
  "capacity": { "movementsPerHour": 87, "assumptions": "..." },
  "forecast": {
    "changes": [{ "time": "2027-01-15T20:00:00.000Z", "from": "24L", "to": "06R" }],
    "hourly": [{ "time": "2027-01-15T08:00:00.000Z", "runway": "24L", "capacity": 87 }, ...]
  },
  "unavailable": [],
  "limits": { "maxCrosswindKt": 25, "maxTailwindKt": 10 },
  "disclaimer": "Educational project. Not for operational, navigational or flight-planning use."
}`;

const JS = `const res = await fetch("https://runway-ops-nu.vercel.app/api/v1/runway/LTFM");
const report = await res.json();
console.log(report.runwayInUse?.recommended, report.capacity?.movementsPerHour);`;

const IFRAME = `<iframe src="https://runway-ops-nu.vercel.app/embed/LTFM?lang=en&theme=dark"
        width="320" height="200" style="border:0" title="LTFM runway in use"></iframe>`;

export function ApiDocs() {
  const { t, locale } = useI18n();
  const a = t.api;
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6">
      <Link href="/" className="text-sm text-slate-400 transition hover:text-sky-400">
        ← {t.airport.back}
      </Link>
      <h1 className="mt-3 text-3xl font-bold text-white">{a.title}</h1>
      <p className="mt-2 text-slate-300">{a.intro}</p>

      <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">{a.endpoint}</h2>
        <p className="mt-2 font-mono text-sky-300">
          <span className="mr-2 rounded bg-emerald-500/15 px-1.5 py-0.5 text-xs font-bold text-emerald-300">GET</span>
          {ENDPOINT}
        </p>
        <p className="mt-2 text-sm text-slate-300">{a.param}</p>
        <p className="mt-3 text-sm">
          {/* A JSON response, not a page: a plain link, so Next.js doesn't try to prefetch or route it. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/api/v1/runway/LTFM" className="text-sky-300 underline-offset-2 hover:underline">
            {a.tryIt} /api/v1/runway/LTFM →
          </a>
        </p>
        <p className="mt-1 text-sm">
          <a href="/api/v1/openapi.json" className="text-sky-300 underline-offset-2 hover:underline">
            {a.openapi} /api/v1/openapi.json →
          </a>
        </p>
      </section>

      <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">{a.fieldsTitle}</h2>
        <dl className="mt-3 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[12rem_1fr]">
          {(Object.keys(a.fields) as (keyof typeof a.fields)[]).map((k) => (
            <div key={k} className="contents">
              <dt className="font-mono text-sky-200">{k}</dt>
              <dd className="text-slate-300">{a.fields[k]}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">{a.exampleTitle}</h2>
        <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950/80 p-3 font-mono text-xs leading-relaxed text-slate-300">{EXAMPLE}</pre>
        <h3 className="mt-4 text-xs uppercase tracking-wider text-slate-400">{a.jsTitle}</h3>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-950/80 p-3 font-mono text-xs leading-relaxed text-slate-300">{JS}</pre>
      </section>

      <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/60 p-5" data-testid="embed-docs">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">{a.embed.title}</h2>
        <p className="mt-2 text-sm text-slate-300">{a.embed.intro}</p>
        <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950/80 p-3 font-mono text-xs leading-relaxed text-slate-300">{IFRAME}</pre>
        <p className="mt-2 text-sm text-slate-300">{a.embed.params}</p>
        <h3 className="mt-4 text-xs uppercase tracking-wider text-slate-400">{a.embed.preview}</h3>
        <div className="mt-2 flex flex-wrap gap-4">
          {(["dark", "light"] as const).map((theme) => (
            <iframe
              key={theme}
              src={`/embed/LTFM?lang=${locale}&theme=${theme}`}
              width={320}
              height={200}
              loading="lazy"
              title={`LTFM · ${a.embed.title} (${theme})`}
              className="max-w-full rounded-xl border-0"
            />
          ))}
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">{a.notesTitle}</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-slate-300">
          {a.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
