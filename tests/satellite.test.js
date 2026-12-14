// SGP4 checked against an independent implementation: the Python "sgp4" package
// (Brandon Rhodes' port of Vallado's reference code, used by Skyfield).
// Reference numbers produced 2026-12-14 with:
//   Satrec + sgp4.omm.initialize(record), sat.sgp4(jday(2026, 12, 14, 21, 0, 0))

import { describe, expect, it } from 'vitest';
import { Satellite } from '../src/orbit/satellite.js';
import { gmst } from '../src/astro/sidereal.js';

// The ISS record CelesTrak served on 2026-12-14 (FORMAT=json).
const ISS_OMM = {
  OBJECT_NAME: 'ISS (ZARYA)', OBJECT_ID: '1998-067A', EPOCH: '2026-12-13T20:08:02.501376',
  MEAN_MOTION: 15.49864811, ECCENTRICITY: 0.00071206, INCLINATION: 51.6312, RA_OF_ASC_NODE: 130.959,
  ARG_OF_PERICENTER: 126.1271, MEAN_ANOMALY: 234.0378, EPHEMERIS_TYPE: 0, CLASSIFICATION_TYPE: 'U',
  NORAD_CAT_ID: 25544, ELEMENT_SET_NO: 999, REV_AT_EPOCH: 59960, BSTAR: 9.5560797e-5,
  MEAN_MOTION_DOT: 4.977e-5, MEAN_MOTION_DDOT: 0,
};
const WHEN = new Date('2026-12-14T21:00:00Z');
const PYTHON_TEME_KM = [-5041.931890255474, 3974.799424377767, 2223.5686067445345];
const PYTHON_VEL_KMS = [-1.620509658557935, -5.129936468894685, 5.456033921857938];

describe('Satellite (ISS)', () => {
  const sat = new Satellite(ISS_OMM);

  it('matches the Python sgp4 position to within 1 m', () => {
    const { position: p } = sat.stateAt(WHEN);
    expect(Math.hypot(p.x - PYTHON_TEME_KM[0], p.y - PYTHON_TEME_KM[1], p.z - PYTHON_TEME_KM[2])).toBeLessThan(0.001);
  });

  it('matches the Python sgp4 velocity to within 1 mm/s', () => {
    const { velocity: v } = sat.stateAt(WHEN);
    expect(Math.hypot(v.x - PYTHON_VEL_KMS[0], v.y - PYTHON_VEL_KMS[1], v.z - PYTHON_VEL_KMS[2])).toBeLessThan(1e-6);
  });

  it('reads the epoch as UTC', () => {
    expect(sat.epoch.toISOString()).toBe('2026-12-13T20:08:02.501Z');
  });

  it('has the ISS orbit: ~93 min, ~420 km up, ~7.66 km/s, never beyond 51.6 deg latitude', () => {
    expect(sat.periodMinutes).toBeCloseTo(92.92, 1);
    const sp = sat.subpoint(WHEN, gmst(WHEN));
    expect(sp.altKm).toBeGreaterThan(400);
    expect(sp.altKm).toBeLessThan(440);
    expect(sp.speedKmS).toBeCloseTo(7.66, 1);
    expect(Math.abs(sp.lat)).toBeLessThanOrEqual(51.7);
  });

  it('orbitShape: the ISS orbit is nearly round, ~415-425 km, tilted 51.6 deg', () => {
    const { perigeeKm, apogeeKm, inclination } = sat.orbitShape();
    expect(perigeeKm).toBeGreaterThan(405);
    expect(apogeeKm).toBeLessThan(435);
    expect(apogeeKm - perigeeKm).toBeLessThan(15);           // eccentricity 0.0007: ~10 km between low and high point
    expect(inclination).toBeCloseTo(51.63, 2);
  });
});
