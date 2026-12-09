import { ImageResponse } from "next/og";
import { getAirport } from "@/lib/airports";
import { Brand, CARD_STYLE, OG_SIZE, RunwaySketch } from "@/lib/og/card";

export const alt = "Runway Ops — airport runway operations dashboard";
export const size = OG_SIZE;
export const contentType = "image/png";

const MODULES = [
  "Live wind & active runway",
  "Runway forecast from the TAF",
  "Take-off & landing performance",
  "Runway capacity & delay simulation",
  "Live ADS-B traffic",
];

/** Social preview card for the home page. */
export default function Image() {
  const airport = getAirport("KDEN");
  return new ImageResponse(
    (
      <div style={{ ...CARD_STYLE, justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", height: "100%", width: 660 }}>
          <Brand />
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.1 }}>Airport runway operations, live.</div>
            <div style={{ fontSize: 28, color: "#94a3b8" }}>Search any of 4,400 airports worldwide.</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {MODULES.map((m) => (
              <div key={m} style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 24, color: "#cbd5e1" }}>
                <div style={{ width: 10, height: 10, borderRadius: 5, background: "#0ea5e9" }} />
                {m}
              </div>
            ))}
          </div>
        </div>
        {airport && <RunwaySketch airport={airport} size={420} />}
      </div>
    ),
    size,
  );
}
