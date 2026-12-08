import { getAirport } from "@/lib/airports";
import { getTraffic } from "@/lib/adsb";

export async function GET(_req: Request, { params }: RouteContext<"/api/traffic/[icao]">) {
  const { icao } = await params;
  const airport = getAirport(icao);
  if (!airport) return Response.json({ error: "Unknown airport" }, { status: 404 });

  const result = await getTraffic(airport.icao, airport.lat, airport.lon);
  if (!result.ok) {
    console.error(`Traffic fetch failed for ${airport.icao}: ${result.errors.join("; ")}`);
    return Response.json(
      { error: "Live traffic is temporarily unavailable", providers: result.errors },
      { status: 502 },
    );
  }
  return Response.json(result.snapshot);
}
