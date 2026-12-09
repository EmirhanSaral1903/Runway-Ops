"use client";

import { useMemo, useState } from "react";
import { useI18n } from "@/i18n/I18nProvider";
import {
  averageDelay,
  defaultRoles,
  FLEET_PRESETS,
  generateDemand,
  queueOverTime,
  planWithClosures,
  runwayServers,
  saturationCapacity,
  simulate,
  summarize,
  WAKE_CATS,
  type FleetPreset,
  type RunwayRole,
  type ScheduledFlight,
  type SimSettings,
} from "@/lib/capacity";
import type { Airport } from "@/lib/types";
import { LineChart } from "./LineChart";
import { CopyLinkButton } from "./CopyLinkButton";
import { capacityQuery, shareUrl, type CapacityScenario } from "@/lib/scenario";

interface Props {
  airport: Airport;
  /** Runway ends in use (from the wind recommendation). */
  activeIdents: readonly string[];
  /** Headwind on final for the recommended runway, kt. */
  headwindKt: number;
  /** Current wind, used to pick a runway when the one in use is closed. */
  wind?: { dir: number | null; speedKt: number; gustKt: number | null } | null;
  /** Current demand estimated from live ADS-B traffic. */
  liveDemand?: { arrivals: number; departures: number; observedMin: number } | null;
  /** Inputs from a shared link; the dashboard remounts the panel when it changes. */
  scenario?: CapacityScenario | null;
}

const ARR_COLOR = "#0ea5e9";
const DEP_COLOR = "#d97706";
const HOURS = 3;
const CURVE_SEEDS = [11, 22, 33, 44];
/** FAA-style "practical capacity": demand at which the mean delay reaches 4 minutes. */
const PRACTICAL_DELAY_S = 240;
const ROLES: RunwayRole[] = ["mixed", "arrivals", "departures"];

export function CapacityPanel({ airport, activeIdents, headwindKt, wind = null, liveDemand = null, scenario = null }: Props) {
  const { t, format, locale } = useI18n();
  const c = t.capacity;

  // Without wind data, assume the longest runway is in use.
  const idents = useMemo(() => {
    if (activeIdents.length) return activeIdents;
    const longest = [...airport.runways].sort((a, b) => b.lengthFt - a.lengthFt)[0];
    return longest ? [longest.ends[0].ident] : [];
  }, [activeIdents, airport.runways]);
  const baseServers = useMemo(() => runwayServers(airport, idents), [airport, idents]);

  // Closed runways: traffic moves to the remaining ones (same direction if possible).
  const [closed, setClosed] = useState<string[]>(
    () => scenario?.closed?.filter((id) => airport.runways.some((r) => r.id === id)) ?? [],
  );
  const plan = useMemo(
    () => (closed.length ? planWithClosures(airport, closed, idents, wind) : null),
    [airport, closed, idents, wind],
  );
  const servers = useMemo(
    () => (plan ? runwayServers({ ...airport, runways: plan.runways }, plan.idents) : baseServers),
    [plan, airport, baseServers],
  );
  const toggleClosed = (id: string) =>
    setClosed((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const [preset, setPreset] = useState<FleetPreset>(scenario?.fleet ?? "shortHaul");
  const [arrDemand, setArrDemand] = useState<number | null>(scenario?.arrivals ?? null);
  const [depDemand, setDepDemand] = useState<number | null>(scenario?.departures ?? null);
  const [minRadarNm, setMinRadarNm] = useState(scenario?.minRadarNm ?? 3);
  const [windOverride, setWindOverride] = useState<string | null>(
    scenario?.headwindKt !== undefined ? String(scenario.headwindKt) : null,
  );
  const [roleOverride, setRoleOverride] = useState<Record<string, RunwayRole>>(scenario?.roles ?? {});
  const [seed, setSeed] = useState(scenario?.seed ?? 1);

  const mix = FLEET_PRESETS[preset];
  const liveHeadwind = Math.round(plan?.headwindKt ?? headwindKt);
  const headwind = windOverride !== null && Number.isFinite(parseFloat(windOverride)) ? parseFloat(windOverride) : liveHeadwind;
  const defaults = defaultRoles(servers.length);
  const roles = servers.map((s, i) => roleOverride[s.idents.join("/")] ?? defaults[i]);
  const roleKey = roles.join(",");
  const settings: SimSettings = useMemo(
    () => ({ headwindKt: headwind, minRadarNm, roles: roleKey.split(",") as RunwayRole[] }),
    [headwind, minRadarNm, roleKey],
  );

  // Default demand: ~70 % of what the runways can handle, split evenly.
  // Computed from a fixed baseline so that changing the settings doesn't move the demand.
  const balancedCapacity = useMemo(
    () => saturationCapacity(0.5, FLEET_PRESETS.shortHaul, { headwindKt: 0, minRadarNm: 3, roles: defaultRoles(baseServers.length) }),
    [baseServers.length],
  );
  const arr = arrDemand ?? Math.round(balancedCapacity * 0.35);
  const dep = depDemand ?? Math.round(balancedCapacity * 0.35);
  const arrShare = arr + dep > 0 ? arr / (arr + dep) : 0.5;

  const sim = useMemo(() => {
    const result = simulate(generateDemand(arr, dep, mix, HOURS, seed), settings);
    return { result, stats: summarize(result), queue: queueOverTime(result, HOURS) };
  }, [arr, dep, mix, settings, seed]);
  const capacity = useMemo(() => saturationCapacity(arrShare, mix, settings), [arrShare, mix, settings]);

  // With closures: the same traffic on all runways, for comparison.
  const baseHeadwind = windOverride !== null && Number.isFinite(parseFloat(windOverride)) ? parseFloat(windOverride) : Math.round(headwindKt);
  const baseline = useMemo(() => {
    if (!plan) return null;
    const set: SimSettings = { headwindKt: baseHeadwind, minRadarNm, roles: defaultRoles(baseServers.length) };
    return {
      capacity: saturationCapacity(arrShare, mix, set),
      avgDelay: summarize(simulate(generateDemand(arr, dep, mix, HOURS, seed), set)).avgDelay,
    };
  }, [plan, baseHeadwind, minRadarNm, baseServers.length, arrShare, mix, arr, dep, seed]);

  // Mean delay as total demand grows (same arrival/departure split).
  const curve = useMemo(() => {
    const top = Math.max(capacity * 1.15, (arr + dep) * 1.1, 10);
    const xs = Array.from({ length: 17 }, (_, i) => (top * i) / 16);
    const ys = xs.map((d) => d === 0 ? 0 : averageDelay(d * arrShare, d * (1 - arrShare), mix, settings, HOURS, CURVE_SEEDS) / 60);
    let practical: number | null = null;
    for (let i = 1; i < xs.length; i++) {
      if (ys[i] * 60 >= PRACTICAL_DELAY_S && ys[i - 1] * 60 < PRACTICAL_DELAY_S) {
        const f = (PRACTICAL_DELAY_S / 60 - ys[i - 1]) / (ys[i] - ys[i - 1]);
        practical = xs[i - 1] + f * (xs[i] - xs[i - 1]);
      }
    }
    return { xs, ys, practical };
  }, [capacity, arr, dep, arrShare, mix, settings]);

  const s = sim.stats;
  const level = s.avgDelay < 240 ? "low" : s.avgDelay < 600 ? "moderate" : "severe";
  const levelStyle = {
    low: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    moderate: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    severe: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  }[level];
  const min = (sec: number) => `${(sec / 60).toLocaleString(locale, { maximumFractionDigits: 1 })} ${c.minUnit}`;
  const perHour = (n: number) => `${Math.round(n).toLocaleString(locale)}${c.perHour}`;

  const link = () =>
    shareUrl(
      capacityQuery({
        arrivals: arr,
        departures: dep,
        fleet: preset,
        headwindKt: headwind,
        minRadarNm,
        roles: Object.fromEntries(servers.map((srv, i) => [srv.idents.join("/"), roles[i]])),
        seed,
        closed,
      }),
      "capacity",
    );

  return (
    <section id="capacity" className="scroll-mt-20 rounded-2xl border border-slate-800 bg-slate-900/60 p-5" data-testid="capacity-panel">
      {scenario && (
        <p className="mb-4 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
          🔗 {t.share.fromLink}
        </p>
      )}
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">{c.title}</h2>
          <p className="mt-1 text-xs text-slate-400">{c.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <CopyLinkButton getUrl={link} />
        <button
          onClick={() => setSeed((n) => n + 1)}
          className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-300 transition hover:border-sky-500 hover:text-sky-300"
        >
          ↻ {c.rerun}
        </button>
        </div>
      </header>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* Inputs */}
        <div className="flex flex-col gap-4 text-sm">
          {liveDemand && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100/90">
              <span>
                <span className="font-semibold text-emerald-300">{c.liveTitle}</span>{" "}
                {format(c.liveValue, { arr: liveDemand.arrivals, dep: liveDemand.departures, unit: c.perHour })}
                <span className="block text-[11px] text-emerald-200/60">
                  {format(c.liveNote, { min: Math.max(1, liveDemand.observedMin) })}
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setArrDemand(liveDemand.arrivals);
                  setDepDemand(liveDemand.departures);
                }}
                className="rounded-md border border-emerald-500/40 px-2.5 py-1 text-emerald-200 transition hover:bg-emerald-500/20"
              >
                {c.useLive}
              </button>
            </div>
          )}
          <Slider label={c.arrivals} value={arr} unit={c.perHour} color={ARR_COLOR} onChange={setArrDemand} />
          <Slider label={c.departures} value={dep} unit={c.perHour} color={DEP_COLOR} onChange={setDepDemand} />

          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-400">{c.fleet}</span>
            <select value={preset} onChange={(e) => setPreset(e.target.value as FleetPreset)} className={INPUT}>
              {(Object.keys(FLEET_PRESETS) as FleetPreset[]).map((p) => (
                <option key={p} value={p}>
                  {c.presets[p]}
                </option>
              ))}
            </select>
            <span className="text-[11px] text-slate-400">
              {WAKE_CATS.filter((k) => mix[k] > 0)
                .map((k) => `${c.wake[k]} ${Math.round(mix[k] * 100)}%`)
                .join(" · ")}
            </span>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-400">{c.headwind}</span>
              <div className="relative">
                <input
                  type="number"
                  value={windOverride ?? String(Math.round(headwindKt))}
                  onChange={(e) => setWindOverride(e.target.value)}
                  className={`${INPUT} pr-9`}
                />
                <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-slate-400">kt</span>
              </div>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-400">{c.radarMin}</span>
              <select value={minRadarNm} onChange={(e) => setMinRadarNm(Number(e.target.value))} className={INPUT}>
                <option value={3}>3 NM</option>
                <option value={2.5}>2.5 NM</option>
              </select>
            </label>
          </div>

          <div>
            <div className="mb-1 text-xs text-slate-400">{c.runways}</div>
            <ul className="flex flex-col gap-2">
              {servers.map((srv, i) => (
                <li key={srv.idents.join("/")} className="flex items-center justify-between gap-3 rounded-lg bg-slate-950/60 px-3 py-2">
                  <span className="font-mono font-bold text-slate-100">{srv.idents.join(" / ")}</span>
                  <select
                    value={roles[i]}
                    aria-label={`${c.runways}: ${srv.idents.join(" / ")}`}
                    onChange={(e) => setRoleOverride((o) => ({ ...o, [srv.idents.join("/")]: e.target.value as RunwayRole }))}
                    className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {c.roles[r]}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
            {servers.some((srv) => srv.idents.length > 1) && <p className="mt-1.5 text-[11px] text-slate-400">{c.dependentNote}</p>}
          </div>

          <div>
            <div className="mb-1 text-xs text-slate-400">{c.closure.title}</div>
            <div className="flex flex-wrap gap-2">
              {airport.runways.map((rw) => {
                const isClosed = closed.includes(rw.id);
                // Keep at least one runway open.
                const last = !isClosed && closed.length >= airport.runways.length - 1;
                return (
                  <button
                    key={rw.id}
                    type="button"
                    aria-pressed={isClosed}
                    disabled={last}
                    onClick={() => toggleClosed(rw.id)}
                    className={`rounded-md border px-2 py-1 font-mono text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      isClosed
                        ? "border-rose-500/60 bg-rose-500/15 text-rose-200 line-through"
                        : "border-slate-700 bg-slate-950/60 text-slate-200 hover:border-rose-500/60"
                    }`}
                  >
                    {isClosed ? "⛔ " : ""}
                    {rw.id}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">{c.closure.hint}</p>
          </div>
        </div>

        {/* Results */}
        <div className="flex flex-col gap-4">
          {plan && baseline && (
            <div
              className={`rounded-xl border p-4 text-sm ${
                capacity < baseline.capacity - 0.5
                  ? "border-rose-500/30 bg-rose-500/10 text-rose-100"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-100"
              }`}
              data-testid="closure-impact"
            >
              <div className="text-xs uppercase tracking-wider opacity-80">
                {format(c.closure.impact, { runways: closed.join(", ") })}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-3">
                <div>
                  <div className="text-xs opacity-70">{c.capacity}</div>
                  <div className="font-mono text-lg font-bold">
                    {perHour(baseline.capacity)} → {perHour(capacity)}
                  </div>
                </div>
                <div>
                  <div className="text-xs opacity-70">{c.avgDelay}</div>
                  <div className="font-mono text-lg font-bold">
                    {min(baseline.avgDelay)} → {min(s.avgDelay)}
                  </div>
                </div>
              </div>
              <p className="mt-2 text-xs opacity-80">
                {plan.directionChanged
                  ? format(c.closure.moved, { runways: plan.idents.join(" / ") })
                  : format(c.closure.kept, { runways: plan.idents.join(" / ") })}
                {plan.crosswindKt !== null &&
                  " " + format(c.closure.wind, { head: Math.round(plan.headwindKt ?? 0), cross: Math.round(plan.crosswindKt) })}
              </p>
              {capacity > baseline.capacity + 0.5 && <p className="mt-1 text-xs opacity-80">{c.closure.better}</p>}
              {!plan.withinLimits && <p className="mt-1 text-xs font-semibold text-rose-200">⚠ {c.closure.outOfLimits}</p>}
            </div>
          )}
          <div className={`rounded-xl border p-4 ${levelStyle}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs uppercase tracking-wider opacity-80">{c.avgDelay}</div>
                <div className="font-mono text-3xl font-black">{min(s.avgDelay)}</div>
              </div>
              <div className="text-right">
                <div className="text-lg font-black uppercase">{c.levels[level]}</div>
                <div className="text-xs opacity-80">{format(c.demandVsCapacity, { demand: perHour(arr + dep), capacity: perHour(capacity) })}</div>
              </div>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <Stat label={c.capacity} value={perHour(capacity)} />
            <Stat label={c.practical} value={curve.practical ? perHour(curve.practical) : `> ${perHour(curve.xs[curve.xs.length - 1])}`} />
            <Stat label={c.throughput} value={perHour(s.throughputPerHour)} />
            <Stat label={c.arrDelay} value={min(s.avgArrDelay)} />
            <Stat label={c.depDelay} value={min(s.avgDepDelay)} />
            <Stat label={c.p95} value={min(s.p95Delay)} />
          </dl>

          <div>
            <h3 className="mb-1 text-xs font-semibold text-slate-400">{c.queueChart}</h3>
            <LineChart
              ariaLabel={c.queueChart}
              x={sim.queue.map((p) => p.t / 60)}
              series={[
                { name: c.arrQueue, color: ARR_COLOR, values: sim.queue.map((p) => p.arr) },
                { name: c.depQueue, color: DEP_COLOR, values: sim.queue.map((p) => p.dep) },
              ]}
              xFormat={(m) => `${Math.round(m)} ${c.minUnit}`}
              yFormat={(v) => String(Math.round(v))}
              xLabel={c.time}
              yLabel={c.aircraft}
            />
          </div>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div>
          <h3 className="mb-1 text-xs font-semibold text-slate-400">{c.curveChart}</h3>
          <LineChart
            ariaLabel={c.curveChart}
            x={curve.xs}
            series={[{ name: c.avgDelay, color: ARR_COLOR, values: curve.ys }]}
            xFormat={(d) => perHour(d)}
            yFormat={(v) => `${v.toLocaleString(locale, { maximumFractionDigits: 1 })}`}
            xLabel={c.demand}
            yLabel={c.delayMin}
            refLine={{ y: PRACTICAL_DELAY_S / 60, label: c.fourMinutes }}
            marker={{ x: arr + dep, label: c.now }}
          />
        </div>
        <div>
          <h3 className="mb-1 text-xs font-semibold text-slate-400">{c.timeline}</h3>
          <Timeline result={sim.result} servers={servers.map((srv) => srv.idents.join(" / "))} labels={{ arr: c.arrQueue, dep: c.depQueue, min: c.minUnit }} />
        </div>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-slate-400">{c.disclaimer}</p>
    </section>
  );
}

const INPUT =
  "w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100 outline-none focus:border-sky-500";

function Slider({ label, value, unit, color, onChange }: { label: string; value: number; unit: string; color: string; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between text-xs text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: color }} />
          {label}
        </span>
        <span className="font-mono text-slate-200">{value}{unit}</span>
      </span>
      <input type="range" min={0} max={90} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-sky-400" />
    </label>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-950/60 px-3 py-2">
      <dt className="text-[11px] text-slate-400">{label}</dt>
      <dd className="font-mono font-semibold text-slate-100">{value}</dd>
    </div>
  );
}

const TIMELINE_MIN = 30;

/** Runway use in the first 30 minutes of the busiest hour: one row per runway. */
function Timeline({ result, servers, labels }: { result: ScheduledFlight[]; servers: string[]; labels: { arr: string; dep: string; min: string } }) {
  const start = 3600; // second hour: past the empty-airport start-up
  const end = start + TIMELINE_MIN * 60;
  const W = 600;
  const rowH = 34;
  const left = 90;
  const H = servers.length * rowH + 26;
  // Rounded so server and client render identical attributes (no hydration mismatch).
  const px = (t: number) => Math.round((left + ((t - start) / (end - start)) * (W - left - 10)) * 100) / 100;

  return (
    <figure>
      <figcaption className="mb-2 flex gap-4 text-xs text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-1 rounded-sm" style={{ background: ARR_COLOR }} />
          {labels.arr}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-1 rounded-sm" style={{ background: DEP_COLOR }} />
          {labels.dep}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Runway timeline">
        {servers.map((name, i) => (
          <g key={name}>
            <line x1={left} x2={W - 10} y1={i * rowH + rowH / 2} y2={i * rowH + rowH / 2} stroke="#1e293b" />
            <text x={left - 8} y={i * rowH + rowH / 2 + 4} textAnchor="end" fontSize={12} fill="#cbd5e1" fontFamily="monospace">
              {name}
            </text>
          </g>
        ))}
        {result
          .filter((f) => f.actual >= start && f.actual < end)
          .map((f) => (
            <rect
              key={`${f.kind}-${f.id}`}
              x={px(f.actual) - 2}
              y={f.server * rowH + 7}
              width={4}
              height={rowH - 14}
              rx={2}
              fill={f.kind === "arr" ? ARR_COLOR : DEP_COLOR}
            >
              <title>
                {`${f.kind === "arr" ? labels.arr : labels.dep} · ${f.cat} · +${Math.round((f.actual - f.requested) / 60)} ${labels.min}`}
              </title>
            </rect>
          ))}
        {[0, 10, 20, 30].map((m) => (
          <text key={m} x={px(start + m * 60)} y={H - 6} textAnchor={m === 30 ? "end" : "middle"} fontSize={11} fill="#64748b">
            {`${60 + m} ${labels.min}`}
          </text>
        ))}
      </svg>
    </figure>
  );
}
