/**
 * Downloads the OurAirports open data set and builds a compact JSON file
 * with large/medium airports and their paved, open runways.
 *
 * Usage: npm run data:build
 * Source: https://ourairports.com/data/ (public domain)
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseCsv } from "../src/lib/csv";
import type { Airport, Runway, RunwayEnd } from "../src/lib/types";

const BASE = "https://davidmegginson.github.io/ourairports-data";
const OUT = resolve(__dirname, "../src/data/airports.json");

const num = (v: string): number | null => {
  if (v === undefined || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Initial great-circle bearing from point 1 to point 2, degrees true. */
function bearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const φ1 = toRad(lat1);
  const φ2 = toRad(lat2);
  const Δλ = toRad(lon2 - lon1);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const round = (n: number, digits = 6) => Math.round(n * 10 ** digits) / 10 ** digits;

async function fetchCsv(name: string) {
  const res = await fetch(`${BASE}/${name}`);
  if (!res.ok) throw new Error(`Failed to download ${name}: ${res.status}`);
  return parseCsv(await res.text());
}

async function main() {
  console.log("Downloading OurAirports data…");
  const [airportRows, runwayRows] = await Promise.all([
    fetchCsv("airports.csv"),
    fetchCsv("runways.csv"),
  ]);

  const runwaysByAirport = new Map<string, Runway[]>();
  for (const r of runwayRows) {
    if (r.closed === "1") continue;
    const leLat = num(r.le_latitude_deg);
    const leLon = num(r.le_longitude_deg);
    const heLat = num(r.he_latitude_deg);
    const heLon = num(r.he_longitude_deg);
    const length = num(r.length_ft);
    if (leLat === null || leLon === null || heLat === null || heLon === null || !length) continue;
    if (!r.le_ident || !r.he_ident) continue;
    // Skip helipads and water runways.
    if (/^H\d*$/i.test(r.le_ident) || /water/i.test(r.surface)) continue;

    // Derive headings from the threshold coordinates: the published
    // `*_heading_degT` fields are missing or several degrees off for ~2% of
    // runways (e.g. LTFM lists 174° for runways that are geometrically 179°).
    const leHeading = bearing(leLat, leLon, heLat, heLon);
    const heHeading = bearing(heLat, heLon, leLat, leLon);

    const le: RunwayEnd = {
      ident: r.le_ident,
      lat: round(leLat),
      lon: round(leLon),
      headingTrue: round(leHeading, 1),
      elevationFt: num(r.le_elevation_ft),
      displacedThresholdFt: num(r.le_displaced_threshold_ft) ?? 0,
    };
    const he: RunwayEnd = {
      ident: r.he_ident,
      lat: round(heLat),
      lon: round(heLon),
      headingTrue: round(heHeading, 1),
      elevationFt: num(r.he_elevation_ft),
      displacedThresholdFt: num(r.he_displaced_threshold_ft) ?? 0,
    };

    const runway: Runway = {
      id: `${le.ident}/${he.ident}`,
      lengthFt: length,
      widthFt: num(r.width_ft),
      surface: r.surface,
      lighted: r.lighted === "1",
      ends: [le, he],
    };
    const list = runwaysByAirport.get(r.airport_ident) ?? [];
    list.push(runway);
    runwaysByAirport.set(r.airport_ident, list);
  }

  const airports: Airport[] = [];
  for (const a of airportRows) {
    if (a.type !== "large_airport" && a.type !== "medium_airport") continue;
    const icao = a.icao_code || a.gps_code || a.ident;
    if (!/^[A-Z]{4}$/.test(icao)) continue;
    const runways = runwaysByAirport.get(a.ident);
    if (!runways?.length) continue;
    const lat = num(a.latitude_deg);
    const lon = num(a.longitude_deg);
    if (lat === null || lon === null) continue;

    airports.push({
      icao,
      iata: a.iata_code || null,
      name: a.name,
      city: a.municipality,
      country: a.iso_country,
      type: a.type,
      lat: round(lat),
      lon: round(lon),
      elevationFt: num(a.elevation_ft),
      runways: runways.sort((x, y) => y.lengthFt - x.lengthFt),
    });
  }

  airports.sort((x, y) => x.icao.localeCompare(y.icao));
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(airports));
  const runwayCount = airports.reduce((s, a) => s + a.runways.length, 0);
  console.log(`Wrote ${airports.length} airports / ${runwayCount} runways → ${OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
