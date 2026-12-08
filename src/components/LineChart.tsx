"use client";

import { useRef, useState } from "react";

export interface Series {
  name: string;
  color: string;
  values: number[];
}

interface Props {
  x: number[];
  series: Series[];
  xFormat: (x: number) => string;
  yFormat: (y: number) => string;
  /** Axis captions. */
  xLabel: string;
  yLabel: string;
  /** Dashed horizontal reference line. */
  refLine?: { y: number; label: string };
  /** Vertical marker (e.g. the current demand). */
  marker?: { x: number; label: string };
  ariaLabel: string;
}

const W = 600;
const H = 240;
const M = { top: 16, right: 16, bottom: 40, left: 44 };

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

/**
 * Minimal responsive SVG line chart: recessive grid, 2px lines, a legend for
 * two or more series, and a crosshair tooltip on hover.
 */
export function LineChart({ x, series, xFormat, yFormat, xLabel, yLabel, refLine, marker, ariaLabel }: Props) {
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  const x0 = x[0] ?? 0;
  const x1 = x[x.length - 1] ?? 1;
  // At least 5 so small counts still get whole-number ticks.
  const yMax = niceMax(Math.max(5, ...series.flatMap((s) => s.values), refLine?.y ?? 0) * 1.05);
  // Rounded so server and client render identical attributes (no hydration mismatch).
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const px = (v: number) => r2(M.left + ((v - x0) / (x1 - x0 || 1)) * (W - M.left - M.right));
  const py = (v: number) => r2(H - M.bottom - (Math.min(v, yMax) / yMax) * (H - M.top - M.bottom));
  // niceMax returns 1, 2, 2.5, 5 or 10 × 10ⁿ, so fifths are always round numbers.
  const yTicks = [0, 0.2, 0.4, 0.6, 0.8, 1].map((f) => r2(f * yMax));
  const xTicks = Array.from({ length: 5 }, (_, i) => x0 + ((x1 - x0) * i) / 4);

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const sx = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    x.forEach((v, i) => {
      if (Math.abs(px(v) - sx) < Math.abs(px(x[best]) - sx)) best = i;
    });
    setHover(best);
  };

  const hx = hover !== null ? px(x[hover]) : 0;

  return (
    <figure className="relative">
      {series.length > 1 && (
        <figcaption className="mb-2 flex flex-wrap gap-4 text-xs text-slate-400">
          {series.map((s) => (
            <span key={s.name} className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 rounded" style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </figcaption>
      )}
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={ariaLabel}>
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={W - M.right} y1={py(t)} y2={py(t)} stroke="#1e293b" strokeWidth={1} />
            <text x={M.left - 6} y={py(t) + 4} textAnchor="end" fontSize={11} fill="#64748b">
              {yFormat(t)}
            </text>
          </g>
        ))}
        {xTicks.map((t, i) => (
          <text key={t} x={px(t)} y={H - M.bottom + 16} textAnchor={i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle"} fontSize={11} fill="#64748b">
            {xFormat(t)}
          </text>
        ))}
        <text x={(M.left + W - M.right) / 2} y={H - 6} textAnchor="middle" fontSize={11} fill="#94a3b8">
          {xLabel}
        </text>
        <text x={12} y={(M.top + H - M.bottom) / 2} textAnchor="middle" fontSize={11} fill="#94a3b8" transform={`rotate(-90 12 ${(M.top + H - M.bottom) / 2})`}>
          {yLabel}
        </text>

        {refLine && refLine.y <= yMax && (
          <g>
            <line x1={M.left} x2={W - M.right} y1={py(refLine.y)} y2={py(refLine.y)} stroke="#94a3b8" strokeWidth={1} strokeDasharray="4 4" />
            <text x={W - M.right} y={py(refLine.y) - 5} textAnchor="end" fontSize={11} fill="#94a3b8">
              {refLine.label}
            </text>
          </g>
        )}
        {marker && marker.x >= x0 && marker.x <= x1 && (
          <g>
            <line x1={px(marker.x)} x2={px(marker.x)} y1={M.top} y2={H - M.bottom} stroke="#e2e8f0" strokeWidth={1} strokeDasharray="2 3" />
            <text x={px(marker.x) + 4} y={M.top + 10} fontSize={11} fill="#e2e8f0">
              {marker.label}
            </text>
          </g>
        )}

        {series.map((s) => (
          <polyline
            key={s.name}
            fill="none"
            stroke={s.color}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            points={s.values.map((v, i) => `${px(x[i]).toFixed(1)},${py(v).toFixed(1)}`).join(" ")}
          />
        ))}

        {hover !== null && (
          <g pointerEvents="none">
            <line x1={hx} x2={hx} y1={M.top} y2={H - M.bottom} stroke="#475569" strokeWidth={1} />
            {series.map((s) => (
              <circle key={s.name} cx={hx} cy={py(s.values[hover])} r={4} fill={s.color} stroke="#0f172a" strokeWidth={2} />
            ))}
          </g>
        )}
        <rect
          x={M.left}
          y={M.top}
          width={W - M.left - M.right}
          height={H - M.top - M.bottom}
          fill="transparent"
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        />
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute top-8 z-10 rounded-lg border border-slate-700 bg-slate-950/95 px-3 py-2 text-xs shadow-lg"
          style={hx / W > 0.6 ? { right: `${100 - (hx / W) * 100 + 2}%` } : { left: `${(hx / W) * 100 + 2}%` }}
        >
          <div className="mb-1 font-medium text-slate-300">{xFormat(x[hover])}</div>
          {series.map((s) => (
            <div key={s.name} className="flex items-center gap-2 text-slate-200">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} />
              <span className="text-slate-400">{s.name}</span>
              <span className="ml-auto font-mono">{yFormat(s.values[hover])}</span>
            </div>
          ))}
        </div>
      )}
    </figure>
  );
}
