import { demoMetar, demoSnapshot, demoTaf } from "@/lib/demo";
import { DEMO_RECORDINGS } from "@/lib/demoData";

const HEADERS = { "Cache-Control": "no-store" };

/** Recorded traffic, METAR and TAF served in the shape of the live endpoints. */
export async function GET(_req: Request, { params }: RouteContext<"/api/demo/[icao]/[kind]">) {
  const { icao, kind } = await params;
  const rec = DEMO_RECORDINGS[icao.toUpperCase()];
  if (!rec) return Response.json({ error: "No demo for this airport." }, { status: 404, headers: HEADERS });
  const now = Date.now();
  switch (kind) {
    case "traffic":
      return Response.json(demoSnapshot(rec, now), { headers: HEADERS });
    case "metar":
      return Response.json({ metar: demoMetar(rec) }, { headers: HEADERS });
    case "taf":
      return Response.json({ taf: demoTaf(rec, now) }, { headers: HEADERS });
    default:
      return Response.json({ error: "Unknown data kind." }, { status: 404, headers: HEADERS });
  }
}
