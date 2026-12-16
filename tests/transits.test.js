// ISS transits of the Sun and Moon, and the Sun and Moon positions they need.
//
// The transit numbers below were checked independently with Skyfield (JPL
// DE421 for the Sun and Moon, the same ISS orbit record through Python's
// sgp4): at each predicted centre point and moment, Skyfield finds the ISS
// within 6" of the disc's centre; its durations agree to 0.01 s; and at the
// predicted strip edges the ISS's closest approach is 0.997-1.003 of the
// disc's radius (scratchpad py_transit.py, 2026-12-16).

import { describe, expect, it } from 'vitest';
import { Satellite } from '../src/orbit/satellite.js';
import { makeObserver } from '../src/orbit/passes.js';
import { centreLinePoint, ecefToLatLon, findTransits } from '../src/orbit/transits.js';
import { latLonToEcef } from '../src/astro/frames.js';
import { sunDirection } from '../src/astro/sun.js';
import { moonPosition } from '../src/astro/moon.js';

const ISS_OMM = {
  OBJECT_NAME: 'ISS (ZARYA)', OBJECT_ID: '1998-067A', EPOCH: '2026-12-13T20:08:02.501376',
  MEAN_MOTION: 15.49864811, ECCENTRICITY: 0.00071206, INCLINATION: 51.6312, RA_OF_ASC_NODE: 130.959,
  ARG_OF_PERICENTER: 126.1271, MEAN_ANOMALY: 234.0378, EPHEMERIS_TYPE: 0, CLASSIFICATION_TYPE: 'U',
  NORAD_CAT_ID: 25544, ELEMENT_SET_NO: 999, REV_AT_EPOCH: 59960, BSTAR: 9.5560797e-5,
  MEAN_MOTION_DOT: 4.977e-5, MEAN_MOTION_DDOT: 0,
};
const GREENWICH = makeObserver(51.4769, -0.0005, 0);

const arcsec = (a, b) => {
  const d = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b));
  return (Math.acos(Math.min(1, d)) * 180) / Math.PI * 3600;
};

// Skyfield: apparent geocentric positions in SGP4's TEME frame (km).
const TEME = [
  { t: '2026-12-16T12:00:00Z', sun: [-14023755, -134471135, -58295810], moon: [381993.4, -92915.9, -24777.8] },
  { t: '2027-01-03T03:30:00Z', sun: [31852551, -131765670, -57122543], moon: [-249836.6, -270684.8, -156644.5] },
  { t: '2026-06-21T18:00:00Z', sun: [-1007221, 139477639, 60466977], moon: [-387087.7, 15801.1, -9935.3] },
  { t: '2025-03-14T06:00:00Z', sun: [147886865, -14490448, -6281963], moon: [-398812.7, 40790.2, 20441] },
  { t: '2028-09-01T00:00:00Z', sun: [-141024770, 49441529, 21428263], moon: [237770.6, -300252.7, -120729.6] },
];

describe.each(TEME)('Sun and Moon in the TEME frame vs Skyfield, $t', ({ t, sun, moon }) => {
  it('puts the Moon within 10" (ELP-2000 series, nutation, TT)', () => {
    const m = moonPosition(new Date(t));
    expect(arcsec([m.x, m.y, m.z], moon)).toBeLessThan(10);
    expect(Math.abs(m.distanceKm - Math.hypot(...moon))).toBeLessThan(60);
  });
  it('puts the Sun within 25"', () => {
    const s = sunDirection(new Date(t));
    expect(arcsec([s.x, s.y, s.z], sun)).toBeLessThan(25);
  });
});

describe('centreLinePoint', () => {
  const ground = latLonToEcef(0, 0, 0);
  const above = latLonToEcef(0, 0, 400);
  it('lands straight below the satellite when the body is straight overhead', () => {
    const p = centreLinePoint(above, { x: 1.5e8, y: 0, z: 0 });
    expect(Math.hypot(p.x - ground.x, p.y - ground.y, p.z - ground.z)).toBeLessThan(1e-6);
  });
  it('lands on the far side from a low body (a long shadow)', () => {
    // Body low in the east: the line runs west from the satellite to the ground.
    const p = centreLinePoint(above, { x: 1.5e8, y: 1.5e8, z: 0 });
    const ll = ecefToLatLon(p);
    expect(ll.lon).toBeLessThan(-3);          // ~400 km west
    expect(Math.abs(ll.lat)).toBeLessThan(1e-6);
  });
  it('is null when the body is below the satellite (the line heads into space)', () => {
    expect(centreLinePoint(above, { x: -1.5e8, y: 0, z: 0 })).toBeNull();
  });
  it('lands on the WGS84 ellipsoid, not a sphere', () => {
    const highLat = latLonToEcef(70, 20, 420);
    const p = centreLinePoint(highLat, { x: highLat.x * 1e6, y: highLat.y * 1e6, z: highLat.z * 1e6 });
    const ll = ecefToLatLon(p);
    expect(ll.lat).toBeCloseTo(70, 1);
  });
});

describe('ecefToLatLon', () => {
  it('undoes latLonToEcef', () => {
    const ll = ecefToLatLon(latLonToEcef(-33.87, 151.21, 0));
    expect(ll.lat).toBeCloseTo(-33.87, 6);
    expect(ll.lon).toBeCloseTo(151.21, 6);
  });
});

describe('findTransits near Greenwich (checked with Skyfield)', () => {
  const sat = new Satellite(ISS_OMM);
  const found = findTransits(sat, GREENWICH, new Date('2026-12-14T00:00:00Z'), 10, { maxKm: 400 });
  const VERIFIED = [
    { kind: 'sun', t: '2026-12-14T12:08:10.390Z', lat: 50.9836, lon: -0.9155, dur: 1.74, edges: [14.51, 14.84] },
    { kind: 'sun', t: '2026-12-15T11:20:34.170Z', lat: 52.3947, lon: 1.6449, dur: 1.97, edges: [14.61, 14.93] },
    { kind: 'sun', t: '2026-12-16T10:33:03.922Z', lat: 53.8578, lon: 4.2079, dur: 2.36, edges: [15.39, 15.71] },
    { kind: 'sun', t: '2026-12-18T10:32:36.134Z', lat: 49.5494, lon: -3.313, dur: 2.48, edges: [10.33, 10.51] },
    { kind: 'sun', t: '2026-12-19T09:45:13.208Z', lat: 51.072, lon: -0.6716, dur: 3.29, edges: [11.52, 11.71] },
    { kind: 'sun', t: '2026-12-20T08:58:04.053Z', lat: 52.557, lon: 1.7062, dur: 4.57, edges: [13.02, 13.21] },
    { kind: 'moon', t: '2026-12-23T04:50:28.292Z', lat: 48.0041, lon: 0.2148, dur: 2.14, edges: [6.46, 6.38] },
  ];

  it('finds the same seven crossings', () => {
    expect(found.map((x) => x.kind)).toEqual(VERIFIED.map((v) => v.kind));
  });
  it.each(VERIFIED.map((v, i) => [i, v]))('crossing %i: time, place, duration and strip width', (i, v) => {
    const x = found[i];
    expect(Math.abs(x.time - new Date(v.t))).toBeLessThan(50);                  // ms
    expect(x.centre.lat).toBeCloseTo(v.lat, 3);                                  // ~0.1 km
    expect(x.centre.lon).toBeCloseTo(v.lon, 3);
    expect(x.durationS).toBeCloseTo(v.dur, 1);
    expect(x.edgesKm[0]).toBeCloseTo(v.edges[0], 1);
    expect(x.edgesKm[1]).toBeCloseTo(v.edges[1], 1);
  });
  it('says how far to go, and which way', () => {
    const x = found[4];                                    // 19 Dec: centre line ~65 km south-west
    expect(x.distanceKm).toBeGreaterThan(60);
    expect(x.distanceKm).toBeLessThan(70);
    expect(x.bearing).toBeGreaterThan(200);
    expect(x.bearing).toBeLessThan(250);
    expect(x.fromYou.inside).toBe(false);
  });
  it('sees it from home when home is on the strip', () => {
    // Stand on the 19 Dec centre line: the crossing should be seen from there.
    const there = makeObserver(51.072, -0.6716, 0);
    const near = findTransits(sat, there, new Date('2026-12-19T09:40:00Z'), 0.01, { maxKm: 5 });
    expect(near).toHaveLength(1);
    expect(near[0].distanceKm).toBeLessThan(0.2);
    expect(near[0].fromYou.inside).toBe(true);
  });
  it('draws the track across the disc over a few seconds, not minutes', () => {
    const x = found[4], pts = x.view.centre;
    const span = (pts.at(-1).t - pts[0].t) / 1000;
    expect(span).toBeGreaterThan(x.durationS);
    expect(span).toBeLessThan(x.durationS * 4);
    // Many samples land on the disc, and the closest passes right through its centre.
    expect(pts.filter((p) => Math.hypot(p.x, p.y) < x.body.radiusDeg).length).toBeGreaterThan(15);
    expect(Math.min(...pts.map((p) => Math.hypot(p.x, p.y)))).toBeLessThan(0.003);
  });
  it('honours the distance limit', () => {
    expect(findTransits(sat, GREENWICH, new Date('2026-12-14T00:00:00Z'), 10, { maxKm: 100 }).map((x) => x.time.toISOString()))
      .toEqual(['2026-12-14T12:08:10.390Z', '2026-12-19T09:45:13.208Z']);
  });
});
