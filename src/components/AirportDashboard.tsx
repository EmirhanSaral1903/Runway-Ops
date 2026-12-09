"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useI18n } from "@/i18n/I18nProvider";
import type { Airport, Metar } from "@/lib/types";
import { recommendRunway } from "@/lib/wind";
import {
  classifyAircraft,
  currentPosition,
  observeRunwayUse,
  type AircraftStatus,
  type TrafficSnapshot,
} from "@/lib/traffic";
import { ftToM } from "@/lib/geo";
import { RunwayDiagram } from "./RunwayDiagram";
import { RunwayTable } from "./RunwayTable";
import { WeatherCard } from "./WeatherCard";
import { TrafficPanel } from "./TrafficPanel";
import { PerformancePanel } from "./PerformancePanel";
import { CapacityPanel } from "./CapacityPanel";
import { ForecastPanel } from "./ForecastPanel";
import type { MapTraffic } from "./AirportMap";

// MapLibre touches `window`, so only load it in the browser.
const AirportMap = dynamic(() => import("./AirportMap").then((m) => m.AirportMap), {
  ssr: false,
  loading: () => <div className="h-full min-h-[360px] w-full animate-pulse bg-slate-900" />,
});

const REFRESH_MS = 5 * 60 * 1000;
const TRAFFIC_REFRESH_MS = 15 * 1000;
const TRAFFIC_RETRY_MS = 4 * 1000;

/** Poll live ADS-B traffic while the tab is visible. */
function useTraffic(icao: string) {
  const [data, setData] = useState<{ snapshot: TrafficSnapshot; receivedAt: number } | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    let hasData = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      clearTimeout(retry);
      try {
        const res = await fetch(`/api/traffic/${icao}`);
        if (!res.ok) throw new Error(String(res.status));
        const snapshot = (await res.json()) as TrafficSnapshot;
        if (cancelled) return;
        hasData = true;
        setData({ snapshot, receivedAt: Date.now() });
        setState("ready");
      } catch {
        if (cancelled) return;
        setState("error");
        // Nothing on screen yet: retry soon rather than waiting a full poll.
        if (!hasData) retry = setTimeout(load, TRAFFIC_RETRY_MS);
      }
    };
    load();
    const id = setInterval(load, TRAFFIC_REFRESH_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      clearInterval(id);
      clearTimeout(retry);
      document.removeEventListener("visibilitychange", load);
    };
  }, [icao]);

  return { ...data, state };
}

export function AirportDashboard({ airport }: { airport: Airport }) {
  const { t, format, locale } = useI18n();
  const [metar, setMetar] = useState<Metar | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  const load = useCallback(async () => {
    setState("loading");
    try {
      const res = await fetch(`/api/metar/${airport.icao}`);
      if (!res.ok) throw new Error(String(res.status));
      const json = (await res.json()) as { metar: Metar | null };
      setMetar(json.metar);
      setState("ready");
    } catch {
      setState("error");
    }
  }, [airport.icao]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  const hasWind = metar !== null;
  const analysis = useMemo(
    () =>
      recommendRunway(
        airport.runways,
        metar?.windDir ?? null,
        metar?.windSpeedKt ?? 0,
        metar?.windGustKt ?? null,
      ),
    [airport.runways, metar],
  );
  const bestIdent = hasWind ? (analysis.best?.end.ident ?? null) : null;
  const activeIdents = useMemo(
    () => (hasWind ? analysis.active.map((a) => a.end.ident) : []),
    [hasWind, analysis.active],
  );

  const traffic = useTraffic(airport.icao);
  const statuses = useMemo(() => {
    const map: Record<string, AircraftStatus> = {};
    // Classify where the aircraft is now, not where its (possibly stale)
    // last position report put it — matches what the map draws.
    for (const ac of traffic.snapshot?.aircraft ?? []) map[ac.id] = classifyAircraft(currentPosition(ac), airport);
    return map;
  }, [traffic.snapshot, airport]);
  const observation = useMemo(
    () => (traffic.snapshot ? observeRunwayUse(Object.values(statuses), activeIdents) : null),
    [traffic.snapshot, statuses, activeIdents],
  );
  const mapTraffic = useMemo<MapTraffic | null>(
    () =>
      traffic.snapshot && traffic.receivedAt
        ? { snapshot: traffic.snapshot, statuses, receivedAt: traffic.receivedAt }
        : null,
    [traffic.snapshot, traffic.receivedAt, statuses],
  );

  const elevation =
    airport.elevationFt !== null
      ? `${airport.elevationFt.toLocaleString(locale)} ft (${Math.round(ftToM(airport.elevationFt)).toLocaleString(locale)} m)`
      : "–";

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6">
      <Link href="/" className="text-sm text-slate-500 transition hover:text-sky-400">
        ← {t.airport.back}
      </Link>

      <header className="mt-3 mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-baseline gap-3">
            <h1 className="font-mono text-4xl font-black text-white">{airport.icao}</h1>
            {airport.iata && <span className="font-mono text-xl text-slate-500">{airport.iata}</span>}
          </div>
          <p className="mt-1 text-lg text-slate-300">{airport.name}</p>
          <p className="text-sm text-slate-500">
            {[airport.city, airport.country].filter(Boolean).join(", ")} · {t.airport.type[airport.type]}
          </p>
        </div>
        <dl className="flex gap-6 text-sm">
          <div>
            <dt className="text-xs text-slate-500">{t.airport.elevation}</dt>
            <dd className="font-medium text-slate-200">{elevation}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">{t.airport.runways}</dt>
            <dd className="font-medium text-slate-200">{airport.runways.length}</dd>
          </div>
        </dl>
      </header>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="overflow-hidden rounded-2xl border border-slate-800 lg:col-span-2">
          <h2 className="sr-only">{t.map.title}</h2>
          <div className="h-[420px] lg:h-full">
            <AirportMap airport={airport} activeEnds={activeIdents} traffic={mapTraffic} />
          </div>
        </section>

        <div className="flex flex-col gap-5">
          <WeatherCard metar={metar} state={state} onRefresh={load} />
          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-slate-400">{t.map.diagram}</h2>
            <RunwayDiagram
              airport={airport}
              activeEnds={activeIdents}
              windDir={metar?.windDir ?? null}
              windSpeed={metar?.windSpeedKt ?? 0}
              windLabel={
                metar?.windDir !== null && metar?.windDir !== undefined
                  ? format(t.map.windFrom, { dir: metar.windDir })
                  : undefined
              }
            />
          </section>
        </div>

        <div className="lg:col-span-3">
          <TrafficPanel
            airport={airport}
            snapshot={traffic.snapshot ?? null}
            statuses={statuses}
            observation={observation}
            state={traffic.state}
          />
        </div>

        <div className="lg:col-span-3">
          <RunwayTable
            ranked={analysis.ranked}
            bestIdent={bestIdent}
            activeIdents={activeIdents}
            calm={analysis.calm}
            hasWind={hasWind}
          />
        </div>

        <div className="lg:col-span-3">
          <ForecastPanel airport={airport} activeIdents={activeIdents} />
        </div>

        <div className="lg:col-span-3">
          <PerformancePanel airport={airport} metar={metar} recommendedIdent={bestIdent} />
        </div>

        <div className="lg:col-span-3">
          <CapacityPanel
            airport={airport}
            activeIdents={activeIdents}
            headwindKt={hasWind && analysis.best ? analysis.best.steady.headwind : 0}
          />
        </div>
      </div>
    </div>
  );
}
