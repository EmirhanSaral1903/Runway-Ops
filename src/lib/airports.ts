import "server-only";
import data from "@/data/airports.json";
import type { Airport, AirportSummary } from "./types";

const airports = data as Airport[];
const byIcao = new Map(airports.map((a) => [a.icao, a]));

export function getAirport(icao: string): Airport | null {
  return byIcao.get(icao.toUpperCase()) ?? null;
}

export function toSummary(a: Airport): AirportSummary {
  return { icao: a.icao, iata: a.iata, name: a.name, city: a.city, country: a.country, type: a.type };
}

export function getStats() {
  return {
    airports: airports.length,
    runways: airports.reduce((sum, a) => sum + a.runways.length, 0),
  };
}

/** Fold case and strip diacritics so "istanbul" matches "İstanbul". */
export function normalize(s: string): string {
  return s
    .toLocaleLowerCase("en")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ı/g, "i");
}

const index = airports.map((a) => ({
  airport: a,
  name: normalize(a.name),
  city: normalize(a.city ?? ""),
}));

/**
 * Rank airports by how well they match the query: exact codes first, then
 * prefix matches on name/city, then substring matches. Large airports win ties.
 */
export function searchAirports(query: string, limit = 8): AirportSummary[] {
  const q = normalize(query.trim());
  if (q.length < 2) return [];
  const upper = query.trim().toUpperCase();

  const scored: { a: Airport; score: number }[] = [];
  for (const { airport: a, name, city } of index) {
    let score = 0;
    if (a.icao === upper) score = 100;
    else if (a.iata === upper) score = 95;
    else if (a.icao.startsWith(upper)) score = 70;
    else if (city.startsWith(q)) score = 60;
    else if (name.startsWith(q)) score = 55;
    else if (city.includes(q) || name.includes(q)) score = 30;
    if (score === 0) continue;
    if (a.type === "large_airport") score += 10;
    scored.push({ a, score });
  }

  return scored
    .sort((x, y) => y.score - x.score || x.a.icao.localeCompare(y.a.icao))
    .slice(0, limit)
    .map(({ a }) => toSummary(a));
}
