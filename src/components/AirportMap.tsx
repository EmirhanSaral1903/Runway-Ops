"use client";

import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Airport } from "@/lib/types";
import { fromLocalMeters, ftToM, toLocalMeters } from "@/lib/geo";
import { extrapolate, type AircraftStatus, type TrafficSnapshot } from "@/lib/traffic";
import { STATUS_COLORS } from "@/lib/statusColors";
import { matchAircraftType } from "@/lib/aircraft";

const STYLE_URL = "https://tiles.openfreemap.org/styles/dark";
const APPROACH_LINE_NM = 8;
const MAX_EXTRAPOLATION_S = 45;

// Served from /public (copied by scripts/copy-maplibre-worker.mjs).
maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

export interface MapTraffic {
  snapshot: TrafficSnapshot;
  statuses: Record<string, AircraftStatus>;
  /** Client timestamp (ms) when the snapshot arrived. */
  receivedAt: number;
}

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

/** Dashed extended centrelines in front of the recommended landing thresholds. */
function approachLines(airport: Airport, activeEnds: readonly string[]): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const rw of airport.runways) {
    for (const end of rw.ends) {
      if (!activeEnds.includes(end.ident)) continue;
      const h = ((end.headingTrue + 180) * Math.PI) / 180;
      const d = APPROACH_LINE_NM * 1852;
      const far = fromLocalMeters(Math.sin(h) * d, Math.cos(h) * d, end.lat, end.lon);
      features.push({
        type: "Feature",
        properties: { ident: end.ident },
        geometry: {
          type: "LineString",
          coordinates: [
            [end.lon, end.lat],
            [far.lon, far.lat],
          ],
        },
      });
    }
  }
  return { type: "FeatureCollection", features };
}

/** Aircraft as GeoJSON points, dead-reckoned to `now` so they move smoothly. */
const knots = (kt: number) => `${Math.round(kt)} kt`;

function aircraftGeoJson(traffic: MapTraffic | null, now: number, speed: (kt: number) => string = knots): GeoJSON.FeatureCollection {
  if (!traffic) return { type: "FeatureCollection", features: [] };
  const elapsed = (now - traffic.receivedAt) / 1000;
  return {
    type: "FeatureCollection",
    features: traffic.snapshot.aircraft.map((ac) => {
      const status = traffic.statuses[ac.id]?.kind ?? "airborne";
      const moving = !ac.onGround || (ac.groundSpeedKt ?? 0) > 5;
      const pos = moving ? extrapolate(ac, Math.min(MAX_EXTRAPOLATION_S, ac.ageSec + elapsed)) : ac;
      const alt = ac.onGround
        ? "GND"
        : ac.altitudeFt !== null
          ? `${(Math.round(ac.altitudeFt / 100) * 100).toLocaleString("en")} ft`
          : null;
      return {
        type: "Feature",
        properties: {
          id: ac.id,
          // Whether the performance calculator has a model for this type.
          perf: matchAircraftType(ac.type) !== null,
          callsign: ac.callsign ?? ac.id.toUpperCase(),
          detail: [ac.type, alt, ac.groundSpeedKt !== null ? speed(ac.groundSpeedKt) : null]
            .filter(Boolean)
            .join(" · "),
          track: ac.trackDeg ?? 0,
          color: STATUS_COLORS[status],
          // Draw runway traffic above everything else.
          rank: status === "airborne" || status === "ground" ? 1 : 0,
        },
        geometry: { type: "Point", coordinates: [pos.lon, pos.lat] },
      };
    }),
  };
}

/** Top-down airliner silhouette, rendered as an SDF so it can be recoloured. */
function planeIcon(size = 64): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(size / 64, size / 64);
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.moveTo(32, 4); // nose
  ctx.bezierCurveTo(35, 4, 36, 9, 36, 14);
  ctx.lineTo(36, 26);
  ctx.lineTo(58, 38); // right wing
  ctx.lineTo(58, 42);
  ctx.lineTo(36, 36);
  ctx.lineTo(35.5, 50);
  ctx.lineTo(44, 56); // right tailplane
  ctx.lineTo(44, 59);
  ctx.lineTo(32, 56);
  ctx.lineTo(20, 59); // left tailplane
  ctx.lineTo(20, 56);
  ctx.lineTo(28.5, 50);
  ctx.lineTo(28, 36);
  ctx.lineTo(6, 42); // left wing
  ctx.lineTo(6, 38);
  ctx.lineTo(28, 26);
  ctx.lineTo(28, 14);
  ctx.bezierCurveTo(28, 9, 29, 4, 32, 4);
  ctx.closePath();
  ctx.fill();
  return ctx.getImageData(0, 0, size, size);
}

/** Runways plus a margin, so approaching traffic is in view. */
function bounds(airport: Airport): maplibregl.LngLatBoundsLike {
  const lats = airport.runways.flatMap((r) => r.ends.map((e) => e.lat));
  const lons = airport.runways.flatMap((r) => r.ends.map((e) => e.lon));
  const marginNm = 2.5;
  const dLat = marginNm / 60;
  const dLon = marginNm / (60 * Math.cos((airport.lat * Math.PI) / 180));
  return [
    [Math.min(...lons) - dLon, Math.min(...lats) - dLat],
    [Math.max(...lons) + dLon, Math.max(...lats) + dLat],
  ];
}

interface Props {
  airport: Airport;
  activeEnds: readonly string[];
  traffic: MapTraffic | null;
  /** Adds an action button to the aircraft popup. */
  onAircraftSelect?: { label: string; onSelect: (id: string) => void };
  /** Shows a speed in the chosen unit (knots by default). */
  formatSpeed?: (kt: number) => string;
}

export function AirportMap({ airport, activeEnds, traffic, onAircraftSelect, formatSpeed = knots }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const trafficRef = useRef<MapTraffic | null>(null);
  // Latest select callback, read from the long-lived map event handlers.
  const selectRef = useRef(onAircraftSelect);
  const speedRef = useRef(formatSpeed);

  // Create the map once per airport.
  useEffect(() => {
    if (!container.current) return;
    const map = new maplibregl.Map({
      container: container.current,
      style: STYLE_URL,
      bounds: bounds(airport),
      fitBoundsOptions: { padding: 20, maxZoom: 15 },
      // Attribution is shown below the map by the dashboard.
      attributionControl: false,
      // Rendering cost grows with the pixel count; above 2x the difference isn't visible.
      pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      fadeDuration: 0,
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");

    // `style.load` fires as soon as the style is parsed; `load` would wait for
    // every base-map tile, which can stall on slow tile servers.
    map.on("style.load", () => {
      // Highlighting is applied by the effects below.
      const { polygons, labels } = runwayGeoJson(airport, []);
      map.addSource("approach-lines", { type: "geojson", data: approachLines(airport, []) });
      map.addSource("runways", { type: "geojson", data: polygons });
      map.addSource("runway-labels", { type: "geojson", data: labels });
      map.addSource("aircraft", { type: "geojson", data: aircraftGeoJson(trafficRef.current, Date.now(), speedRef.current) });
      if (!map.hasImage("plane")) map.addImage("plane", planeIcon(), { sdf: true, pixelRatio: 2 });

      map.addLayer({
        id: "approach-lines",
        type: "line",
        source: "approach-lines",
        paint: { "line-color": "#34d399", "line-width": 1.5, "line-opacity": 0.6, "line-dasharray": [3, 3] },
      });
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
      map.addLayer({
        id: "aircraft",
        type: "symbol",
        source: "aircraft",
        layout: {
          "icon-image": "plane",
          "icon-size": ["interpolate", ["linear"], ["zoom"], 8, 0.55, 14, 0.9],
          "icon-rotate": ["get", "track"],
          "icon-rotation-alignment": "map",
          "icon-allow-overlap": true,
          "symbol-sort-key": ["get", "rank"],
          "text-field": ["step", ["zoom"], "", 10, ["get", "callsign"]],
          "text-font": ["Noto Sans Bold"],
          "text-size": 11,
          "text-offset": [0, 1.4],
          "text-anchor": "top",
          "text-optional": true,
        },
        paint: {
          "icon-color": ["get", "color"],
          "icon-halo-color": "#020617",
          "icon-halo-width": 1,
          "text-color": ["get", "color"],
          "text-halo-color": "#020617",
          "text-halo-width": 1.5,
        },
      });
    });

    // Click an aircraft for details.
    const popup = new maplibregl.Popup({ closeButton: false, offset: 14, className: "aircraft-popup" });
    map.on("click", "aircraft", (e) => {
      const f = e.features?.[0];
      if (!f || f.geometry.type !== "Point") return;
      const { id, perf, callsign, detail } = f.properties as { id: string; perf: boolean; callsign: string; detail: string };
      const el = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = callsign;
      const sub = document.createElement("div");
      sub.textContent = detail;
      el.append(title, sub);
      if (perf && selectRef.current) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "aircraft-popup-action";
        btn.textContent = `${selectRef.current.label} →`;
        btn.onclick = () => {
          popup.remove();
          selectRef.current?.onSelect(id);
        };
        el.append(btn);
      }
      popup.setLngLat(f.geometry.coordinates as [number, number]).setDOMContent(el).addTo(map);
    });
    map.on("mouseenter", "aircraft", () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", "aircraft", () => {
      map.getCanvas().style.cursor = "";
    });

    // Move aircraft between polls by dead reckoning, but only while the map
    // is on screen: each update redraws the WebGL canvas.
    let onScreen = true;
    const visibility = new IntersectionObserver((entries) => {
      onScreen = entries.some((e) => e.isIntersecting);
    });
    visibility.observe(container.current);
    const timer = setInterval(() => {
      if (!onScreen || document.hidden) return;
      const src = map.getSource("aircraft") as GeoJSONSource | undefined;
      if (src && trafficRef.current) src.setData(aircraftGeoJson(trafficRef.current, Date.now(), speedRef.current));
    }, 1000);

    return () => {
      visibility.disconnect();
      clearInterval(timer);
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
      (map.getSource("approach-lines") as GeoJSONSource | undefined)?.setData(approachLines(airport, activeEnds));
    };
    if (map.getSource("runways")) update();
    else map.once("style.load", update);
  }, [airport, activeEnds]);

  useEffect(() => {
    selectRef.current = onAircraftSelect;
  }, [onAircraftSelect]);

  // A new speed unit: redraw the popup texts.
  useEffect(() => {
    speedRef.current = formatSpeed;
    const src = mapRef.current?.getSource("aircraft") as GeoJSONSource | undefined;
    src?.setData(aircraftGeoJson(trafficRef.current, Date.now(), formatSpeed));
  }, [formatSpeed]);

  // New traffic snapshot: remember it for the animation loop and draw it now.
  useEffect(() => {
    trafficRef.current = traffic;
    const src = mapRef.current?.getSource("aircraft") as GeoJSONSource | undefined;
    src?.setData(aircraftGeoJson(traffic, Date.now(), speedRef.current));
  }, [traffic]);

  return <div ref={container} className="h-full min-h-[360px] w-full" />;
}
