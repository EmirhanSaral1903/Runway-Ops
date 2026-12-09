import "server-only";
import { cacheLife } from "next/cache";
import { normalizeMetar, type AwcMetar } from "./metar";
import type { Metar } from "./types";
import { normalizeTaf, type AwcTaf, type Taf } from "./taf";

const AWC_URL = "https://aviationweather.gov/api/data/metar";

/**
 * Latest METAR for an airport from aviationweather.gov, cached for a few
 * minutes so we stay well within the upstream rate limits.
 * Returns null when the station has no recent report.
 */
export async function getMetar(icao: string): Promise<Metar | null> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 900 });

  const res = await fetch(`${AWC_URL}?ids=${encodeURIComponent(icao)}&format=json`, {
    headers: { "User-Agent": "RunwayOps/0.1 (educational project)" },
  });
  if (res.status === 204) return null;
  if (!res.ok) throw new Error(`aviationweather.gov responded ${res.status}`);
  const text = await res.text();
  if (!text.trim()) return null;
  const list = JSON.parse(text) as AwcMetar[];
  return list.length ? normalizeMetar(list[0]) : null;
}

const AWC_TAF_URL = "https://aviationweather.gov/api/data/taf";

/**
 * Latest TAF for an airport. TAFs are issued every 6 hours (amended when
 * needed), so a 30-minute cache is plenty. Returns null when none exists.
 */
export async function getTaf(icao: string): Promise<Taf | null> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 1800, expire: 3600 });

  const res = await fetch(`${AWC_TAF_URL}?ids=${encodeURIComponent(icao)}&format=json`, {
    headers: { "User-Agent": "RunwayOps/0.1 (educational project)" },
  });
  if (res.status === 204) return null;
  if (!res.ok) throw new Error(`aviationweather.gov responded ${res.status}`);
  const text = await res.text();
  if (!text.trim()) return null;
  const list = JSON.parse(text) as AwcTaf[];
  return list.length ? normalizeTaf(list[0]) : null;
}

/**
 * METARs from the last 24 hours, oldest first. New reports arrive every
 * 30–60 minutes, so a 10-minute cache is enough.
 */
export async function getMetarHistory(icao: string): Promise<Metar[]> {
  "use cache";
  cacheLife({ stale: 120, revalidate: 600, expire: 1800 });

  const res = await fetch(`${AWC_URL}?ids=${encodeURIComponent(icao)}&format=json&hours=24`, {
    headers: { "User-Agent": "RunwayOps/0.1 (educational project)" },
  });
  if (res.status === 204) return [];
  if (!res.ok) throw new Error(`aviationweather.gov responded ${res.status}`);
  const text = await res.text();
  if (!text.trim()) return [];
  const list = JSON.parse(text) as AwcMetar[];
  return list.map(normalizeMetar).sort((a, b) => a.observedAt.localeCompare(b.observedAt));
}
