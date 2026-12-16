// nutation.js - the small nod of Earth's axis, and the time scale the Moon runs on.
//
// Precession (precession.js) is the slow 26,000-year turn of Earth's axis.
// On top of it the axis NODS, mostly with the 18.6-year period of the Moon's
// orbit turning: up to 17" along the ecliptic (delta-psi) and 9" in the tilt
// (delta-epsilon). For the sky chart that's invisible. For an ISS transit
// it isn't: 17" at the ISS's distance of ~800 km is 70 m, and errors add up.
//
// WHICH FRAME SGP4 USES: "TEME", True Equator, Mean Equinox. Its equator
// includes the nod, but its x axis stays at the MEAN equinox. To turn a
// "true of date" position (true equator and true equinox) into TEME, turn it
// back about the pole by the EQUATION OF THE EQUINOXES (delta-psi x cos eps),
// the gap between the true and mean equinox measured along the equator.
//
// TIME: the Moon's theory runs on Terrestrial Time (TT), the smooth time of
// physics. Clocks (UTC) follow Earth's slightly irregular spin, plus leap
// seconds: in 2017-2026 TT = UTC + 69.184 s. The Moon moves 38" in that time.

import { daysSinceJ2000 } from './sidereal.js';

const DEG = Math.PI / 180;
const ARCSEC = DEG / 3600;

/** TT - UTC in seconds: 32.184 + 37 leap seconds (true since 2017; no new leap second is scheduled). */
export const TT_MINUS_UTC_S = 69.184;

/** Julian centuries of Terrestrial Time since J2000. */
export function centuriesTT(date) {
  return daysSinceJ2000(new Date(date.getTime() + TT_MINUS_UTC_S * 1000)) / 36525;
}

/**
 * Nutation (Meeus, Astronomical Algorithms, ch. 22, the four main terms: good to 0.5").
 * @returns {{dPsi:number, dEps:number, eps:number, eqEq:number}}  radians:
 *   nutation in longitude and in obliquity, the TRUE obliquity, and the equation of the equinoxes
 */
export function nutation(T) {
  const omega = (125.04452 - 1934.136261 * T) * DEG;   // where the Moon's orbit crosses the ecliptic
  const L = (280.4665 + 36000.7698 * T) * DEG;         // the Sun's mean longitude
  const Lm = (218.3165 + 481267.8813 * T) * DEG;       // the Moon's mean longitude
  const dPsi = (-17.20 * Math.sin(omega) - 1.32 * Math.sin(2 * L) - 0.23 * Math.sin(2 * Lm) + 0.21 * Math.sin(2 * omega)) * ARCSEC;
  const dEps = (9.20 * Math.cos(omega) + 0.57 * Math.cos(2 * L) + 0.10 * Math.cos(2 * Lm) - 0.09 * Math.cos(2 * omega)) * ARCSEC;
  const eps0 = (84381.448 - 46.8150 * T - 0.00059 * T * T + 0.001813 * T ** 3) * ARCSEC;   // mean obliquity
  const eps = eps0 + dEps;
  return { dPsi, dEps, eps, eqEq: dPsi * Math.cos(eps) };
}

/**
 * Apparent ecliptic longitude/latitude of date (radians) -> a TEME vector of the given length.
 * The longitude must already include nutation (true equinox).
 */
export function eclipticToTEME(lambda, beta, length, nut) {
  const { eps, eqEq } = nut;
  // Ecliptic -> true equator of date.
  const x = Math.cos(beta) * Math.cos(lambda);
  const y = Math.cos(eps) * Math.cos(beta) * Math.sin(lambda) - Math.sin(eps) * Math.sin(beta);
  const z = Math.sin(eps) * Math.cos(beta) * Math.sin(lambda) + Math.cos(eps) * Math.sin(beta);
  // True equinox -> mean equinox, about the pole: right ascension shrinks by eqEq.
  const c = Math.cos(eqEq), s = Math.sin(eqEq);
  return { x: length * (c * x + s * y), y: length * (-s * x + c * y), z: length * z };
}
