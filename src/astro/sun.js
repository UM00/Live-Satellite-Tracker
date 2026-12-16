// sun.js - where the Sun is, seen from Earth's centre.
//
// Meeus' "low accuracy" solar formula (Astronomical Algorithms, ch. 25), good
// to about 0.006 deg: far more than we need to light the globe or to tell
// whether a satellite is in sunlight, and enough for ISS transits.
//
// The idea: Earth's orbit is nearly a circle, so the Sun moves around the sky
// at a nearly steady 0.9856 deg a day (360 deg / 365.25 days). The sine
// terms correct for the orbit being slightly elliptical (we move faster in
// January, when we're closer to the Sun). That gives the Sun's position along
// the ECLIPTIC (the plane of Earth's orbit); then one tilt by Earth's axial
// tilt (obliquity, 23.44 deg) turns it into EQUATORIAL coordinates, the frame
// SGP4 works in.

import { centuriesTT, eclipticToTEME, nutation } from './nutation.js';

const DEG = Math.PI / 180;

/**
 * Unit vector from Earth's centre toward the Sun, in SGP4's TEME frame
 * (x -> spring equinox, z -> north pole), plus the distance in AU.
 *
 * Meeus' version of the formula (Astronomical Algorithms, ch. 25), plus the
 * two small corrections that matter for ISS transits (a 10" error moves the
 * place to stand by ~0.1 km): ABERRATION (we're moving at 30 km/s, so
 * sunlight seems to come from 20.5" behind where the Sun is), and NUTATION
 * and the TEME frame (nutation.js). Good to about 20" (0.006 deg): what is
 * left is the planets' pulls on Earth and Earth's monthly wobble around the
 * Earth-Moon centre of mass, which need a much longer theory (VSOP87). For a
 * transit that is ~0.1 km on the ground, well under the ISS data's own error.
 * @returns {{x:number, y:number, z:number, distanceAu:number}}
 */
export function sunDirection(date) {
  const T = centuriesTT(date);
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;                 // mean longitude (deg)
  const M = (357.52911 + 35999.05029 * T - 0.0001537 * T * T) * DEG;           // mean anomaly: how far around the ellipse
  const e = 0.016708634 - 0.000042037 * T - 0.0000001267 * T * T;              // how elliptical Earth's orbit is
  // The equation of the centre: how far ahead of or behind its average pace the Sun is.
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M)
    + (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
  const nu = M + C * DEG;                                                      // true anomaly
  const distanceAu = (1.000001018 * (1 - e * e)) / (1 + e * Math.cos(nu));
  const nut = nutation(T);
  const lambda = (L0 + C - 20.4898 / 3600 / distanceAu) * DEG + nut.dPsi;      // apparent longitude
  return { ...eclipticToTEME(lambda, 0, 1, nut), distanceAu };
}

/** The Sun's right ascension and declination in degrees (RA 0 to 360). */
export function sunRaDec(date) {
  const s = sunDirection(date);
  const ra = Math.atan2(s.y, s.x) / DEG;
  return { ra: ra < 0 ? ra + 360 : ra, dec: Math.asin(s.z) / DEG };
}
