import "server-only";
import { cacheLife } from "next/cache";
import { boundingBox, type Aircraft, type TrafficSnapshot } from "./traffic";

const RADIUS_NM = 25;
const USER_AGENT = "RunwayOps/0.1 (educational project)";
// adsb.lol is usually fast but occasionally slow; OpenSky tends to stall
// requests from cloud IPs, so it gets a short budget as the fallback.
const ADSB_LOL_TIMEOUT_MS = 9000;
const OPENSKY_TIMEOUT_MS = 4000;
/** Positions older than this are dropped rather than shown in the wrong place. */
export const MAX_POSITION_AGE_S = 45;

/** Shape of an aircraft in the adsb.lol / readsb v2 API. */
interface ReadsbAircraft {
  hex: string;
  flight?: string;
  r?: string;
  t?: string;
  lat?: number;
  lon?: number;
  alt_baro?: number | "ground";
  gs?: number;
  track?: number;
  baro_rate?: number;
  geom_rate?: number;
  seen_pos?: number;
  /** ADS-B emitter category; C* are surface vehicles and fixed obstacles. */
  category?: string;
}

/** Pseudo-types some feeders use for ground stations rather than aircraft. */
const NON_AIRCRAFT_TYPES = new Set(["TWR", "GND", "SERV", "EMER"]);

export function fromReadsb(a: ReadsbAircraft): Aircraft | null {
  if (typeof a.lat !== "number" || typeof a.lon !== "number") return null;
  if (a.category?.startsWith("C") || (a.t && NON_AIRCRAFT_TYPES.has(a.t))) return null;
  const onGround = a.alt_baro === "ground";
  return {
    id: a.hex,
    callsign: a.flight?.trim() || null,
    type: a.t ?? null,
    registration: a.r ?? null,
    lat: a.lat,
    lon: a.lon,
    altitudeFt: typeof a.alt_baro === "number" ? a.alt_baro : onGround ? 0 : null,
    onGround,
    groundSpeedKt: a.gs ?? null,
    trackDeg: a.track ?? null,
    verticalRateFpm: a.baro_rate ?? a.geom_rate ?? null,
    ageSec: a.seen_pos ?? 0,
  };
}

/**
 * OpenSky state vector (array). Indices per
 * https://openskynetwork.github.io/opensky-api/rest.html#all-state-vectors
 */
export type OpenSkyState = [
  string, // 0 icao24
  string | null, // 1 callsign
  string, // 2 origin_country
  number | null, // 3 time_position
  number, // 4 last_contact
  number | null, // 5 longitude
  number | null, // 6 latitude
  number | null, // 7 baro_altitude (m)
  boolean, // 8 on_ground
  number | null, // 9 velocity (m/s)
  number | null, // 10 true_track
  number | null, // 11 vertical_rate (m/s)
  ...unknown[],
];

export function fromOpenSky(s: OpenSkyState, now: number): Aircraft | null {
  const [icao24, callsign, , timePosition, , lon, lat, baroAltM, onGround, velocity, track, vRate] = s;
  if (lat === null || lon === null) return null;
  return {
    id: icao24,
    callsign: callsign?.trim() || null,
    type: null,
    registration: null,
    lat,
    lon,
    altitudeFt: baroAltM !== null ? baroAltM * 3.28084 : onGround ? 0 : null,
    onGround,
    groundSpeedKt: velocity !== null ? velocity * 1.94384 : null,
    trackDeg: track,
    verticalRateFpm: vRate !== null ? vRate * 196.85 : null,
    ageSec: timePosition !== null ? Math.max(0, now - timePosition) : 0,
  };
}

async function getJson(url: string, timeoutMs: number): Promise<unknown> {
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`${new URL(url).host} responded ${res.status}`);
  const type = res.headers.get("content-type") ?? "";
  // Some networks answer blocked hosts with an HTML notice page.
  if (!type.includes("json")) throw new Error(`${new URL(url).host} returned ${type || "non-JSON"}`);
  return res.json();
}

async function fromAdsbLol(lat: number, lon: number): Promise<Aircraft[]> {
  const data = (await getJson(
    `https://api.adsb.lol/v2/point/${lat.toFixed(4)}/${lon.toFixed(4)}/${RADIUS_NM}`,
    ADSB_LOL_TIMEOUT_MS,
  )) as { ac?: ReadsbAircraft[] };
  return (data.ac ?? []).map(fromReadsb).filter((a): a is Aircraft => a !== null);
}

async function fromOpenSkyApi(lat: number, lon: number): Promise<Aircraft[]> {
  const b = boundingBox(lat, lon, RADIUS_NM);
  const qs = new URLSearchParams({
    lamin: b.lamin.toFixed(4),
    lomin: b.lomin.toFixed(4),
    lamax: b.lamax.toFixed(4),
    lomax: b.lomax.toFixed(4),
  });
  const data = (await getJson(`https://opensky-network.org/api/states/all?${qs}`, OPENSKY_TIMEOUT_MS)) as {
    time: number;
    states: OpenSkyState[] | null;
  };
  return (data.states ?? []).map((s) => fromOpenSky(s, data.time)).filter((a): a is Aircraft => a !== null);
}

/**
 * Aircraft within ~25 NM of an airport. Tries adsb.lol first (no key,
 * generous limits) and falls back to OpenSky. Cached briefly so many
 * visitors share one upstream request.
 */
export async function getTraffic(icao: string, lat: number, lon: number): Promise<TrafficResult> {
  "use cache";

  const errors: string[] = [];
  for (const [source, load] of [
    ["adsb.lol", fromAdsbLol],
    ["opensky", fromOpenSkyApi],
  ] as const) {
    try {
      const aircraft = (await load(lat, lon)).filter((a) => a.ageSec <= MAX_POSITION_AGE_S);
      cacheLife({ stale: 5, revalidate: 15, expire: 60 });
      return { ok: true, snapshot: { icao, source, fetchedAt: new Date().toISOString(), aircraft } };
    } catch (err) {
      errors.push(`${source}: ${describeError(err)}`);
    }
  }
  // Returned rather than thrown so the reason survives production error
  // masking. Failures are cached only a few seconds so a retry can succeed
  // soon, while still shielding the providers from a burst of requests.
  cacheLife({ stale: 0, revalidate: 3, expire: 10 });
  return { ok: false, errors };
}

export type TrafficResult = { ok: true; snapshot: TrafficSnapshot } | { ok: false; errors: string[] };

/** Short reason for a failed request, including network-level causes. */
function describeError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  if (err.name === "TimeoutError") return "timed out";
  const cause = (err as Error & { cause?: { code?: string; message?: string } }).cause;
  return cause?.code ?? cause?.message ?? err.message;
}
