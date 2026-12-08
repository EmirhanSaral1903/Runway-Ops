import type { Metar } from "./types";

/** Shape of a record returned by https://aviationweather.gov/api/data/metar?format=json */
export interface AwcMetar {
  icaoId: string;
  reportTime?: string;
  obsTime?: number;
  rawOb: string;
  wdir?: number | string | null;
  wspd?: number | null;
  wgst?: number | null;
  temp?: number | null;
  dewp?: number | null;
  altim?: number | null;
  visib?: number | string | null;
  fltCat?: string | null;
  clouds?: { cover: string; base?: number | null }[];
}

export function normalizeMetar(m: AwcMetar): Metar {
  const windDir = typeof m.wdir === "number" ? m.wdir : null;
  const observedAt = m.reportTime
    ? new Date(m.reportTime).toISOString()
    : m.obsTime
      ? new Date(m.obsTime * 1000).toISOString()
      : new Date().toISOString();
  return {
    icao: m.icaoId,
    raw: m.rawOb,
    observedAt,
    windDir,
    windSpeedKt: m.wspd ?? 0,
    windGustKt: m.wgst ?? null,
    tempC: m.temp ?? null,
    dewpointC: m.dewp ?? null,
    altimeterHpa: m.altim ?? null,
    visibility: m.visib === undefined || m.visib === null ? null : String(m.visib),
    flightCategory: m.fltCat ?? null,
    clouds: (m.clouds ?? []).map((c) => ({ cover: c.cover, baseFt: c.base ?? null })),
  };
}
