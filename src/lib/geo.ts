const EARTH_RADIUS_M = 6_371_000;
export const FT_TO_M = 0.3048;

export const ftToM = (ft: number) => ft * FT_TO_M;

/**
 * Project lat/lon to local planar metres around a reference point
 * (equirectangular — accurate enough at airport scale).
 * x grows east, y grows north.
 */
export function toLocalMeters(lat: number, lon: number, refLat: number, refLon: number) {
  const rad = Math.PI / 180;
  return {
    x: (lon - refLon) * rad * EARTH_RADIUS_M * Math.cos(refLat * rad),
    y: (lat - refLat) * rad * EARTH_RADIUS_M,
  };
}

/** Inverse of toLocalMeters. */
export function fromLocalMeters(x: number, y: number, refLat: number, refLon: number) {
  const rad = Math.PI / 180;
  return {
    lat: refLat + y / (EARTH_RADIUS_M * rad),
    lon: refLon + x / (EARTH_RADIUS_M * rad * Math.cos(refLat * rad)),
  };
}

/** Format a heading as a zero-padded 3-digit string, e.g. 7 → "007". */
export const fmtHeading = (deg: number) =>
  String(Math.round(((deg % 360) + 360) % 360) || 360).padStart(3, "0");
