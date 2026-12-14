// sun.js - where the Sun is, seen from Earth's centre.
//
// The "low precision" formula from the Astronomical Almanac (section C):
// good to about 0.01 deg between 1950 and 2050, far more than we need to
// light the globe or to tell whether a satellite is in sunlight.
//
// The idea: Earth's orbit is nearly a circle, so the Sun moves around the sky
// at a nearly steady 0.9856 deg a day (360 deg / 365.25 days). The two sine
// terms correct for the orbit being slightly elliptical (we move faster in
// January, when we're closer to the Sun). That gives the Sun's position along
// the ECLIPTIC (the plane of Earth's orbit); then one tilt by Earth's axial
// tilt (obliquity, 23.44 deg) turns it into EQUATORIAL coordinates, the frame
// SGP4 works in.

import { daysSinceJ2000 } from './sidereal.js';

const DEG = Math.PI / 180;

/**
 * Unit vector from Earth's centre toward the Sun, in the equatorial frame
 * (x -> spring equinox, z -> north pole), plus the distance in AU.
 * @returns {{x:number, y:number, z:number, distanceAu:number}}
 */
export function sunDirection(date) {
  const n = daysSinceJ2000(date);
  const L = 280.460 + 0.9856474 * n;          // mean longitude (deg)
  const g = (357.528 + 0.9856003 * n) * DEG;  // mean anomaly: how far around the ellipse
  const lambda = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * DEG;   // ecliptic longitude
  const eps = (23.439 - 0.0000004 * n) * DEG;                                // Earth's axial tilt
  return {
    x: Math.cos(lambda),
    y: Math.cos(eps) * Math.sin(lambda),
    z: Math.sin(eps) * Math.sin(lambda),
    distanceAu: 1.00014 - 0.01671 * Math.cos(g) - 0.00014 * Math.cos(2 * g),
  };
}

/** The Sun's right ascension and declination in degrees (RA 0 to 360). */
export function sunRaDec(date) {
  const s = sunDirection(date);
  const ra = Math.atan2(s.y, s.x) / DEG;
  return { ra: ra < 0 ? ra + 360 : ra, dec: Math.asin(s.z) / DEG };
}
