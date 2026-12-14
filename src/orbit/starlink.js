// starlink.js - sorting Starlink satellites into their orbital "shells".
//
// SpaceX launches Starlink in shells: hundreds of satellites at one height
// and one tilt (inclination), spread around in many planes so that together
// they cover the latitudes the shell is meant for:
//   53 deg and 43 deg  the main shells: most of the world's population lives below 53 deg
//   70 deg             reaches further north and south
//   97.6 deg (polar)   crosses near both poles, so Alaska, Scandinavia and Antarctica get coverage
// Satellites lower than about 350 km are on their way somewhere: newly
// launched ones climbing to their shell, or old ones lowered to burn up.

const MU = 398600.4418;            // Earth's GM, km^3/s^2
const EARTH_RADIUS_KM = 6378.137;

/**
 * Average height (km) from MEAN_MOTION (orbits per day), by Kepler's third law:
 * the orbit's size a satisfies  a^3 = GM / n^2  (n in radians per second).
 * More laps a day means a smaller orbit.
 */
export function meanAltitudeKm(record) {
  const n = (record.MEAN_MOTION * 2 * Math.PI) / 86400;
  return Math.cbrt(MU / (n * n)) - EARTH_RADIUS_KM;
}

export const SHELLS = [
  { key: 'moving', label: 'Climbing or re-entering (below 350 km)', color: 0xff6b6b },
  { key: '53', label: '53° shell', color: 0x6ec6ff },
  { key: '43', label: '43° shell', color: 0xb69cff },
  { key: '70', label: '70° shell', color: 0x6fe3c1 },
  { key: 'polar', label: 'Polar shells (97°)', color: 0xffb36b },
  { key: 'other', label: 'Other', color: 0xb8c0cc },
];
const BY_KEY = Object.fromEntries(SHELLS.map((s) => [s.key, s]));

/** Which shell a Starlink record belongs to (one of SHELLS). */
export function shellOf(record) {
  if (meanAltitudeKm(record) < 350) return BY_KEY.moving;
  const inc = record.INCLINATION;
  if (inc >= 96) return BY_KEY.polar;
  if (Math.abs(inc - 70) < 1.5) return BY_KEY['70'];
  if (Math.abs(inc - 53) < 1.5) return BY_KEY['53'];
  if (Math.abs(inc - 43) < 1.5) return BY_KEY['43'];
  return BY_KEY.other;
}
