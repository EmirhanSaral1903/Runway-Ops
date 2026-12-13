/**
 * The embeddable runway card (`/embed/[icao]`): a small, self-contained HTML
 * page with no JavaScript, built from the public runway report so other
 * sites can drop it into an iframe.
 */
import { dictionaries, format, type Locale } from "@/i18n/dictionaries";
import type { RunwayReport } from "./report";
import { formatSpeed, type Units } from "./units";

export type EmbedTheme = "dark" | "light";

export interface EmbedOptions {
  locale: Locale;
  units: Units;
  theme: EmbedTheme;
  /** Absolute link to the full dashboard for this airport. */
  dashboardUrl: string;
}

/** Seconds between automatic reloads of the card. */
export const EMBED_REFRESH_S = 300;

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const THEMES: Record<EmbedTheme, Record<string, string>> = {
  dark: { bg: "#0f172a", border: "#1e293b", text: "#f1f5f9", muted: "#94a3b8", accent: "#34d399", chip: "#1e293b", link: "#7dd3fc" },
  light: { bg: "#ffffff", border: "#e2e8f0", text: "#0f172a", muted: "#475569", accent: "#047857", chip: "#f1f5f9", link: "#0369a1" },
};

const utcTime = (iso: string, locale: Locale) =>
  new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" }) + "Z";

export function renderEmbedCard(report: RunwayReport, opts: EmbedOptions): string {
  const t = dictionaries[opts.locale].embed;
  const c = THEMES[opts.theme];
  const { airport, weather, runwayInUse, capacity, forecast } = report;

  let wind = t.unavailable;
  if (weather) {
    if (runwayInUse?.calm || weather.windSpeedKt === 0) wind = t.calm;
    else {
      const dir = weather.windDir === null ? t.variable : `${String(weather.windDir).padStart(3, "0")}°`;
      wind = `${dir} ${formatSpeed(weather.windSpeedKt, opts.units.speed)}`;
      if (weather.windGustKt) wind += ` G${formatSpeed(weather.windGustKt, opts.units.speed)}`;
    }
  }

  const active = runwayInUse?.active.length ? runwayInUse.active.join(" · ") : "–";
  const nowMs = Date.parse(report.generatedAt);
  const next = forecast?.changes.find((ch) => Date.parse(ch.time) > nowMs);
  const nextText = !forecast
    ? t.noForecast
    : next
      ? format(t.change, { to: next.to ?? "–", time: utcTime(next.time, opts.locale) })
      : t.noChange;

  const title = `${airport.icao}${airport.iata ? ` / ${airport.iata}` : ""}`;
  const rows: [string, string][] = [
    [t.wind, wind],
    [t.capacity, capacity ? format(t.perHour, { n: capacity.movementsPerHour }) : "–"],
    [t.next, nextText],
  ];

  return `<!doctype html>
<html lang="${opts.locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="${EMBED_REFRESH_S}">
<meta name="robots" content="noindex">
<title>${escapeHtml(`${title} · ${t.active} — Runway Ops`)}</title>
<style>
*{box-sizing:border-box;margin:0}
html,body{height:100%}
body{font:14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:${c.bg};color:${c.text}}
.card{height:100%;padding:14px 16px;border:1px solid ${c.border};border-radius:12px;display:flex;flex-direction:column;gap:10px}
.top{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.code{font:700 15px ui-monospace,SFMono-Regular,Menlo,monospace}
.name{color:${c.muted};font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.label{color:${c.muted};font-size:11px;text-transform:uppercase;letter-spacing:.06em}
.rwy{font:900 30px/1.15 ui-monospace,SFMono-Regular,Menlo,monospace;color:${c.accent}}
.rwy.long{font-size:20px}
dl{display:grid;grid-template-columns:auto 1fr;gap:4px 12px}
dt{color:${c.muted};font-size:12px}
dd{font-size:13px;text-align:right}
.foot{margin-top:auto;display:flex;justify-content:space-between;gap:8px;font-size:11px;color:${c.muted}}
a{color:${c.link};text-decoration:none}
a:hover{text-decoration:underline}
</style>
</head>
<body>
<div class="card">
<div class="top"><span class="code">${escapeHtml(title)}</span><span class="name">${escapeHtml(airport.name)}</span></div>
<div><div class="label">${escapeHtml(t.active)}</div><div class="rwy${active.length > 12 ? " long" : ""}" data-testid="embed-runway">${escapeHtml(active)}</div></div>
<dl>${rows.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join("")}</dl>
<div class="foot"><span>${escapeHtml(format(t.updated, { time: utcTime(report.generatedAt, opts.locale) }))}</span><a href="${escapeHtml(opts.dashboardUrl)}" target="_blank" rel="noopener">${escapeHtml(t.open)} ↗</a></div>
</div>
</body>
</html>`;
}
