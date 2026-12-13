"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useI18n } from "@/i18n/I18nProvider";
import { AIRCRAFT_TYPES, getAircraftType } from "@/lib/aircraft";
import { ftToM } from "@/lib/geo";
import {
  RUNWAY_CONDITIONS,
  landingPerformance,
  maxTakeoffMass,
  takeoffPerformance,
  type Conditions,
  type PerformanceResult,
  type RunwayCondition,
  type Verdict,
} from "@/lib/performance";
import type { Airport, Metar, Runway, RunwayEnd } from "@/lib/types";
import { windComponents } from "@/lib/wind";
import { performanceQuery, shareUrl, type PerformanceScenario } from "@/lib/scenario";
import { CopyLinkButton } from "./CopyLinkButton";

type Mode = "takeoff" | "landing";
type Field = "oat" | "qnh" | "windDir" | "windSpeed";

/** Pre-selection when the calculator is opened for a specific aircraft. */
export interface PerformanceRequest {
  typeCode: string;
  mode: "takeoff" | "landing";
  endIdent: string | null;
  /** Callsign and ADS-B type, shown as the source. */
  callsign: string;
  adsbType: string;
}

interface Props {
  airport: Airport;
  metar: Metar | null;
  recommendedIdent: string | null;
  request?: PerformanceRequest | null;
  /** Inputs from a shared link (used when there is no aircraft request). */
  scenario?: PerformanceScenario | null;
}

interface EndInfo {
  runway: Runway;
  end: RunwayEnd;
  /** Opposite end: where the aircraft rolls towards. */
  far: RunwayEnd;
}

const VERDICT_STYLE: Record<Verdict, string> = {
  ok: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  marginal: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  insufficient: "bg-rose-500/15 text-rose-300 border-rose-500/30",
};
const VERDICT_BAR: Record<Verdict, string> = {
  ok: "bg-emerald-400",
  marginal: "bg-amber-400",
  insufficient: "bg-rose-400",
};

function endsOf(airport: Airport): EndInfo[] {
  return airport.runways.flatMap((runway) => [
    { runway, end: runway.ends[0], far: runway.ends[1] },
    { runway, end: runway.ends[1], far: runway.ends[0] },
  ]);
}

export function PerformancePanel({ airport, metar, recommendedIdent, request = null, scenario = null }: Props) {
  const { t, format, locale, units } = useI18n();
  const p = t.performance;
  const ends = useMemo(() => endsOf(airport), [airport]);

  // The dashboard remounts this panel (new key) for each request or shared
  // link, so they only need to seed the initial state.
  const shared = request ? null : scenario;
  const initialType = getAircraftType(request?.typeCode ?? shared?.type ?? "") ?? AIRCRAFT_TYPES[0];
  const initialMode: Mode = request?.mode ?? shared?.mode ?? "takeoff";
  const [mode, setMode] = useState<Mode>(initialMode);
  const [typeCode, setTypeCode] = useState(initialType.code);
  const [massKg, setMassKg] = useState(
    shared?.massKg ?? (initialMode === "landing" ? Math.round(initialType.mlw * 0.9) : initialType.mtow),
  );
  const sharedEnd = ends.find((e) => e.end.ident === shared?.rwy)?.end.ident ?? null;
  const [endIdent, setEndIdent] = useState<string | null>(request?.endIdent ?? sharedEnd);
  const [condition, setCondition] = useState<RunwayCondition>(shared?.condition ?? "dry");
  const [overrides, setOverrides] = useState<Partial<Record<Field, string>>>(() => {
    const o: Partial<Record<Field, string>> = {};
    if (shared?.oatC !== undefined) o.oat = String(shared.oatC);
    if (shared?.qnhHpa !== undefined) o.qnh = String(shared.qnhHpa);
    if (shared?.windDir !== undefined) o.windDir = String(shared.windDir);
    if (shared?.windSpeedKt !== undefined) o.windSpeed = String(shared.windSpeedKt);
    return o;
  });

  const ac = getAircraftType(typeCode) ?? AIRCRAFT_TYPES[0];
  const maxMass = mode === "takeoff" ? ac.mtow : ac.mlw;
  const mass = Math.min(Math.max(massKg, ac.oew), maxMass);

  const selected = ends.find((e) => e.end.ident === (endIdent ?? recommendedIdent)) ?? ends[0];

  // Weather inputs default to the latest METAR; the user can override them.
  const defaults: Record<Field, number> = {
    oat: metar?.tempC ?? 15,
    qnh: Math.round(metar?.altimeterHpa ?? 1013),
    windDir: metar?.windDir ?? 0,
    windSpeed: metar?.windDir === null ? 0 : (metar?.windSpeedKt ?? 0),
  };
  const value = (f: Field) => overrides[f] ?? String(defaults[f]);
  const num = (f: Field) => {
    const n = parseFloat(value(f));
    return Number.isFinite(n) ? n : defaults[f];
  };
  const setField = (f: Field, v: string) => setOverrides((o) => ({ ...o, [f]: v }));

  const changeType = (code: string) => {
    const next = getAircraftType(code) ?? AIRCRAFT_TYPES[0];
    setTypeCode(next.code);
    setMassKg(mode === "takeoff" ? next.mtow : Math.round(next.mlw * 0.9));
  };
  const changeMode = (next: Mode) => {
    setMode(next);
    setMassKg(next === "takeoff" ? ac.mtow : Math.round(ac.mlw * 0.9));
  };

  const oat = num("oat");
  const qnh = num("qnh");
  const windDir = num("windDir");
  const windSpeed = num("windSpeed");

  const evaluate = (info: EndInfo) => {
    const elevation = info.end.elevationFt ?? airport.elevationFt ?? 0;
    const lengthM = ftToM(info.runway.lengthFt);
    const farElevation = info.far.elevationFt ?? elevation;
    // Clamped: larger values are almost always elevation data errors.
    const slopePct = lengthM > 0 ? clamp((ftToM(farElevation - elevation) / lengthM) * 100, -2, 2) : 0;
    const headwindKt = windComponents(windDir, windSpeed, info.end.headingTrue).headwind;
    const c: Conditions = { elevationFt: elevation, qnhHpa: qnh, oatC: oat, headwindKt, slopePct, condition };
    const availableM =
      mode === "takeoff" ? lengthM : Math.max(0, lengthM - ftToM(info.end.displacedThresholdFt));
    const result =
      mode === "takeoff"
        ? takeoffPerformance(ac, mass, c, availableM)
        : landingPerformance(ac, mass, c, availableM);
    return { c, result, availableM };
  };

  const main = evaluate(selected);
  const maxTow = mode === "takeoff" ? maxTakeoffMass(ac, main.c, main.availableM) : null;
  const all = ends.map((info) => ({ info, ...evaluate(info) }));

  // Distances are computed in metres; shown in the chosen length unit.
  const m = (n: number) => (units.length === "m" ? `${Math.round(n).toLocaleString(locale)} m` : `${Math.round(n / 0.3048).toLocaleString(locale)} ft`);
  const ft = (n: number) => `${Math.round(n).toLocaleString(locale)} ft`;
  const kg = (n: number) => `${Math.round(n).toLocaleString(locale)} kg`;

  const link = () =>
    shareUrl(
      performanceQuery({
        mode,
        type: ac.code,
        massKg: mass,
        rwy: selected.end.ident,
        condition,
        oatC: oat,
        qnhHpa: qnh,
        windDir,
        windSpeedKt: windSpeed,
      }),
      "performance",
    );

  return (
    <section id="performance" className="scroll-mt-20 rounded-2xl border border-slate-800 bg-slate-900/60 p-5" data-testid="performance-panel">
      {request && (
        <p className="mb-4 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
          ✈ {format(p.fromTraffic, { callsign: request.callsign, adsb: request.adsbType, model: ac.name })}
        </p>
      )}
      {shared && (
        <p className="mb-4 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
          🔗 {t.share.fromLink}
        </p>
      )}
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">{p.title}</h2>
          <p className="mt-1 text-xs text-slate-400">{p.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <CopyLinkButton getUrl={link} />
        <div className="flex rounded-lg border border-slate-700 p-0.5 text-sm" role="tablist">
          {(["takeoff", "landing"] as const).map((md) => (
            <button
              key={md}
              role="tab"
              aria-selected={mode === md}
              onClick={() => changeMode(md)}
              className={`rounded-md px-3 py-1.5 font-medium transition ${
                mode === md ? "bg-sky-500/20 text-sky-300" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {p.mode[md]}
            </button>
          ))}
        </div>
        </div>
      </header>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* Inputs */}
        <div className="grid grid-cols-2 gap-3 text-sm">
          <Labeled label={p.aircraft} wide>
            <select value={ac.code} onChange={(e) => changeType(e.target.value)} className={INPUT}>
              {AIRCRAFT_TYPES.map((type) => (
                <option key={type.code} value={type.code}>
                  {type.name} ({type.code})
                </option>
              ))}
            </select>
          </Labeled>

          <Labeled label={`${mode === "takeoff" ? p.towMass : p.landingMass}: ${kg(mass)}`} wide>
            <input
              type="range"
              // Snap the start to a multiple of the step so round masses (e.g. 60 000 kg) are reachable.
              min={Math.ceil(ac.oew / 100) * 100}
              max={maxMass}
              step={100}
              value={mass}
              onChange={(e) => setMassKg(Number(e.target.value))}
              className="w-full accent-sky-400"
            />
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>OEW {kg(ac.oew)}</span>
              <span>
                {mode === "takeoff" ? "MTOW" : "MLW"} {kg(maxMass)}
              </span>
            </div>
          </Labeled>

          <Labeled label={p.runwayEnd}>
            <select value={selected.end.ident} onChange={(e) => setEndIdent(e.target.value)} className={INPUT}>
              {ends.map((e) => (
                <option key={`${e.runway.id}-${e.end.ident}`} value={e.end.ident}>
                  {e.end.ident}
                  {e.end.ident === recommendedIdent ? ` · ${t.runways.recommended}` : ""}
                </option>
              ))}
            </select>
          </Labeled>

          <Labeled label={p.condition}>
            <select value={condition} onChange={(e) => setCondition(e.target.value as RunwayCondition)} className={INPUT}>
              {RUNWAY_CONDITIONS.map((c) => (
                <option key={c} value={c}>
                  {p.conditions[c]}
                </option>
              ))}
            </select>
          </Labeled>

          <NumberField label={p.oat} unit="°C" value={value("oat")} onChange={(v) => setField("oat", v)} />
          <NumberField label="QNH" unit="hPa" value={value("qnh")} onChange={(v) => setField("qnh", v)} />
          <NumberField label={p.windDir} unit="°" value={value("windDir")} onChange={(v) => setField("windDir", v)} />
          <NumberField label={p.windSpeed} unit="kt" value={value("windSpeed")} onChange={(v) => setField("windSpeed", v)} />

          <div className="col-span-2 flex items-center justify-between text-xs text-slate-400">
            <span>{metar ? p.fromMetar : p.isaDefaults}</span>
            {Object.keys(overrides).length > 0 && (
              <button onClick={() => setOverrides({})} className="text-sky-400 hover:text-sky-300">
                {p.reset}
              </button>
            )}
          </div>
        </div>

        {/* Result */}
        <div className="flex flex-col gap-4">
          <ResultCard
            result={main.result}
            label={mode === "takeoff" ? p.todr : p.ldr}
            availableLabel={mode === "takeoff" ? p.tora : p.lda}
            endIdent={selected.end.ident}
            m={m}
          />

          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            {Object.entries(main.result.speeds).map(([k, v]) => (
              <Stat key={k} label={`${k.toUpperCase()} (IAS)`} value={`${v} kt`} />
            ))}
            <Stat label={p.densityAltitude} value={ft(main.result.atmosphere.densityAltitudeFt)} />
            <Stat label={p.pressureAltitude} value={ft(main.result.atmosphere.pressureAltitudeFt)} />
            <Stat
              label={main.c.headwindKt >= 0 ? t.runways.headwind : t.runways.tailwind}
              value={`${Math.abs(Math.round(main.c.headwindKt))} kt`}
            />
            <Stat label={p.slope} value={`${main.c.slopePct >= 0 ? "+" : ""}${main.c.slopePct.toFixed(2)} %`} />
            {mode === "takeoff" && (
              <Stat label={p.maxTow} value={maxTow === null ? "–" : kg(maxTow)} />
            )}
          </dl>

          <div className="-mx-5 overflow-x-auto px-5">
            <table className="w-full min-w-[420px] text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-left text-xs text-slate-400">
                  <th className="py-2 pr-3 font-medium">{t.runways.end}</th>
                  <th className="py-2 pr-3 font-medium">{p.required}</th>
                  <th className="py-2 pr-3 font-medium">{p.available}</th>
                  <th className="py-2 font-medium">{p.result}</th>
                </tr>
              </thead>
              <tbody>
                {all.map(({ info, result }) => (
                  <tr
                    key={`${info.runway.id}-${info.end.ident}`}
                    onClick={() => setEndIdent(info.end.ident)}
                    className={`cursor-pointer border-b border-slate-800/60 hover:bg-slate-800/40 ${
                      info.end.ident === selected.end.ident ? "bg-sky-500/5" : ""
                    }`}
                  >
                    <td className="py-2 pr-3 font-mono font-bold text-slate-100">{info.end.ident}</td>
                    <td className="py-2 pr-3 text-slate-300">{Number.isFinite(result.requiredM) ? m(result.requiredM) : "–"}</td>
                    <td className="py-2 pr-3 text-slate-300">{m(result.availableM)}</td>
                    <td className="py-2">
                      <span className={`rounded border px-1.5 py-0.5 text-[11px] font-bold uppercase ${VERDICT_STYLE[result.verdict]}`}>
                        {p.verdict[result.verdict]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-slate-400">
        {format(p.disclaimer, { ref: `${ac.refTakeoffFieldLength.toLocaleString(locale)} m / ${ac.refLandingFieldLength.toLocaleString(locale)} m` })}
      </p>
    </section>
  );
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

const INPUT =
  "w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100 outline-none focus:border-sky-500";

function Labeled({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`flex flex-col gap-1 ${wide ? "col-span-2" : ""}`}>
      <span className="text-xs text-slate-400">{label}</span>
      {children}
    </label>
  );
}

function NumberField({
  label,
  unit,
  value,
  onChange,
}: {
  label: string;
  unit: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <Labeled label={label}>
      <div className="relative">
        <input
          type="number"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`${INPUT} pr-10`}
        />
        <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-slate-400">
          {unit}
        </span>
      </div>
    </Labeled>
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

function ResultCard({
  result,
  label,
  availableLabel,
  endIdent,
  m,
}: {
  result: PerformanceResult;
  label: string;
  availableLabel: string;
  endIdent: string;
  m: (n: number) => string;
}) {
  const { t } = useI18n();
  const p = t.performance;
  const finite = Number.isFinite(result.requiredM);
  const scale = Math.max(result.availableM, finite ? result.requiredM : 0) || 1;
  const requiredPct = finite ? Math.min(100, (result.requiredM / scale) * 100) : 100;
  const availablePct = (result.availableM / scale) * 100;

  return (
    <div className={`rounded-xl border p-4 ${VERDICT_STYLE[result.verdict]}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-wider opacity-80">
            {label} · {endIdent}
          </div>
          <div className="font-mono text-3xl font-black">{finite ? m(result.requiredM) : "–"}</div>
        </div>
        <div className="text-right">
          <div className="text-lg font-black uppercase">{p.verdict[result.verdict]}</div>
          {finite && (
            <div className="text-xs opacity-80">
              {p.margin}: {result.margin >= 0 ? "+" : ""}
              {Math.round(result.margin * 100)} %
            </div>
          )}
        </div>
      </div>
      <div className="mt-4 space-y-1.5 text-xs text-slate-300">
        <Bar pct={requiredPct} className={VERDICT_BAR[result.verdict]} label={`${p.required}: ${finite ? m(result.requiredM) : "–"}`} />
        <Bar pct={availablePct} className="bg-slate-500" label={`${availableLabel}: ${m(result.availableM)}`} />
      </div>
    </div>
  );
}

function Bar({ pct, className, label }: { pct: number; className: string; label: string }) {
  return (
    <div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div className={`h-full rounded-full ${className}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-0.5">{label}</div>
    </div>
  );
}
