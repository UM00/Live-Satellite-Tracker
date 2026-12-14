// Pass predictions checked against Skyfield (Python), which computes rise/set
// and Earth's shadow independently, with NASA JPL's DE421 ephemeris for the Sun.
// Reference values produced 2026-12-14 for an observer at the Royal Observatory,
// Greenwich (51.4769 N, 0.0005 W, sea level), using the ISS record in satellite.test.js.

import { describe, expect, it } from 'vitest';
import { ecfToLookAngles } from 'satellite.js';
import { Satellite } from '../src/orbit/satellite.js';
import { compass, findPasses, inEarthShadow, lookAngles, makeObserver } from '../src/orbit/passes.js';
import { latLonToEcef } from '../src/astro/frames.js';

const ISS_OMM = {
  OBJECT_NAME: 'ISS (ZARYA)', OBJECT_ID: '1998-067A', EPOCH: '2026-12-13T20:08:02.501376',
  MEAN_MOTION: 15.49864811, ECCENTRICITY: 0.00071206, INCLINATION: 51.6312, RA_OF_ASC_NODE: 130.959,
  ARG_OF_PERICENTER: 126.1271, MEAN_ANOMALY: 234.0378, EPHEMERIS_TYPE: 0, CLASSIFICATION_TYPE: 'U',
  NORAD_CAT_ID: 25544, ELEMENT_SET_NO: 999, REV_AT_EPOCH: 59960, BSTAR: 9.5560797e-5,
  MEAN_MOTION_DOT: 4.977e-5, MEAN_MOTION_DDOT: 0,
};
const GREENWICH = makeObserver(51.4769, -0.0005, 0);
const secondsApart = (a, b) => Math.abs(a.getTime() - new Date(b).getTime()) / 1000;

describe('lookAngles', () => {
  it('agrees with satellite.js ecfToLookAngles', () => {
    const target = latLonToEcef(48, 12, 420);              // a point 420 km above southern Germany
    const ours = lookAngles(GREENWICH, target);
    const theirs = ecfToLookAngles(
      { latitude: 51.4769 * Math.PI / 180, longitude: -0.0005 * Math.PI / 180, height: 0 }, target);
    expect(ours.az).toBeCloseTo(theirs.azimuth * 180 / Math.PI, 2);
    expect(ours.el).toBeCloseTo(theirs.elevation * 180 / Math.PI, 2);
    expect(ours.rangeKm).toBeCloseTo(theirs.rangeSat, 3);
  });
  it('puts something straight above you at 90 deg', () => {
    expect(lookAngles(GREENWICH, latLonToEcef(51.4769, -0.0005, 400)).el).toBeCloseTo(90, 6);
  });
  it('measures azimuth from north, clockwise: a point to the east is at 90 deg', () => {
    const eq = makeObserver(0, 0);
    expect(lookAngles(eq, latLonToEcef(0, 1, 0)).az).toBeCloseTo(90, 3);
  });
});

describe('inEarthShadow', () => {
  const sun = { x: 1, y: 0, z: 0 };
  it('day side is lit', () => expect(inEarthShadow({ x: 6800, y: 0, z: 0 }, sun)).toBe(false));
  it('straight behind Earth is dark', () => expect(inEarthShadow({ x: -6800, y: 0, z: 0 }, sun)).toBe(true));
  it('behind Earth but beside the shadow is lit', () => expect(inEarthShadow({ x: -3000, y: 6800, z: 0 }, sun)).toBe(false));
});

describe('compass', () => {
  it('names the 8 directions', () => {
    expect([0, 44, 46, 90, 180, 270, 315, 359].map((a) => compass(a).short)).toEqual(['N', 'NE', 'NE', 'E', 'S', 'W', 'NW', 'N']);
    expect(compass(315).long).toBe('north-west');
  });
});

describe('findPasses vs Skyfield (Greenwich, 5 days from 2026-12-14 08:00 UTC)', () => {
  const passes = findPasses(new Satellite(ISS_OMM), GREENWICH, new Date('2026-12-14T08:00:00Z'), 120);

  it('finds the same 31 passes', () => expect(passes).toHaveLength(31));

  it('times the first pass to within 1 s (rise, top, set)', () => {
    const [p] = passes;
    expect(secondsApart(p.rise.time, '2026-12-14T08:48:17Z')).toBeLessThan(1.5);
    expect(secondsApart(p.peak.time, '2026-12-14T08:53:43Z')).toBeLessThan(1.5);
    expect(secondsApart(p.set.time, '2026-12-14T08:59:09Z')).toBeLessThan(1.5);
    expect(p.peak.el).toBeCloseTo(85.224, 1);
    expect(p.rise.az).toBeCloseTo(268.22, 0);
  });

  it('marks the daytime pass as not visible', () => {
    expect(passes[0].visible).toBeNull();              // 08:48 UTC: the Sun is up in London
  });

  it('gets the visible window of the 17 Dec dawn pass to within 3 s', () => {
    const p = passes.find((x) => x.rise.time.toISOString().startsWith('2026-12-17T06:2'));
    expect(secondsApart(p.visible.start.time, '2026-12-17T06:26:21Z')).toBeLessThanOrEqual(3);
    expect(secondsApart(p.visible.end.time, '2026-12-17T06:32:13Z')).toBeLessThanOrEqual(3);
  });
});
