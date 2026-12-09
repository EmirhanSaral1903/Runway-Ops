import type { Airport } from "@/lib/types";
import { toLocalMeters } from "@/lib/geo";

/** Size of every social preview image (Open Graph recommendation). */
export const OG_SIZE = { width: 1200, height: 630 };

const r1 = (n: number) => Math.round(n * 10) / 10;

/** North-up runway layout as an inline SVG, scaled to fit a square box. */
export function RunwaySketch({ airport, size }: { airport: Airport; size: number }) {
  const lines = airport.runways.map((rw) =>
    rw.ends.map((e) => toLocalMeters(e.lat, e.lon, airport.lat, airport.lon)),
  );
  const xs = lines.flat().map((p) => p.x);
  const ys = lines.flat().map((p) => p.y);
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 500);
  const pad = size * 0.12;
  const scale = (size - pad * 2) / span;
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
  const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const px = (p: { x: number; y: number }) => ({
    x: r1(size / 2 + (p.x - cx) * scale),
    y: r1(size / 2 - (p.y - cy) * scale),
  });
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle cx={size / 2} cy={size / 2} r={size / 2 - 4} fill="#0f172a" stroke="#1e293b" strokeWidth={2} />
      {lines.map(([a, b], i) => {
        const p = px(a);
        const q = px(b);
        return (
          <g key={i}>
            <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="#475569" strokeWidth={22} strokeLinecap="butt" />
            <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke="#e2e8f0" strokeWidth={2} strokeDasharray="14 10" />
          </g>
        );
      })}
      {/* North marker */}
      <path d={`M ${size / 2} 14 L ${size / 2 - 9} 34 L ${size / 2 + 9} 34 Z`} fill="#64748b" />
    </svg>
  );
}

/** Small "Runway Ops" wordmark used on every card. */
export function Brand() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 30, color: "#7dd3fc" }}>
      <div
        style={{
          display: "flex",
          width: 44,
          height: 44,
          borderRadius: 10,
          background: "#0ea5e9",
          color: "#0f172a",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 28,
          fontWeight: 700,
        }}
      >
        <svg width={28} height={28} viewBox="0 0 24 24">
          <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z" fill="#0f172a" />
        </svg>
      </div>
      Runway Ops
    </div>
  );
}

export const CARD_STYLE = {
  width: "100%",
  height: "100%",
  display: "flex",
  background: "linear-gradient(135deg, #020617 0%, #0f172a 60%, #0c4a6e 100%)",
  color: "#f1f5f9",
  padding: 64,
  fontFamily: "sans-serif",
} as const;
