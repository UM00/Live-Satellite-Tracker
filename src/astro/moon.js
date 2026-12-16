// moon.js - where the Moon is, and how much of it is lit.
//
// The Moon's real motion is messy: the Sun tugs on its orbit all the time, so
// its position is a steady drift plus many wobbles, each with its own period.
// The biggest (6.3 deg) is the orbit being an ellipse; the next (1.3 deg,
// "evection") is the Sun stretching that ellipse. We use the series from Jean
// Meeus, "Astronomical Algorithms" (2nd ed., ch. 47): 60 wobbles in
// longitude and distance, 60 in latitude, a cut-down of the ELP-2000/82 lunar
// theory, good to about 10" (0.003 deg). An ISS transit of the Moon needs
// that: the Moon is only 0.5 deg wide, and a 0.2 deg error (what a short
// formula gives) would move the place to stand by 2-3 km.
//
// Each wobble is a sine of a mix of four angles that turn at different rates:
//   D   the Moon's distance from the Sun along the sky (new Moon -> new Moon)
//   M   the Sun's place on Earth's orbit (the year)
//   M'  the Moon's place on its own ellipse (perigee -> perigee)
//   F   the Moon's distance from where its orbit crosses the ecliptic
//
// ONE BIG DIFFERENCE FROM THE STARS: the Moon is close. It's 60 Earth radii
// away, so where you stand on Earth shifts it against the stars by up to a
// degree (two Moon widths). That's PARALLAX, and it's why we return the Moon's
// position in km, and work out its direction from YOUR spot, not Earth's centre.

import { centuriesTT, eclipticToTEME, nutation } from './nutation.js';

const DEG = Math.PI / 180;
const MOON_RADIUS_KM = 1737.4;

// Longitude (1e-6 deg) and distance (1e-3 km) terms: D, M, M', F, sum-l, sum-r.
const LR = [
  [0, 0, 1, 0, 6288774, -20905355], [2, 0, -1, 0, 1274027, -3699111], [2, 0, 0, 0, 658314, -2955968],
  [0, 0, 2, 0, 213618, -569925], [0, 1, 0, 0, -185116, 48888], [0, 0, 0, 2, -114332, -3149],
  [2, 0, -2, 0, 58793, 246158], [2, -1, -1, 0, 57066, -152138], [2, 0, 1, 0, 53322, -170733],
  [2, -1, 0, 0, 45758, -204586], [0, 1, -1, 0, -40923, -129620], [1, 0, 0, 0, -34720, 108743],
  [0, 1, 1, 0, -30383, 104755], [2, 0, 0, -2, 15327, 10321], [0, 0, 1, 2, -12528, 0],
  [0, 0, 1, -2, 10980, 79661], [4, 0, -1, 0, 10675, -34782], [0, 0, 3, 0, 10034, -23210],
  [4, 0, -2, 0, 8548, -21636], [2, 1, -1, 0, -7888, 24208], [2, 1, 0, 0, -6766, 30824],
  [1, 0, -1, 0, -5163, -8379], [1, 1, 0, 0, 4987, -16675], [2, -1, 1, 0, 4036, -12831],
  [2, 0, 2, 0, 3994, -10445], [4, 0, 0, 0, 3861, -11650], [2, 0, -3, 0, 3665, 14403],
  [0, 1, -2, 0, -2689, -7003], [2, 0, -1, 2, -2602, 0], [2, -1, -2, 0, 2390, 10056],
  [1, 0, 1, 0, -2348, 6322], [2, -2, 0, 0, 2236, -9884], [0, 1, 2, 0, -2120, 5751],
  [0, 2, 0, 0, -2069, 0], [2, -2, -1, 0, 2048, -4950], [2, 0, 1, -2, -1773, 4130],
  [2, 0, 0, 2, -1595, 0], [4, -1, -1, 0, 1215, -3958], [0, 0, 2, 2, -1110, 0],
  [3, 0, -1, 0, -892, 3258], [2, 1, 1, 0, -810, 2616], [4, -1, -2, 0, 759, -1897],
  [0, 2, -1, 0, -713, -2117], [2, 2, -1, 0, -700, 2354], [2, 1, -2, 0, 691, 0],
  [2, -1, 0, -2, 596, 0], [4, 0, 1, 0, 549, -1423], [0, 0, 4, 0, 537, -1117],
  [4, -1, 0, 0, 520, -1571], [1, 0, -2, 0, -487, -1739], [2, 1, 0, -2, -399, 0],
  [0, 0, 2, -2, -381, -4421], [1, 1, 1, 0, 351, 0], [3, 0, -2, 0, -340, 0],
  [4, 0, -3, 0, 330, 0], [2, -1, 2, 0, 327, 0], [0, 2, 1, 0, -323, 1165],
  [1, 1, -1, 0, 299, 0], [2, 0, 3, 0, 294, 0], [2, 0, -1, -2, 0, 8752],
];

// Latitude terms (1e-6 deg): D, M, M', F, sum-b.
const B = [
  [0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237],
  [2, 0, -1, 1, 55413], [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198],
  [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822], [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324],
  [2, 0, 1, 1, 4200], [2, 1, 0, -1, -3359], [2, -1, -1, 1, 2463], [2, -1, 0, 1, 2211],
  [2, -1, -1, -1, 2065], [0, 1, -1, -1, -1870], [4, 0, -1, -1, 1828], [0, 1, 0, 1, -1794],
  [0, 0, 0, 3, -1749], [0, 1, -1, 1, -1565], [1, 0, 0, 1, -1491], [0, 1, 1, 1, -1475],
  [0, 1, 1, -1, -1410], [0, 1, 0, -1, -1344], [1, 0, 0, -1, -1335], [0, 0, 3, 1, 1107],
  [4, 0, 0, -1, 1021], [4, 0, -1, 1, 833], [0, 0, 1, -3, 777], [4, 0, -2, 1, 671],
  [2, 0, 0, -3, 607], [2, 0, 2, -1, 596], [2, -1, 1, -1, 491], [2, 0, -2, 1, -451],
  [0, 0, 3, -1, 439], [2, 0, 2, 1, 422], [2, 0, -3, -1, 421], [2, 1, -1, 1, -366],
  [2, 1, 0, 1, -351], [4, 0, 0, 1, 331], [2, -1, 1, 1, 315], [2, -2, 0, -1, 302],
  [0, 0, 1, 3, -283], [2, 1, 1, -1, -229], [1, 1, 0, -1, 223], [1, 1, 0, 1, 223],
  [0, 1, -2, -1, -220], [2, 1, -1, -1, -220], [1, 0, 1, 1, -185], [2, -1, -2, -1, 181],
  [0, 1, 2, 1, -177], [4, 0, -2, -1, 176], [4, -1, -1, -1, 166], [1, 0, 1, -1, -164],
  [4, 0, 1, -1, 132], [1, 0, -1, -1, -119], [4, -1, 0, -1, 115], [2, -2, 0, 1, 107],
];

/**
 * The Moon's position from Earth's centre, km, in SGP4's TEME frame (the frame
 * satellite positions and sunDirection are in, turned to the ground by GMST),
 * plus its distance.
 */
export function moonPosition(date) {
  const T = centuriesTT(date);
  const T2 = T * T, T3 = T2 * T, T4 = T3 * T;
  // The four angles (deg), and the Moon's mean longitude.
  const Lp = 218.3164477 + 481267.88123421 * T - 0.0015786 * T2 + T3 / 538841 - T4 / 65194000;
  const D = 297.8501921 + 445267.1114034 * T - 0.0018819 * T2 + T3 / 545868 - T4 / 113065000;
  const M = 357.5291092 + 35999.0502909 * T - 0.0001536 * T2 + T3 / 24490000;
  const Mp = 134.9633964 + 477198.8675055 * T + 0.0087414 * T2 + T3 / 69699 - T4 / 14712000;
  const F = 93.2720950 + 483202.0175233 * T - 0.0036539 * T2 - T3 / 3526000 + T4 / 863310000;
  // Earth's orbit is slowly getting rounder, which weakens the terms that involve the Sun's place (M).
  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  const eFactor = (m) => (m === 0 ? 1 : Math.abs(m) === 1 ? E : E * E);

  let sl = 0, sr = 0, sb = 0;
  for (const [d, m, mp, f, l, r] of LR) {
    const arg = (d * D + m * M + mp * Mp + f * F) * DEG, e = eFactor(m);
    sl += l * e * Math.sin(arg);
    sr += r * e * Math.cos(arg);
  }
  for (const [d, m, mp, f, b] of B) sb += b * eFactor(m) * Math.sin((d * D + m * M + mp * Mp + f * F) * DEG);
  // Small extra pulls: Venus (A1), Jupiter (A2), and Earth's flattening (the L' terms).
  const A1 = (119.75 + 131.849 * T) * DEG, A2 = (53.09 + 479264.290 * T) * DEG, A3 = (313.45 + 481266.484 * T) * DEG;
  sl += 3958 * Math.sin(A1) + 1962 * Math.sin((Lp - F) * DEG) + 318 * Math.sin(A2);
  sb += -2235 * Math.sin(Lp * DEG) + 382 * Math.sin(A3) + 175 * Math.sin(A1 - F * DEG) + 175 * Math.sin(A1 + F * DEG)
    + 127 * Math.sin((Lp - Mp) * DEG) - 115 * Math.sin((Lp + Mp) * DEG);

  const nut = nutation(T);
  const lambda = (Lp + sl / 1e6) * DEG + nut.dPsi;     // + nutation: measured from the true equinox
  const beta = (sb / 1e6) * DEG;
  const distanceKm = 385000.56 + sr / 1000;
  return { ...eclipticToTEME(lambda, beta, distanceKm, nut), distanceKm };
}

/** How big the Moon looks (its radius, deg) from `distanceKm` away. */
export const moonAngularRadius = (distanceKm) => Math.asin(MOON_RADIUS_KM / distanceKm) / DEG;

/**
 * How the Moon looks from a point (km, same frame as moonPosition), given the Sun's direction.
 * phaseAngle: Sun-Moon-you angle (0 = full, 180 = new); lit: fraction of the disc lit (0-1);
 * magnitude: roughly -12.7 at full, dimmer quickly as it thins (Allen's formula).
 */
export function moonPhase(moonPos, observerPos, sunDir) {
  // Seen from the Moon: toward the Sun (the Sun is 400x farther, so its direction barely changes) and toward you.
  const toYou = { x: observerPos.x - moonPos.x, y: observerPos.y - moonPos.y, z: observerPos.z - moonPos.z };
  const len = Math.hypot(toYou.x, toYou.y, toYou.z);
  const cos = (toYou.x * sunDir.x + toYou.y * sunDir.y + toYou.z * sunDir.z) / len;
  const phaseAngle = Math.acos(Math.min(1, Math.max(-1, cos))) / DEG;
  return {
    phaseAngle,
    lit: (1 + Math.cos(phaseAngle * DEG)) / 2,
    magnitude: -12.73 + 0.026 * phaseAngle + 4e-9 * phaseAngle ** 4,
  };
}

/** Words for the Moon's phase. `waxing`: growing (evening Moon) rather than shrinking. */
export function phaseName(lit, waxing) {
  if (lit < 0.03) return 'new Moon';
  if (lit > 0.97) return 'full Moon';
  const grow = waxing ? 'waxing' : 'waning';
  if (lit < 0.4) return `${grow} crescent`;
  if (lit <= 0.6) return waxing ? 'first quarter' : 'last quarter';
  return `${grow} gibbous`;
}
