import { getMetar } from "@/lib/weather";

export async function GET(_req: Request, { params }: RouteContext<"/api/metar/[icao]">) {
  const { icao } = await params;
  const code = icao.toUpperCase();
  if (!/^[A-Z0-9]{4}$/.test(code)) {
    return Response.json({ error: "Invalid ICAO code" }, { status: 400 });
  }
  try {
    const metar = await getMetar(code);
    return Response.json({ metar });
  } catch (err) {
    console.error(`METAR fetch failed for ${code}:`, err);
    return Response.json({ error: "Upstream weather service unavailable" }, { status: 502 });
  }
}
