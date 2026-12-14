// Checks of the astronomy against published worked examples, not against our own memory.

import { describe, expect, it } from 'vitest';
import { gmst } from '../src/astro/sidereal.js';
import { sunRaDec } from '../src/astro/sun.js';
import { EARTH_RADIUS_KM, latLonToEcef } from '../src/astro/frames.js';

const deg = (rad) => (rad * 180) / Math.PI;
const hms = (h, m, s) => (h + m / 60 + s / 3600) * 15;   // hours:minutes:seconds -> degrees

describe('gmst (Meeus, Astronomical Algorithms, ch. 12)', () => {
  it('is 280.46061837 deg at the J2000 epoch', () => {
    expect(deg(gmst(new Date(Date.UTC(2000, 0, 1, 12))))).toBeCloseTo(280.46061837, 6);
  });
  it('matches example 12.a: 1987 April 10, 0h UT', () => {
    expect(deg(gmst(new Date(Date.UTC(1987, 3, 10, 0))))).toBeCloseTo(hms(13, 10, 46.3668), 3);
  });
  it('matches example 12.b: 1987 April 10, 19:21:00 UT', () => {
    expect(deg(gmst(new Date(Date.UTC(1987, 3, 10, 19, 21))))).toBeCloseTo(hms(8, 34, 57.0896), 3);
  });
});

describe('sun position (Meeus example 25.a: 1992 October 13, 0h)', () => {
  // Meeus' answer: RA 13h 13m 31.4s, Dec -7 deg 47' 06". Our low-precision formula: within ~0.01 deg.
  const { ra, dec } = sunRaDec(new Date(Date.UTC(1992, 9, 13, 0)));
  it('right ascension', () => expect(Math.abs(ra - hms(13, 13, 31.4))).toBeLessThan(0.02));
  it('declination', () => expect(Math.abs(dec - -(7 + 47 / 60 + 6 / 3600))).toBeLessThan(0.02));
});

// These go green once latLonToEcef (src/astro/frames.js) is written.
describe('latLonToEcef', () => {
  it('puts latitude 0, longitude 0 on the +x axis', () => {
    const p = latLonToEcef(0, 0);
    expect(p.x).toBeCloseTo(EARTH_RADIUS_KM, 3);
    expect(p.y).toBeCloseTo(0, 6);
    expect(p.z).toBeCloseTo(0, 6);
  });
  it('puts longitude 90 E on the +y axis', () => {
    const p = latLonToEcef(0, 90);
    expect(p.x).toBeCloseTo(0, 6);
    expect(p.y).toBeCloseTo(EARTH_RADIUS_KM, 3);
  });
  it('puts the north pole on the +z axis (6357 km if squashed, 6378 km if a perfect sphere)', () => {
    const p = latLonToEcef(90, 0);
    expect(Math.hypot(p.x, p.y)).toBeLessThan(1e-6);
    expect(p.z).toBeGreaterThan(6356);
    expect(p.z).toBeLessThan(6379);
  });
  it('adds height straight up', () => {
    expect(latLonToEcef(0, 0, 400).x).toBeCloseTo(EARTH_RADIUS_KM + 400, 3);
  });
});
