import { isLocale, DEFAULT_LOCALE } from "@/i18n/dictionaries";
import { getAirport } from "@/lib/airports";
import { renderEmbedCard, type EmbedTheme } from "@/lib/embed";
import { buildRunwayReport } from "@/lib/report";
import { parseUnits } from "@/lib/units";
import { getMetar, getTaf } from "@/lib/weather";

const HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
  // Meant to be framed by any site.
  "Content-Security-Policy": "frame-ancestors *",
};

const message = (text: string) =>
  `<!doctype html><meta charset="utf-8"><title>Runway Ops</title><body style="font:14px system-ui,sans-serif;padding:16px;color:#64748b">${text}</body>`;

/** `/embed/LTFM?lang=tr&units=m-kmh&theme=light`: a small runway card for iframes. */
export async function GET(req: Request, { params }: RouteContext<"/embed/[icao]">) {
  const { icao } = await params;
  const url = new URL(req.url);
  const code = icao.toUpperCase();
  const airport = /^[A-Z0-9]{4}$/.test(code) ? getAirport(code) : undefined;
  if (!airport) return new Response(message("Unknown airport."), { status: 404, headers: HEADERS });

  const lang = url.searchParams.get("lang");
  const theme: EmbedTheme = url.searchParams.get("theme") === "light" ? "light" : "dark";

  const [metar, taf] = await Promise.allSettled([getMetar(code), getTaf(code)]);
  const report = buildRunwayReport(
    airport,
    metar.status === "fulfilled" ? metar.value : null,
    taf.status === "fulfilled" ? taf.value : null,
    Math.floor(Date.now() / 1000),
  );

  const html = renderEmbedCard(report, {
    locale: isLocale(lang) ? lang : DEFAULT_LOCALE,
    units: parseUnits(url.searchParams.get("units")),
    theme,
    dashboardUrl: `${url.origin}/airport/${code}`,
  });
  return new Response(html, { headers: HEADERS });
}
