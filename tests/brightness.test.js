// Brightness estimates: the formula's fixed points, the phase angle (vs Skyfield),
// and a whole ISS pass behaving like a real one.

import { describe, expect, it } from 'vitest';
import { describeMagnitude, fmtMag, magnitude, phaseAngle } from '../src/orbit/brightness.js';
import { Satellite } from '../src/orbit/satellite.js';
import { findPasses, makeObserver, skyAt } from '../src/orbit/passes.js';

const D90 = Math.PI / 2;

describe('magnitude', () => {
  it('is the standard magnitude at 1000 km and half lit (phase 90 deg)', () => {
    expect(magnitude(-1.8, 1000, D90)).toBeCloseTo(-1.8, 9);
  });
  it('gets 5 magnitudes (100x) fainter at 10x the distance', () => {
    expect(magnitude(2, 10000, D90) - magnitude(2, 1000, D90)).toBeCloseTo(5, 9);
  });
  it('is 0.75 brighter fully lit (Sun behind you) than half lit', () => {
    expect(magnitude(0, 1000, 0)).toBeCloseTo(-2.5 * Math.log10(2), 9);
  });
  it('fades toward a thin sliver as the phase nears 180 deg, without breaking at exactly 180', () => {
    expect(magnitude(0, 1000, 2.8)).toBeGreaterThan(magnitude(0, 1000, 2));
    expect(Number.isFinite(magnitude(0, 1000, Math.PI))).toBe(true);
  });
});

describe('phaseAngle', () => {
  it('is 0 when the Sun is straight behind you', () => {
    expect(phaseAngle({ x: 0, y: 0, z: 7000 }, { x: 0, y: 0, z: 6400 }, { x: 0, y: 0, z: -1 })).toBeCloseTo(0, 6);
  });
  it('is 90 deg when the Sun shines from the side', () => {
    expect(phaseAngle({ x: 0, y: 0, z: 7000 }, { x: 0, y: 0, z: 6400 }, { x: 1, y: 0, z: 0 })).toBeCloseTo(D90, 6);
  });
});

describe('words and display', () => {
  it('compares with familiar things', () => {
    expect(describeMagnitude(-4)).toBe('as bright as Venus');
    expect(describeMagnitude(6)).toBe('too faint for the naked eye');
  });
  it('uses a real minus sign', () => expect(fmtMag(-3.44)).toBe('−3.4'));
});

// The ISS record from satellite.test.js, seen from Greenwich.
const ISS = Object.assign(new Satellite({
  OBJECT_NAME: 'ISS (ZARYA)', OBJECT_ID: '1998-067A', EPOCH: '2026-12-13T20:08:02.501376',
  MEAN_MOTION: 15.49864811, ECCENTRICITY: 0.00071206, INCLINATION: 51.6312, RA_OF_ASC_NODE: 130.959,
  ARG_OF_PERICENTER: 126.1271, MEAN_ANOMALY: 234.0378, EPHEMERIS_TYPE: 0, CLASSIFICATION_TYPE: 'U',
  NORAD_CAT_ID: 25544, ELEMENT_SET_NO: 999, REV_AT_EPOCH: 59960, BSTAR: 9.5560797e-5,
  MEAN_MOTION_DOT: 4.977e-5, MEAN_MOTION_DDOT: 0,
}), { stdMag: -1.8 });
const GREENWICH = makeObserver(51.4769, -0.0005, 0);

describe('an ISS pass (Greenwich, 17 Dec 2026, dawn)', () => {
  // Phase angles checked against Skyfield + DE421: 48.12, 95.30, 139.61 deg (ours within 0.02).
  it('is about -3.4 near the top of the pass (457 km away, phase 95 deg)', () => {
    const s = skyAt(ISS, GREENWICH, new Date('2026-12-17T06:29:00Z'));
    expect(s.mag).toBeCloseTo(-3.40, 1);
  });
  it('is brightest high up and fades as it heads toward the dawn Sun', () => {
    const at = (t) => skyAt(ISS, GREENWICH, new Date(t)).mag;
    expect(at('2026-12-17T06:29:00Z')).toBeLessThan(at('2026-12-17T06:27:00Z'));
    expect(at('2026-12-17T06:31:30Z')).toBeGreaterThan(at('2026-12-17T06:27:00Z'));
  });
  it('has no brightness while in Earth\'s shadow', () => {
    const p = findPasses(ISS, GREENWICH, new Date('2026-12-17T06:00:00Z'), 1)[0];
    expect(p.rise.sunlit).toBe(false);          // it rises in shadow (Skyfield agrees)
    expect(p.rise.mag).toBeNull();
  });
  it('records the brightest visible moment: about -3.4, as bright as a real high ISS pass', () => {
    const p = findPasses(ISS, GREENWICH, new Date('2026-12-17T06:00:00Z'), 1)[0];
    expect(p.visible.brightest.mag).toBeLessThan(-3);
    expect(p.visible.brightest.mag).toBeGreaterThan(-4.2);
  });
});
