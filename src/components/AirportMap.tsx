"use client";

import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Airport } from "@/lib/types";
import { fromLocalMeters, ftToM, toLocalMeters } from "@/lib/geo";

const STYLE_URL = "https://tiles.openfreemap.org/styles/dark";

// Served from /public (copied by scripts/copy-maplibre-worker.mjs).
maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

/** Build runway rectangles (true width) and end labels as GeoJSON. */
function runwayGeoJson(airport: Airport, activeEnds: readonly string[]) {
  const active = new Set(activeEnds);
  const polygons: GeoJSON.Feature[] = [];
  const labels: GeoJSON.Feature[] = [];

  for (const rw of airport.runways) {
    const [a, b] = rw.ends.map((e) => toLocalMeters(e.lat, e.lon, airport.lat, airport.lon));
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const half = ftToM(rw.widthFt ?? 150) / 2;
    // Unit normal to the centreline.
    const nx = (-dy / len) * half;
    const ny = (dx / len) * half;
    const corners = [
      { x: a.x + nx, y: a.y + ny },
      { x: b.x + nx, y: b.y + ny },
      { x: b.x - nx, y: b.y - ny },
      { x: a.x - nx, y: a.y - ny },
    ].map((p) => {
      const ll = fromLocalMeters(p.x, p.y, airport.lat, airport.lon);
      return [ll.lon, ll.lat];
    });
    corners.push(corners[0]);
    polygons.push({
      type: "Feature",
      properties: { id: rw.id, active: rw.ends.some((e) => active.has(e.ident)) },
      geometry: { type: "Polygon", coordinates: [corners] },
    });

    rw.ends.forEach((end, i) => {
      // Place the label a little beyond the threshold.
      const self = i === 0 ? a : b;
      const sx = i === 0 ? -dx / len : dx / len;
      const sy = i === 0 ? -dy / len : dy / len;
      const ll = fromLocalMeters(self.x + sx * 180, self.y + sy * 180, airport.lat, airport.lon);
      labels.push({
        type: "Feature",
        properties: { ident: end.ident, active: active.has(end.ident) },
        geometry: { type: "Point", coordinates: [ll.lon, ll.lat] },
      });
    });
  }

  return {
    polygons: { type: "FeatureCollection", features: polygons } as GeoJSON.FeatureCollection,
    labels: { type: "FeatureCollection", features: labels } as GeoJSON.FeatureCollection,
  };
}

function bounds(airport: Airport): maplibregl.LngLatBoundsLike {
  const lats = airport.runways.flatMap((r) => r.ends.map((e) => e.lat));
  const lons = airport.runways.flatMap((r) => r.ends.map((e) => e.lon));
  return [
    [Math.min(...lons), Math.min(...lats)],
    [Math.max(...lons), Math.max(...lats)],
  ];
}

export function AirportMap({ airport, activeEnds }: { airport: Airport; activeEnds: readonly string[] }) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

  // Create the map once per airport.
  useEffect(() => {
    if (!container.current) return;
    const map = new maplibregl.Map({
      container: container.current,
      style: STYLE_URL,
      bounds: bounds(airport),
      fitBoundsOptions: { padding: 60, maxZoom: 15 },
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");

    // `style.load` fires as soon as the style is parsed; `load` would wait for
    // every base-map tile, which can stall on slow tile servers.
    map.on("style.load", () => {
      // Highlighting is applied by the effect below.
      const { polygons, labels } = runwayGeoJson(airport, []);
      map.addSource("runways", { type: "geojson", data: polygons });
      map.addSource("runway-labels", { type: "geojson", data: labels });

      map.addLayer({
        id: "runways-fill",
        type: "fill",
        source: "runways",
        paint: {
          "fill-color": ["case", ["get", "active"], "#34d399", "#94a3b8"],
          "fill-opacity": ["case", ["get", "active"], 0.85, 0.55],
        },
      });
      map.addLayer({
        id: "runways-outline",
        type: "line",
        source: "runways",
        paint: {
          "line-color": ["case", ["get", "active"], "#6ee7b7", "#cbd5e1"],
          "line-width": 1,
        },
      });
      map.addLayer({
        id: "runway-labels",
        type: "symbol",
        source: "runway-labels",
        layout: {
          "text-field": ["get", "ident"],
          "text-size": 13,
          "text-font": ["Noto Sans Bold"],
          // Parallel runway labels collide when zoomed out; show them as space allows.
          "text-allow-overlap": false,
          "symbol-sort-key": ["case", ["get", "active"], 0, 1],
        },
        paint: {
          "text-color": ["case", ["get", "active"], "#6ee7b7", "#e2e8f0"],
          "text-halo-color": "#020617",
          "text-halo-width": 1.5,
        },
      });
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [airport]);

  // Update highlighting when the recommended runway changes.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const update = () => {
      const { polygons, labels } = runwayGeoJson(airport, activeEnds);
      (map.getSource("runways") as GeoJSONSource | undefined)?.setData(polygons);
      (map.getSource("runway-labels") as GeoJSONSource | undefined)?.setData(labels);
    };
    if (map.getSource("runways")) update();
    else map.once("style.load", update);
  }, [airport, activeEnds]);

  return <div ref={container} className="h-full min-h-[360px] w-full" />;
}
