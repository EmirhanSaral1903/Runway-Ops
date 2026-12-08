import { getAirport } from "@/lib/airports";
import { getTraffic } from "@/lib/adsb";

export async function GET(_req: Request, { params }: RouteContext<"/api/traffic/[icao]">) {
  const { icao } = await params;
  const airport = getAirport(icao);
  if (!airport) return Response.json({ error: "Unknown airport" }, { status: 404 });
  try {
    const snapshot = await getTraffic(airport.icao, airport.lat, airport.lon);
    return Response.json(snapshot);
  } catch (err) {
    console.error(`Traffic fetch failed for ${airport.icao}:`, err);
    return Response.json({ error: "Live traffic is temporarily unavailable" }, { status: 502 });
  }
}
