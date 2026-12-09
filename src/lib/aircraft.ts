/**
 * Simplified performance data for common airliners.
 *
 * Masses, wing areas and engine thrust are approximate public figures
 * (manufacturer brochures / type certificate data). Lift coefficients are
 * typical values for take-off and landing flap settings. The reference
 * field lengths are approximate published values at the stated reference
 * condition and are used to calibrate the physics model — they are NOT
 * certified data. Educational use only.
 */
export interface AircraftType {
  /** ICAO type designator. */
  code: string;
  name: string;
  /** Maximum take-off mass, kg. */
  mtow: number;
  /** Maximum landing mass, kg. */
  mlw: number;
  /** Operating empty mass, kg. */
  oew: number;
  /** Wing reference area, m². */
  wingArea: number;
  /** Total static thrust, N. */
  staticThrust: number;
  /** Max lift coefficient, take-off flaps. */
  clMaxTakeoff: number;
  /** Max lift coefficient, landing flaps. */
  clMaxLanding: number;
  /** Published take-off field length at MTOW, ISA, sea level, m. */
  refTakeoffFieldLength: number;
  /** Published landing field length at MLW, sea level, dry, m. */
  refLandingFieldLength: number;
}

export const AIRCRAFT_TYPES: AircraftType[] = [
  {
    code: "A20N",
    name: "Airbus A320neo",
    mtow: 79_000,
    mlw: 67_400,
    oew: 44_300,
    wingArea: 122.6,
    staticThrust: 2 * 120_600,
    clMaxTakeoff: 2.4,
    clMaxLanding: 2.9,
    refTakeoffFieldLength: 1_950,
    refLandingFieldLength: 1_500,
  },
  {
    code: "A21N",
    name: "Airbus A321neo",
    mtow: 97_000,
    mlw: 79_200,
    oew: 50_100,
    wingArea: 122.6,
    staticThrust: 2 * 143_000,
    clMaxTakeoff: 2.6,
    clMaxLanding: 3.0,
    refTakeoffFieldLength: 2_200,
    refLandingFieldLength: 1_750,
  },
  {
    code: "B738",
    name: "Boeing 737-800",
    mtow: 79_016,
    mlw: 66_361,
    oew: 41_413,
    wingArea: 124.6,
    staticThrust: 2 * 121_400,
    clMaxTakeoff: 2.3,
    clMaxLanding: 2.8,
    refTakeoffFieldLength: 2_300,
    refLandingFieldLength: 1_630,
  },
  {
    code: "B38M",
    name: "Boeing 737 MAX 8",
    mtow: 82_191,
    mlw: 69_309,
    oew: 45_070,
    wingArea: 127,
    staticThrust: 2 * 130_000,
    clMaxTakeoff: 2.3,
    clMaxLanding: 2.8,
    refTakeoffFieldLength: 2_500,
    refLandingFieldLength: 1_600,
  },
  {
    code: "BCS3",
    name: "Airbus A220-300",
    mtow: 70_900,
    mlw: 61_000,
    oew: 37_080,
    wingArea: 112.3,
    staticThrust: 2 * 103_600,
    clMaxTakeoff: 2.4,
    clMaxLanding: 2.9,
    refTakeoffFieldLength: 1_890,
    refLandingFieldLength: 1_494,
  },
  {
    code: "E190",
    name: "Embraer E190",
    mtow: 51_800,
    mlw: 44_000,
    oew: 28_080,
    wingArea: 92.5,
    staticThrust: 2 * 82_300,
    clMaxTakeoff: 2.3,
    clMaxLanding: 2.8,
    refTakeoffFieldLength: 2_056,
    refLandingFieldLength: 1_244,
  },
  {
    code: "A333",
    name: "Airbus A330-300",
    mtow: 242_000,
    mlw: 187_000,
    oew: 129_400,
    wingArea: 361.6,
    staticThrust: 2 * 316_000,
    clMaxTakeoff: 2.3,
    clMaxLanding: 2.8,
    refTakeoffFieldLength: 2_770,
    refLandingFieldLength: 1_750,
  },
  {
    code: "A359",
    name: "Airbus A350-900",
    mtow: 283_000,
    mlw: 207_000,
    oew: 142_400,
    wingArea: 442,
    staticThrust: 2 * 374_000,
    clMaxTakeoff: 2.3,
    clMaxLanding: 2.8,
    refTakeoffFieldLength: 2_600,
    refLandingFieldLength: 1_800,
  },
  {
    code: "B789",
    name: "Boeing 787-9",
    mtow: 254_011,
    mlw: 192_777,
    oew: 128_850,
    wingArea: 377,
    staticThrust: 2 * 320_000,
    clMaxTakeoff: 2.3,
    clMaxLanding: 2.8,
    refTakeoffFieldLength: 2_800,
    refLandingFieldLength: 1_750,
  },
  {
    code: "B77W",
    name: "Boeing 777-300ER",
    mtow: 351_534,
    mlw: 251_290,
    oew: 167_800,
    wingArea: 427.8,
    staticThrust: 2 * 513_000,
    clMaxTakeoff: 2.3,
    clMaxLanding: 2.8,
    refTakeoffFieldLength: 3_050,
    refLandingFieldLength: 1_860,
  },
];

export function getAircraftType(code: string): AircraftType | undefined {
  return AIRCRAFT_TYPES.find((t) => t.code === code);
}

/** ADS-B type designators mapped to the closest modelled type. */
const TYPE_FAMILIES: Record<string, string> = {
  A319: "A20N", A320: "A20N", A20N: "A20N", A19N: "A20N",
  A321: "A21N", A21N: "A21N",
  B736: "B738", B737: "B738", B738: "B738", B739: "B738",
  B37M: "B38M", B38M: "B38M", B39M: "B38M", B3XM: "B38M",
  BCS1: "BCS3", BCS3: "BCS3",
  E170: "E190", E75L: "E190", E75S: "E190", E190: "E190", E195: "E190", E290: "E190", E295: "E190",
  A332: "A333", A333: "A333", A338: "A333", A339: "A333",
  A359: "A359", A35K: "A359",
  B788: "B789", B789: "B789", B78X: "B789",
  B772: "B77W", B773: "B77W", B77L: "B77W", B77W: "B77W", B779: "B77W",
};

/**
 * Closest modelled type for an ICAO type designator seen in ADS-B data
 * (same family / similar size), or null when there is no sensible match.
 */
export function matchAircraftType(icaoType: string | null): AircraftType | null {
  if (!icaoType) return null;
  const code = TYPE_FAMILIES[icaoType.toUpperCase()];
  return code ? (getAircraftType(code) ?? null) : null;
}
