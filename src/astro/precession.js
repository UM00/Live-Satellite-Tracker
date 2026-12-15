// precession.js - star catalogues are for the year 2000; the sky has moved since.
//
// Earth's axis wobbles like a slowing top, once around every ~26,000 years
// (the Moon and Sun pull on Earth's equatorial bulge). Star positions are
// measured from the equator and the spring equinox, so as the axis turns,
// every catalogue position slowly goes out of date: by 2026 the shift is
// about 0.37 deg, close to the width of the full Moon.
//
// Our look angles turn the sky by GMST, which is measured from TODAY's
// equinox (sidereal.js), so star and planet positions must be moved from the
// year-2000 frame ("J2000") to today's ("of date") first. The three angles
// below (zeta, z, theta) are the IAU 1976 precession model (Lieske et al.),
// good to well under an arcsecond for centuries around 2000.

import { daysSinceJ2000 } from './sidereal.js';

const ARCSEC = Math.PI / 180 / 3600;

/** 3x3 matrix (rows) taking a J2000 equatorial vector to the mean equator and equinox of `date`. */
export function precessionMatrix(date) {
  const T = daysSinceJ2000(date) / 36525;           // Julian centuries since 2000
  const zeta = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T ** 3) * ARCSEC;
  const z = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T ** 3) * ARCSEC;
  const theta = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T ** 3) * ARCSEC;
  const cz = Math.cos(zeta), sz = Math.sin(zeta), cZ = Math.cos(z), sZ = Math.sin(z), ct = Math.cos(theta), st = Math.sin(theta);
  return [
    [cz * ct * cZ - sz * sZ, -sz * ct * cZ - cz * sZ, -st * cZ],
    [cz * ct * sZ + sz * cZ, -sz * ct * sZ + cz * cZ, -st * sZ],
    [cz * st, -sz * st, ct],
  ];
}

export function applyMatrix(m, v) {
  return {
    x: m[0][0] * v.x + m[0][1] * v.y + m[0][2] * v.z,
    y: m[1][0] * v.x + m[1][1] * v.y + m[1][2] * v.z,
    z: m[2][0] * v.x + m[2][1] * v.y + m[2][2] * v.z,
  };
}

const DEG = Math.PI / 180;
/** Unit vector for right ascension and declination in degrees. */
export function raDecToVector(raDeg, decDeg) {
  const ra = raDeg * DEG, dec = decDeg * DEG;
  return { x: Math.cos(dec) * Math.cos(ra), y: Math.cos(dec) * Math.sin(ra), z: Math.sin(dec) };
}
