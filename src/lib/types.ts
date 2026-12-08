/** A single runway end (threshold), e.g. "35R". */
export interface RunwayEnd {
  ident: string;
  lat: number;
  lon: number;
  /** True heading in degrees. */
  headingTrue: number;
  elevationFt: number | null;
  displacedThresholdFt: number;
}

/** A physical runway with two ends. */
export interface Runway {
  id: string;
  lengthFt: number;
  widthFt: number | null;
  surface: string;
  lighted: boolean;
  ends: [RunwayEnd, RunwayEnd];
}

export interface Airport {
  icao: string;
  iata: string | null;
  name: string;
  city: string;
  country: string;
  type: "large_airport" | "medium_airport";
  lat: number;
  lon: number;
  elevationFt: number | null;
  runways: Runway[];
}

/** Lightweight record used for search results. */
export interface AirportSummary {
  icao: string;
  iata: string | null;
  name: string;
  city: string;
  country: string;
  type: Airport["type"];
}

export interface Metar {
  icao: string;
  raw: string;
  observedAt: string;
  /** Wind direction in degrees true, or null when variable (VRB). */
  windDir: number | null;
  windSpeedKt: number;
  windGustKt: number | null;
  tempC: number | null;
  dewpointC: number | null;
  altimeterHpa: number | null;
  visibility: string | null;
  flightCategory: string | null;
  clouds: { cover: string; baseFt: number | null }[];
}
