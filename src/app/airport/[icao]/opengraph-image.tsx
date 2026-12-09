import { ImageResponse } from "next/og";
import { getAirport } from "@/lib/airports";
import { Brand, CARD_STYLE, OG_SIZE, RunwaySketch } from "@/lib/og/card";
import { FEATURED_AIRPORTS } from "@/lib/featured";

export const alt = "Runway layout and facts for the airport on Runway Ops";
export const size = OG_SIZE;
export const contentType = "image/png";

export function generateStaticParams() {
  return FEATURED_AIRPORTS.map((icao) => ({ icao }));
}

/** Social preview card: airport name, runway facts and a runway sketch. */
export default async function Image({ params }: { params: Promise<{ icao: string }> }) {
  const { icao } = await params;
  const airport = getAirport(icao);
  if (!airport) {
    return new ImageResponse(
      (
        <div style={{ ...CARD_STYLE, flexDirection: "column", justifyContent: "space-between" }}>
          <Brand />
          <div style={{ fontSize: 64 }}>{icao.toUpperCase()}</div>
        </div>
      ),
      size,
    );
  }

  const longestFt = Math.max(...airport.runways.map((r) => r.lengthFt));
  const facts = [
    { label: "Runways", value: String(airport.runways.length) },
    { label: "Longest", value: `${Math.round(longestFt * 0.3048).toLocaleString("en-US")} m` },
    { label: "Elevation", value: airport.elevationFt !== null ? `${airport.elevationFt.toLocaleString("en-US")} ft` : "—" },
  ];
  const place = [airport.city, airport.country].filter(Boolean).join(", ");

  return new ImageResponse(
    (
      <div style={{ ...CARD_STYLE, justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", height: "100%", width: 640 }}>
          <Brand />
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", alignItems: "flex-end", gap: 20 }}>
              <div style={{ fontSize: 112, fontWeight: 700, letterSpacing: -2 }}>{airport.icao}</div>
              {airport.iata && <div style={{ fontSize: 48, color: "#64748b", marginBottom: 18 }}>{airport.iata}</div>}
            </div>
            <div style={{ fontSize: 40, lineHeight: 1.2 }}>{airport.name}</div>
            <div style={{ fontSize: 28, color: "#94a3b8", marginTop: 8 }}>{place}</div>
          </div>
          <div style={{ display: "flex", gap: 40 }}>
            {facts.map((f) => (
              <div key={f.label} style={{ display: "flex", flexDirection: "column" }}>
                <div style={{ fontSize: 20, color: "#64748b", textTransform: "uppercase", letterSpacing: 2 }}>{f.label}</div>
                <div style={{ fontSize: 36, color: "#e2e8f0" }}>{f.value}</div>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 22, color: "#7dd3fc" }}>
            Wind · active runway · performance · capacity · traffic
          </div>
        </div>
        <RunwaySketch airport={airport} size={440} />
      </div>
    ),
    size,
  );
}
