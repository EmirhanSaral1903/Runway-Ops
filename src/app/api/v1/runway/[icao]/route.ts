import { getAirport } from "@/lib/airports";
import { buildRunwayReport } from "@/lib/report";
import { getMetar, getTaf } from "@/lib/weather";

/** Public, read-only: any site may call it from the browser. */
const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  // Weather is cached for 5 minutes on the server; let CDNs and browsers share that.
  "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
};

export async function GET(_req: Request, { params }: RouteContext<"/api/v1/runway/[icao]">) {
  const { icao } = await params;
  const code = icao.toUpperCase();
  if (!/^[A-Z0-9]{4}$/.test(code)) {
    return Response.json({ error: "Invalid ICAO code: use four letters or digits, e.g. LTFM." }, { status: 400, headers: HEADERS });
  }
  const airport = getAirport(code);
  if (!airport) {
    return Response.json({ error: `Unknown airport ${code}. Only large and medium airports are covered.` }, { status: 404, headers: HEADERS });
  }

  // A failing weather source shouldn't sink the whole report.
  const [metar, taf] = await Promise.allSettled([getMetar(code), getTaf(code)]);
  const unavailable: ("metar" | "taf")[] = [];
  if (metar.status === "rejected") unavailable.push("metar");
  if (taf.status === "rejected") unavailable.push("taf");

  const report = buildRunwayReport(
    airport,
    metar.status === "fulfilled" ? metar.value : null,
    taf.status === "fulfilled" ? taf.value : null,
    Math.floor(Date.now() / 1000),
    unavailable,
  );
  return Response.json(report, { headers: HEADERS });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: { ...HEADERS, "Access-Control-Allow-Methods": "GET, OPTIONS" } });
}
