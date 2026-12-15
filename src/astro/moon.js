// moon.js - where the Moon is, and how much of it is lit.
//
// The "low precision" lunar formula from the Astronomical Almanac (section D):
// about 0.3 deg in position, plenty for a sky chart. The Moon's real motion is
// messy (the Sun tugs on its orbit), so its longitude is a steady drift plus
// six wobbles, each with its own period: the biggest (6.29 deg) is the orbit
// being an ellipse; the next (1.27 deg, "evection") is the Sun stretching it.
//
// ONE BIG DIFFERENCE FROM THE STARS: the Moon is close. It's 60 Earth radii
// away, so where you stand on Earth shifts it against the stars by up to a
// degree (two Moon widths). That's PARALLAX, and it's why we return the Moon's
// position in km, and work out its direction from YOUR spot, not Earth's centre.

import { daysSinceJ2000 } from './sidereal.js';
import { EARTH_RADIUS_KM } from './frames.js';

const DEG = Math.PI / 180;
const sinD = (deg) => Math.sin(deg * DEG);
const cosD = (deg) => Math.cos(deg * DEG);

/**
 * The Moon's position from Earth's centre, km, in the equatorial frame of date
 * (the same frame as SGP4's output and sunDirection), plus its distance.
 */
export function moonPosition(date) {
  const n = daysSinceJ2000(date);
  const T = n / 36525;
  const lambda = 218.32 + 481267.881 * T
    + 6.29 * sinD(135.0 + 477198.87 * T) - 1.27 * sinD(259.3 - 413335.36 * T)
    + 0.66 * sinD(235.7 + 890534.22 * T) + 0.21 * sinD(269.9 + 954397.74 * T)
    - 0.19 * sinD(357.5 + 35999.05 * T) - 0.11 * sinD(186.5 + 966404.03 * T);
  const beta = 5.13 * sinD(93.3 + 483202.02 * T) + 0.28 * sinD(228.2 + 960400.89 * T)
    - 0.28 * sinD(318.3 + 6003.15 * T) - 0.17 * sinD(217.6 - 407332.21 * T);
  // Horizontal parallax: the angle Earth's radius makes, seen from the Moon.
  const parallax = 0.9508 + 0.0518 * cosD(135.0 + 477198.87 * T) + 0.0095 * cosD(259.3 - 413335.36 * T)
    + 0.0078 * cosD(235.7 + 890534.22 * T) + 0.0028 * cosD(269.9 + 954397.74 * T);
  const distanceKm = EARTH_RADIUS_KM / sinD(parallax);
  // Ecliptic -> equatorial: tilt by Earth's axial tilt (as in sun.js).
  const eps = 23.439 - 0.0000004 * n;
  const x = cosD(beta) * cosD(lambda), y = cosD(beta) * sinD(lambda), z = sinD(beta);
  return {
    x: distanceKm * x,
    y: distanceKm * (cosD(eps) * y - sinD(eps) * z),
    z: distanceKm * (sinD(eps) * y + cosD(eps) * z),
    distanceKm,
  };
}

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
