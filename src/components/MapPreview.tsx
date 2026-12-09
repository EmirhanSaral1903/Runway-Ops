"use client";

import { toLocalMeters } from "@/lib/geo";
import { STATUS_COLORS } from "@/lib/statusColors";
import type { Airport } from "@/lib/types";
import type { MapTraffic } from "./AirportMap";

interface Props {
  airport: Airport;
  activeEnds: readonly string[];
  traffic: MapTraffic | null;
  onOpen: () => void;
  labels: { open: string; note: string; nm: string };
}

/** Radius shown around the airport, m (10 NM). */
const R = 18_520;
const NM = 1852;
const APPROACH_M = 8 * NM;

/**
 * Lightweight stand-in for the WebGL map on phones: runways, approach lines
 * and live aircraft drawn as SVG in the airport's local frame (north up).
 * The interactive map loads on request.
 */
export function MapPreview({ airport, activeEnds, traffic, onOpen, labels }: Props) {
  const local = (lat: number, lon: number) => {
    const p = toLocalMeters(lat, lon, airport.lat, airport.lon);
    return { x: Math.round(p.x), y: Math.round(-p.y) };
  };
  const active = new Set(activeEnds);

  return (
    <div className="relative h-full min-h-[360px] w-full bg-slate-950" data-testid="map-preview">
      <svg viewBox={`${-R} ${-R} ${2 * R} ${2 * R}`} className="absolute inset-0 h-full w-full" role="img" aria-label={labels.note}>
        {[5, 10].map((nm) => (
          <g key={nm}>
            <circle r={nm * NM} fill="none" stroke="#1e293b" strokeWidth={60} />
            <text x={Math.round(nm * NM * 0.71) + 150} y={Math.round(-nm * NM * 0.71) - 150} fontSize={650} fill="#94a3b8">
              {nm} {labels.nm}
            </text>
          </g>
        ))}

        {/* Approach lines for the runway ends in use. */}
        {airport.runways.flatMap((rw) =>
          rw.ends
            .filter((end) => active.has(end.ident))
            .map((end) => {
              const p = local(end.lat, end.lon);
              const h = ((end.headingTrue + 180) * Math.PI) / 180;
              return (
                <line
                  key={`app-${end.ident}`}
                  x1={p.x}
                  y1={p.y}
                  x2={Math.round(p.x + Math.sin(h) * APPROACH_M)}
                  y2={Math.round(p.y - Math.cos(h) * APPROACH_M)}
                  stroke="#34d399"
                  strokeOpacity={0.6}
                  strokeWidth={90}
                  strokeDasharray="500 400"
                />
              );
            }),
        )}

        {airport.runways.map((rw) => {
          const [a, b] = rw.ends.map((e) => local(e.lat, e.lon));
          const inUse = rw.ends.some((e) => active.has(e.ident));
          return (
            <line
              key={rw.id}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={inUse ? "#34d399" : "#94a3b8"}
              strokeWidth={380}
            />
          );
        })}

        {traffic?.snapshot.aircraft.map((ac) => {
          const p = local(ac.lat, ac.lon);
          if (Math.abs(p.x) > R || Math.abs(p.y) > R) return null;
          const color = STATUS_COLORS[traffic.statuses[ac.id]?.kind ?? "airborne"];
          return (
            <path
              key={ac.id}
              d="M 0 -650 L 420 450 L 0 230 L -420 450 Z"
              transform={`translate(${p.x} ${p.y}) rotate(${Math.round(ac.trackDeg ?? 0)})`}
              fill={color}
            />
          );
        })}

        <path d={`M 0 ${-R + 300} l -350 800 l 700 0 Z`} fill="#64748b" />
      </svg>

      <div className="absolute inset-x-0 bottom-3 flex flex-col items-center gap-1">
        <button
          type="button"
          onClick={onOpen}
          className="rounded-lg border border-sky-500/50 bg-slate-900/90 px-3 py-1.5 text-sm text-sky-200 shadow transition hover:bg-sky-500/20"
        >
          🗺 {labels.open}
        </button>
        <span className="rounded bg-slate-950/70 px-2 text-[11px] text-slate-400">{labels.note}</span>
      </div>
    </div>
  );
}
