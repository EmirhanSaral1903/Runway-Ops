"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useI18n } from "@/i18n/I18nProvider";
import type { Airport, Metar } from "@/lib/types";
import { recommendRunway } from "@/lib/wind";
import {
  classifyAircraft,
  currentPosition,
  estimateArrivalRate,
  estimateDepartureRate,
  observeRunwayUse,
  type AircraftStatus,
  type TrafficSnapshot,
} from "@/lib/traffic";
import { RunwayDiagram } from "./RunwayDiagram";
import { RunwayTable } from "./RunwayTable";
import { WeatherCard } from "./WeatherCard";
import { TrafficPanel } from "./TrafficPanel";
import { ArrivalSequence } from "./ArrivalSequence";
import { arrivalSequence } from "@/lib/sequence";
import { DEMO_INFO, isDemoAirport } from "@/lib/demo";
import { PerformancePanel, type PerformanceRequest } from "./PerformancePanel";
import { matchAircraftType } from "@/lib/aircraft";
import { parseScenario } from "@/lib/scenario";
import { detectGoAround, type GoAround, type TrackSample } from "@/lib/goaround";
import { CapacityPanel } from "./CapacityPanel";
import { ForecastPanel } from "./ForecastPanel";
import { HistoryPanel } from "./HistoryPanel";
import { MapPreview } from "./MapPreview";
import type { MapTraffic } from "./AirportMap";

// MapLibre touches `window`, so only load it in the browser.
/**
 * MapLibre is the heaviest part of the page (~1 MB of JS plus WebGL setup), so
 * it is loaded once the browser is idle, after the panels are interactive.
 */
function whenIdle(): Promise<void> {
  return new Promise((resolve) => {
    if ("requestIdleCallback" in window) requestIdleCallback(() => resolve(), { timeout: 2000 });
    else setTimeout(resolve, 200);
  });
}

const AirportMap = dynamic(() => whenIdle().then(() => import("./AirportMap")).then((m) => m.AirportMap), {
  ssr: false,
  loading: () => <div className="h-full min-h-[360px] w-full animate-pulse bg-slate-900" />,
});

const REFRESH_MS = 5 * 60 * 1000;
const TRAFFIC_REFRESH_MS = 15 * 1000;
const TRAFFIC_RETRY_MS = 4 * 1000;

/** How long departures stay in the log used for the live demand estimate. */
const DEPARTURE_LOG_MS = 30 * 60 * 1000;
/** How long each aircraft's track is kept for go-around detection. */
const TRACK_MS = 10 * 60 * 1000;
/** How long detected go-arounds stay listed. */
const GO_AROUND_LOG_MS = 60 * 60 * 1000;

/** How far ahead the arrival sequence looks, minutes. */
const SEQUENCE_WINDOW_MIN = 15;

interface TrafficData {
  snapshot: TrafficSnapshot;
  receivedAt: number;
  /** When each departing aircraft was first seen (ms). */
  departures: Map<string, number>;
  /** When polling first succeeded (ms). */
  since: number;
  /** Recent samples per aircraft, oldest first. */
  tracks: Map<string, TrackSample[]>;
  /** Go-arounds detected in the last hour, newest first. */
  goArounds: GoAround[];
}

/** Poll live ADS-B traffic while the tab is visible. */
function useTraffic(airport: Airport, demo: boolean) {
  const icao = airport.icao;
  const [data, setData] = useState<TrafficData | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    let hasData = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      clearTimeout(retry);
      try {
        const res = await fetch(demo ? `/api/demo/${icao}/traffic` : `/api/traffic/${icao}`);
        if (!res.ok) throw new Error(String(res.status));
        const snapshot = (await res.json()) as TrafficSnapshot;
        if (cancelled) return;
        hasData = true;
        const now = Date.now();
        setData((prev) => {
          const departures = new Map(
            [...(prev?.departures ?? [])].filter(([, t]) => now - t <= DEPARTURE_LOG_MS),
          );
          const tracks = new Map<string, TrackSample[]>();
          let goArounds = (prev?.goArounds ?? []).filter((g) => now - g.time <= GO_AROUND_LOG_MS);
          const elevation = airport.elevationFt ?? 0;
          for (const ac of snapshot.aircraft) {
            const status = classifyAircraft(currentPosition(ac), airport);
            if (!departures.has(ac.id) && status.kind === "departure") departures.set(ac.id, now);
            const track = [
              ...(prev?.tracks.get(ac.id) ?? []).filter((t) => now - t.time <= TRACK_MS),
              {
                time: now,
                status,
                aglFt: ac.onGround ? 0 : ac.altitudeFt !== null ? ac.altitudeFt - elevation : null,
                verticalRateFpm: ac.verticalRateFpm,
                onGround: ac.onGround,
              },
            ];
            tracks.set(ac.id, track);
            const ga = detectGoAround(ac.id, ac.callsign ?? ac.id.toUpperCase(), track);
            // One entry per approach: skip if this aircraft was already listed recently.
            if (ga && !goArounds.some((g) => g.id === ga.id && ga.time - g.time < TRACK_MS)) {
              goArounds = [ga, ...goArounds];
            }
          }
          return { snapshot, receivedAt: now, departures, since: prev?.since ?? now, tracks, goArounds };
        });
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
  }, [icao, airport, demo]);

  return { ...data, state };
}

const noSubscribe = () => () => {};

/**
 * The page query string, read on the client only. The airport pages are
 * prerendered without it (useSearchParams would opt the whole dashboard out
 * of prerendering), so the server snapshot is empty and the panels that use
 * it are remounted with the shared inputs right after hydration.
 */
function useLocationSearch() {
  return useSyncExternalStore(noSubscribe, () => window.location.search, () => "");
}

const PHONE_QUERY = "(max-width: 767px)";
const subscribePhone = (cb: () => void) => {
  const mq = window.matchMedia(PHONE_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

/**
 * "phone" / "large" on the client, "unknown" while hydrating. Phones get a
 * light SVG preview instead of the WebGL map until it is requested, which
 * keeps MapLibre (~1 MB of JS plus WebGL work) off slow devices.
 */
function useScreenClass() {
  return useSyncExternalStore(
    subscribePhone,
    () => (window.matchMedia(PHONE_QUERY).matches ? "phone" : "large"),
    () => "unknown" as const,
  );
}

export function AirportDashboard({ airport }: { airport: Airport }) {
  const { t, format, len, spd } = useI18n();
  const search = useLocationSearch();
  const screen = useScreenClass();
  const [mapRequested, setMapRequested] = useState(false);
  // MapLibre (~1 MB of code plus WebGL work) is the heaviest part of the page.
  // It starts as a light SVG preview: on phones it loads when asked for; on
  // larger screens on the first sign of a user (pointer, key, scroll or touch),
  // which in practice is almost immediately.
  useEffect(() => {
    if (screen !== "large" || mapRequested) return;
    const events = ["pointermove", "pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;
    const load = () => setMapRequested(true);
    events.forEach((e) => window.addEventListener(e, load, { once: true, passive: true }));
    return () => events.forEach((e) => window.removeEventListener(e, load));
  }, [screen, mapRequested]);
  const scenario = useMemo(() => parseScenario(search), [search]);
  // Recorded traffic and weather instead of live data (?demo=1).
  const demo = isDemoAirport(airport.icao) && new URLSearchParams(search).get("demo") === "1";
  // The hash (#performance / #capacity) is applied before the dashboard has
  // rendered on the client, so scroll to the shared panel once it is there.
  // Panels above it (forecast, traffic) load later and push it down, so keep
  // it in place while the layout settles, until the user scrolls themselves.
  useEffect(() => {
    const el = document.getElementById(window.location.hash.slice(1));
    if (!search || !el) return;
    el.scrollIntoView();
    const observer = new ResizeObserver(() => el.scrollIntoView());
    observer.observe(document.body);
    const stop = () => observer.disconnect();
    const events = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
    events.forEach((e) => window.addEventListener(e, stop, { once: true, passive: true }));
    const timer = setTimeout(stop, 8000);
    return () => {
      stop();
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, stop));
    };
  }, [search]);
  const [metar, setMetar] = useState<Metar | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  const load = useCallback(async () => {
    setState("loading");
    try {
      const res = await fetch(demo ? `/api/demo/${airport.icao}/metar` : `/api/metar/${airport.icao}`);
      if (!res.ok) throw new Error(String(res.status));
      const json = (await res.json()) as { metar: Metar | null };
      setMetar(json.metar);
      setState("ready");
    } catch {
      setState("error");
    }
  }, [airport.icao, demo]);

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
  const capacityWind = useMemo(
    () => (metar ? { dir: metar.windDir, speedKt: metar.windSpeedKt, gustKt: metar.windGustKt } : null),
    [metar],
  );
  const activeIdents = useMemo(
    () => (hasWind ? analysis.active.map((a) => a.end.ident) : []),
    [hasWind, analysis.active],
  );

  const traffic = useTraffic(airport, demo);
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

  // Live demand estimated from ADS-B, offered to the capacity simulation.
  const liveDemand = useMemo(() => {
    if (!traffic.snapshot || !traffic.receivedAt || !traffic.departures || !traffic.since) return null;
    const current = traffic.snapshot.aircraft.map(currentPosition);
    return {
      arrivals: Math.round(estimateArrivalRate(current, statuses, airport)),
      departures: Math.round(estimateDepartureRate(traffic.departures, traffic.receivedAt, traffic.since)),
      observedMin: Math.round((traffic.receivedAt - traffic.since) / 60_000),
    };
  }, [traffic.snapshot, traffic.receivedAt, traffic.departures, traffic.since, statuses, airport]);

  // Inbound aircraft in estimated landing order.
  const sequence = useMemo(
    () => (traffic.snapshot ? arrivalSequence(traffic.snapshot.aircraft.map(currentPosition), statuses, airport, SEQUENCE_WINDOW_MIN) : null),
    [traffic.snapshot, statuses, airport],
  );

  // Clicking an aircraft opens the performance calculator for it.
  const [perf, setPerf] = useState<{ key: number; request: PerformanceRequest } | null>(null);
  const aircraftById = useMemo(
    () => new Map((traffic.snapshot?.aircraft ?? []).map((ac) => [ac.id, ac])),
    [traffic.snapshot],
  );
  const selectAircraft = useCallback(
    (id: string) => {
      const ac = aircraftById.get(id);
      const model = matchAircraftType(ac?.type ?? null);
      if (!ac || !model) return;
      const status = statuses[id];
      // Arrivals and anything airborne nearby → landing; on the ground or departing → take-off.
      const landing = status?.kind === "arrival" || (status?.kind === "airborne" && !ac.onGround);
      const endIdent = status && "runwayEnd" in status ? status.runwayEnd : null;
      setPerf((prev) => ({
        key: (prev?.key ?? 0) + 1,
        request: {
          typeCode: model.code,
          mode: landing ? "landing" : "takeoff",
          endIdent,
          callsign: ac.callsign ?? ac.id.toUpperCase(),
          adsbType: ac.type ?? "?",
        },
      }));
      requestAnimationFrame(() => document.getElementById("performance")?.scrollIntoView({ behavior: "smooth" }));
    },
    [aircraftById, statuses],
  );
  const mapSelect = useMemo(() => ({ label: t.performance.calculate, onSelect: selectAircraft }), [t, selectAircraft]);

  const elevation = airport.elevationFt !== null ? len(airport.elevationFt, true) : "–";

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6">
      <Link href="/" className="text-sm text-slate-400 transition hover:text-sky-400">
        ← {t.airport.back}
      </Link>

      <header className="mt-3 mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-baseline gap-3">
            <h1 className="font-mono text-4xl font-black text-white">{airport.icao}</h1>
            {airport.iata && <span className="font-mono text-xl text-slate-400">{airport.iata}</span>}
          </div>
          <p className="mt-1 text-lg text-slate-300">{airport.name}</p>
          <p className="text-sm text-slate-400">
            {[airport.city, airport.country].filter(Boolean).join(", ")} · {t.airport.type[airport.type]}
          </p>
        </div>
        <div className="flex items-end gap-6">
          <dl className="flex gap-6 text-sm">
            <div>
              <dt className="text-xs text-slate-400">{t.airport.elevation}</dt>
              <dd className="font-medium text-slate-200">{elevation}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">{t.airport.runways}</dt>
              <dd className="font-medium text-slate-200">{airport.runways.length}</dd>
            </div>
          </dl>
          <div>
            <Link
              href={`/compare?a=${airport.icao}`}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 transition hover:border-sky-500 hover:text-sky-300"
            >
              ⇄ {t.compare.open}
            </Link>
          </div>
        </div>
      </header>

      {demo && <DemoBanner icao={airport.icao} name={airport.name} />}
      {!demo && isDemoAirport(airport.icao) && (
        <p className="-mt-3 mb-5 text-sm">
          {/* A full load, so the dashboard starts over with the recorded data. */}
          <a href={`/airport/${airport.icao}?demo=1`} className="text-sky-300 underline-offset-2 hover:underline" data-testid="demo-enter">
            {t.demo.enter}
          </a>
        </p>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="flex flex-col overflow-hidden rounded-2xl border border-slate-800 lg:col-span-2">
          <h2 className="sr-only">{t.map.title}</h2>
          <div className="h-[420px] lg:h-auto lg:min-h-[420px] lg:flex-1">
            {screen === "unknown" ? (
              <div className="h-full min-h-[360px] w-full animate-pulse bg-slate-900" />
            ) : !mapRequested ? (
              <MapPreview
                airport={airport}
                activeEnds={activeIdents}
                traffic={mapTraffic}
                onOpen={() => setMapRequested(true)}
                labels={{ open: t.map.openInteractive, note: t.map.previewNote, nm: t.map.nm }}
              />
            ) : (
              <AirportMap airport={airport} activeEnds={activeIdents} traffic={mapTraffic} onAircraftSelect={mapSelect} formatSpeed={spd} />
            )}
          </div>
          {/* Map attribution, rendered with the page rather than by MapLibre after it loads. */}
          <p hidden={!mapRequested} className="border-t border-slate-800 bg-slate-950 px-3 py-1 text-right text-[11px] text-slate-400">
            <a href="https://maplibre.org/" className="hover:text-sky-300">MapLibre</a> ·{" "}
            <a href="https://openfreemap.org/" className="hover:text-sky-300">© OpenFreeMap</a>{" "}
            <a href="https://www.openmaptiles.org/" className="hover:text-sky-300">© OpenMapTiles</a> · Data{" "}
            <a href="https://www.openstreetmap.org/copyright" className="hover:text-sky-300">© OpenStreetMap contributors</a>
          </p>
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
            demoHint={!demo && !isDemoAirport(airport.icao)}
            airport={airport}
            snapshot={traffic.snapshot ?? null}
            statuses={statuses}
            observation={observation}
            state={traffic.state}
            onSelect={selectAircraft}
            goArounds={traffic.goArounds}
            since={traffic.since}
          />
        </div>

        <div className="lg:col-span-3">
          <ArrivalSequence sequence={sequence} windowMin={SEQUENCE_WINDOW_MIN} />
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
          <HistoryPanel airport={airport} activeIdents={activeIdents} />
        </div>

        <div className="lg:col-span-3">
          <ForecastPanel airport={airport} activeIdents={activeIdents} demand={liveDemand} demo={demo} />
        </div>

        <div className="lg:col-span-3">
          <PerformancePanel
            key={`${perf?.key ?? 0}|${search}`}
            airport={airport}
            metar={metar}
            recommendedIdent={bestIdent}
            request={perf?.request ?? null}
            scenario={scenario.performance}
          />
        </div>

        <div className="lg:col-span-3">
          <CapacityPanel
            key={search}
            airport={airport}
            activeIdents={activeIdents}
            headwindKt={hasWind && analysis.best ? analysis.best.steady.headwind : 0}
            wind={capacityWind}
            liveDemand={liveDemand}
            scenario={scenario.capacity}
          />
        </div>
      </div>
    </div>
  );
}

function DemoBanner({ icao, name }: { icao: string; name: string }) {
  const { t, format, locale } = useI18n();
  const info = DEMO_INFO[icao];
  const date = info
    ? new Date(info.recordedAt).toLocaleString(locale, {
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        timeZone: "UTC",
      }) + " UTC"
    : "";
  return (
    <div
      className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-500/40 bg-violet-500/10 px-4 py-3 text-sm text-violet-100"
      data-testid="demo-banner"
      role="status"
    >
      <p>
        <span className="mr-2 rounded bg-violet-500/30 px-1.5 py-0.5 text-xs font-bold uppercase tracking-wider">{t.demo.label}</span>
        {format(t.demo.banner, { name, date, min: info?.minutes ?? 10 })}
      </p>
      <a href={`/airport/${icao}`} className="whitespace-nowrap rounded-lg border border-violet-400/40 px-3 py-1 text-xs hover:bg-violet-500/20">
        {t.demo.exit}
      </a>
    </div>
  );
}
