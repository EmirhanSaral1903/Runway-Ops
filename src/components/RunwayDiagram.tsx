import type { Airport } from "@/lib/types";
import { toLocalMeters } from "@/lib/geo";

interface Props {
  airport: Airport;
  /** Idents of the runway ends in use, e.g. ["35L", "35R"]. */
  activeEnds?: readonly string[];
  windDir?: number | null;
  windSpeed?: number;
  windLabel?: string;
}

const SIZE = 400;
const PAD = 92;

/**
 * North-up schematic of the airport's runways, scaled to fit, with the
 * recommended landing direction and a wind arrow.
 */
export function RunwayDiagram({ airport, activeEnds = [], windDir, windSpeed = 0, windLabel }: Props) {
  const lines = airport.runways.map((rw) => {
    const [a, b] = rw.ends.map((e) => toLocalMeters(e.lat, e.lon, airport.lat, airport.lon));
    return { rw, a, b };
  });

  const xs = lines.flatMap((l) => [l.a.x, l.b.x]);
  const ys = lines.flatMap((l) => [l.a.y, l.b.y]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY, 500);
  const scale = (SIZE - PAD * 2) / span;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  // Round to 0.01 px: Math.cos/sin can differ in the last bits between the
  // server (Node) and the browser, which would cause a hydration mismatch.
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const px = (p: { x: number; y: number }) => ({
    x: r2(SIZE / 2 + (p.x - cx) * scale),
    y: r2(SIZE / 2 - (p.y - cy) * scale),
  });

  const showWind = windDir !== null && windDir !== undefined && windSpeed > 0;

  // Place end labels just beyond each threshold; nudge labels further out
  // along the runway axis when they would collide (parallel runways).
  const placed: { x: number; y: number }[] = [];
  const labelPos = new Map<string, { x: number; y: number }>();
  for (const { rw, a, b } of lines) {
    const p1 = px(a);
    const p2 = px(b);
    rw.ends.forEach((end, i) => {
      const self = i === 0 ? p1 : p2;
      const other = i === 0 ? p2 : p1;
      const len = Math.hypot(self.x - other.x, self.y - other.y) || 1;
      const ux = (self.x - other.x) / len;
      const uy = (self.y - other.y) / len;
      let dist = 16;
      let pos = { x: self.x + ux * dist, y: self.y + uy * dist };
      while (placed.some((q) => Math.abs(q.x - pos.x) < 24 && Math.abs(q.y - pos.y) < 13) && dist < 120) {
        dist += 14;
        pos = { x: self.x + ux * dist, y: self.y + uy * dist };
      }
      pos = { x: r2(pos.x), y: r2(pos.y) };
      placed.push(pos);
      labelPos.set(end.ident, pos);
    });
  }

  return (
    <svg
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      className="h-auto w-full"
      role="img"
      aria-label={`Runway diagram for ${airport.icao}`}
    >
      {/* Compass ring */}
      <circle cx={SIZE / 2} cy={SIZE / 2} r={SIZE / 2 - 14} className="fill-none stroke-slate-700/60" strokeDasharray="2 6" />
      {[0, 90, 180, 270].map((deg) => {
        const r = SIZE / 2 - 4;
        const a = ((deg - 90) * Math.PI) / 180;
        return (
          <text
            key={deg}
            x={SIZE / 2 + Math.cos(a) * r}
            y={SIZE / 2 + Math.sin(a) * r}
            textAnchor="middle"
            dominantBaseline="central"
            className="fill-slate-500 text-[11px] font-semibold"
          >
            {{ 0: "N", 90: "E", 180: "S", 270: "W" }[deg]}
          </text>
        );
      })}

      {lines.map(({ rw, a, b }) => {
        const p1 = px(a);
        const p2 = px(b);
        const isActive = rw.ends.some((e) => activeEnds.includes(e.ident));
        const widthPx = Math.max(5, Math.min(12, (rw.widthFt ?? 150) * 0.3048 * scale * 1.5));
        return (
          <g key={rw.id}>
            <line
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              strokeWidth={widthPx}
              strokeLinecap="butt"
              className={isActive ? "stroke-emerald-400" : "stroke-slate-500"}
            />
            <line
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              strokeWidth={1}
              strokeDasharray="6 6"
              className="stroke-slate-900/70"
            />
            {rw.ends.map((end, i) => {
              const fallback = i === 0 ? p1 : p2;
              const { x: lx, y: ly } = labelPos.get(end.ident) ?? fallback;
              const active = activeEnds.includes(end.ident);
              return (
                <text
                  key={end.ident}
                  x={lx}
                  y={ly}
                  textAnchor="middle"
                  dominantBaseline="central"
                  className={`text-[12px] font-bold ${active ? "fill-emerald-300" : "fill-slate-300"}`}
                >
                  {end.ident}
                </text>
              );
            })}
          </g>
        );
      })}

      {showWind && (
        <g transform={`rotate(${windDir} ${SIZE / 2} ${SIZE / 2})`}>
          {/* Arrow points in the direction the wind blows towards, drawn from the rim */}
          <line
            x1={SIZE / 2}
            y1={12}
            x2={SIZE / 2}
            y2={38}
            strokeWidth={3}
            className="stroke-sky-400"
          />
          <polygon
            points={`${SIZE / 2 - 7},36 ${SIZE / 2 + 7},36 ${SIZE / 2},50`}
            className="fill-sky-400"
          />
        </g>
      )}
      {showWind && windLabel && (
        <text x={12} y={SIZE - 12} className="fill-sky-300 text-[12px] font-semibold">
          {windLabel}
        </text>
      )}
    </svg>
  );
}
