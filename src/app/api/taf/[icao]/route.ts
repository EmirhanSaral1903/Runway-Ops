import { getTaf } from "@/lib/weather";

export async function GET(_req: Request, { params }: RouteContext<"/api/taf/[icao]">) {
  const { icao } = await params;
  const code = icao.toUpperCase();
  if (!/^[A-Z0-9]{4}$/.test(code)) {
    return Response.json({ error: "Invalid ICAO code" }, { status: 400 });
  }
  try {
    const taf = await getTaf(code);
    return Response.json({ taf });
  } catch (err) {
    console.error(`TAF fetch failed for ${code}:`, err);
    return Response.json({ error: "Upstream weather service unavailable" }, { status: 502 });
  }
}
