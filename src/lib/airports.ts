import "server-only";
import data from "@/data/airports.json";
import type { Airport, AirportSummary } from "./types";
import { CITY_ALIASES, COUNTRY_ALIASES } from "./cityAliases";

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

/** Country names in English and Turkish (from Intl), normalised, by ISO code. */
const countryNames = (() => {
  const names = new Map<string, string[]>();
  const displays = ["en", "tr"].map((l) => new Intl.DisplayNames([l], { type: "region" }));
  for (const code of new Set(airports.map((a) => a.country))) {
    const list = new Set<string>();
    for (const d of displays) {
      try {
        const n = d.of(code);
        if (n && n !== code) list.add(normalize(n));
      } catch {
        // Not a region code Intl knows.
      }
    }
    names.set(code, [...list]);
  }
  return names;
})();

/** Countries whose English or Turkish name starts with the query (3+ letters). */
function matchingCountries(q: string): Set<string> {
  const out = new Set<string>();
  if (COUNTRY_ALIASES[q]) out.add(COUNTRY_ALIASES[q]);
  if (q.length < 3) return out;
  for (const [code, names] of countryNames) if (names.some((n) => n.startsWith(q))) out.add(code);
  return out;
}

/**
 * Rank airports by how well they match the query: exact codes first, then
 * prefix matches on name/city, then substring matches. Large airports win ties.
 */
export function searchAirports(query: string, limit = 8): AirportSummary[] {
  const q = normalize(query.trim());
  if (q.length < 2) return [];
  const upper = query.trim().toUpperCase();

  // "Londra" → "london", "NYC" → "new york".
  const alias = CITY_ALIASES[q] ?? null;
  const countries = matchingCountries(q);

  const scored: { a: Airport; score: number }[] = [];
  for (const { airport: a, name, city } of index) {
    let score = 0;
    if (a.icao === upper) score = 100;
    else if (a.iata === upper) score = 95;
    else if (alias && city === alias) score = 65;
    else if (a.icao.startsWith(upper)) score = 70;
    else if (city.startsWith(q)) score = 60;
    else if (name.startsWith(q)) score = 55;
    else if (alias && (city.startsWith(alias) || name.includes(alias))) score = 50;
    else if (city.includes(q) || name.includes(q)) score = 30;
    // A country search lists its large airports, the ones with more and
    // longer runways (usually the busiest) first.
    else if (countries.has(a.country) && a.type === "large_airport") {
      const longest = Math.max(0, ...a.runways.map((r) => r.lengthFt));
      score = 20 + Math.min(a.runways.length, 6) + Math.min(longest, 19_999) / 20_000;
    }
    if (score === 0) continue;
    if (a.type === "large_airport") score += 10;
    scored.push({ a, score });
  }

  return scored
    .sort((x, y) => y.score - x.score || x.a.icao.localeCompare(y.a.icao))
    .slice(0, limit)
    .map(({ a }) => toSummary(a));
}
