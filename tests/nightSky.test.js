// The night sky: catalogue, constellation figures, and positions of stars,
// the Moon and planets checked against Skyfield with JPL's DE421 ephemeris
// (apparent positions, no refraction; scratchpad py_sky.py made these numbers).

import { describe, expect, it } from 'vitest';
import { FIGURE_LINES, STARS, directionLook, findStar, landmarkNear, nightSky, separation, starLook } from '../src/astro/nightSky.js';
import { STAR_NAMES } from '../src/astro/constellations.js';
import { gmst } from '../src/astro/sidereal.js';
import { moonPosition, phaseName } from '../src/astro/moon.js';
import { makeObserver } from '../src/orbit/passes.js';

const GREENWICH = makeObserver(51.4769, -0.0005, 0);
const SYDNEY = makeObserver(-33.8688, 151.2093, 0);

// [azimuth, elevation] in degrees, from Skyfield.
const SKYFIELD = [
  {
    time: '2026-12-15T18:00:00Z', observer: GREENWICH, lit: 0.3551,
    objects: { 'Alp Lyr': [287.138, 38.047], 'Alp CMa': [87.374, -23.681], 'Alp UMi': [0.798, 51.849], 'Alp Cru': [204.841, -76.461], 'Bet Ori': [99.333, -3.023], Moon: [198.628, 28.24], Mercury: [263.792, -24.556], Venus: [303.473, -37.333], Mars: [16.265, -25.608], Jupiter: [26.143, -21.692], Saturn: [162.259, 38.019] },
    magnitudes: { Mercury: -0.73, Venus: -4.76, Mars: 0.20, Jupiter: -2.30, Saturn: 0.67 },
  },
  {
    time: '2025-06-01T21:00:00Z', observer: SYDNEY, lit: 0.3736,
    objects: { 'Alp Lyr': [308.984, -11.977], 'Alp CMa': [112.056, -2.41], 'Alp UMi': [0.57, -33.452], 'Alp Cru': [184.614, 7.455], 'Bet Ori': [92.482, 11.055], Moon: [121.557, -59.522], Mercury: [63.267, -2.782], Venus: [37.576, 40.55], Mars: [113.864, -55.638], Jupiter: [70.975, -13.673], Saturn: [8.473, 57.573] },
    magnitudes: { Mercury: -2.03, Venus: -4.38, Mars: 1.29, Jupiter: -1.91, Saturn: 1.08 },
  },
];

describe('the star catalogue', () => {
  it('has the naked-eye stars, brightest first', () => {
    expect(STARS.length).toBe(5080);
    expect(STARS[0].name).toBe('Sirius');
    expect(STARS[0].mag).toBe(-1.46);
  });
  it('finds a close pair by its brighter member', () => {
    const acrux = STARS[findStar('Alp Cru')];
    expect(acrux.bayer).toBe('Alp1');
    expect(acrux.name).toBe('Acrux');
  });
  it('can find every named star', () => {
    const missing = Object.keys(STAR_NAMES).filter((id) => findStar(id) < 0);
    expect(missing).toEqual([]);
  });
  it('can find every star in every constellation figure', () => {
    expect(FIGURE_LINES.filter((l) => l.a < 0 || l.b < 0)).toEqual([]);
  });
  it('has no figure line longer than a constellation (a typo would join far-apart stars)', () => {
    for (const l of FIGURE_LINES) {
      const a = STARS[l.a], b = STARS[l.b];
      expect(separation({ az: a.ra, el: a.dec }, { az: b.ra, el: b.dec }), `${l.con} ${a.bayer}-${b.bayer}`).toBeLessThan(25);
    }
  });
});

describe.each(SKYFIELD)('positions vs Skyfield, $time', ({ time, observer, objects, lit, magnitudes }) => {
  const date = new Date(time);
  const sky = nightSky(observer, date);

  it('puts stars within 0.02 deg (precession to today included)', () => {
    for (const [id, [az, el]] of Object.entries(objects).filter(([k]) => k.includes(' '))) {
      expect(separation({ az, el }, starLook(observer, date, findStar(id))), id).toBeLessThan(0.02);
    }
  });
  it('puts the planets within 0.1 deg', () => {
    for (const p of sky.planets) {
      const [az, el] = objects[p.name];
      expect(separation({ az, el }, p), p.name).toBeLessThan(0.1);
    }
  });
  it('puts the Moon within 0.3 deg, seen from your spot (parallax included)', () => {
    const [az, el] = objects.Moon;
    expect(separation({ az, el }, sky.moon)).toBeLessThan(0.3);
  });
  it('gets the lit part of the Moon within 1%', () => {
    expect(Math.abs(sky.moon.lit - lit)).toBeLessThan(0.01);
  });
  it('gets planet brightness within 0.25 magnitude', () => {
    for (const p of sky.planets) expect(Math.abs(p.magnitude - magnitudes[p.name]), p.name).toBeLessThan(0.25);
  });
  it('lists only stars above the horizon', () => {
    expect(sky.stars.length).toBeGreaterThan(1000);
    expect(sky.stars.every((s) => s.el > 0)).toBe(true);
  });
});

describe('parallax: the Moon is close enough that where you stand matters', () => {
  it('would be off by most of a degree if worked out from Earth\'s centre', () => {
    const { time, observer, objects } = SKYFIELD[0];
    const date = new Date(time);
    const m = moonPosition(date);
    const fromCentre = directionLook(observer, gmst(date), { x: m.x / m.distanceKm, y: m.y / m.distanceKm, z: m.z / m.distanceKm });
    const [az, el] = objects.Moon;
    expect(separation({ az, el }, fromCentre)).toBeGreaterThan(0.6);              // wrong without parallax
    expect(separation({ az, el }, nightSky(observer, date).moon)).toBeLessThan(0.3); // right with it
  });
});

describe('moon phase words', () => {
  it('names the phases', () => {
    expect(phaseName(0.01, true)).toBe('new Moon');
    expect(phaseName(0.2, true)).toBe('waxing crescent');
    expect(phaseName(0.5, false)).toBe('last quarter');
    expect(phaseName(0.8, false)).toBe('waning gibbous');
    expect(phaseName(0.99, false)).toBe('full Moon');
  });
});

describe('landmarkNear', () => {
  const date = new Date('2026-12-15T22:00:00Z');
  const sky = nightSky(GREENWICH, date);
  const at = (id) => starLook(GREENWICH, date, findStar(id));

  it('says "right by" a bright star close to the point', () => {
    const vega = at('Alp Lyr');
    expect(landmarkNear(sky, { az: vega.az, el: vega.el + 1.5 })).toBe('right by Vega');
  });
  it('says "through" a figure when the point is on its lines', () => {
    const a = at('Eps Cas'), b = at('Del Cas');
    expect(landmarkNear(sky, { az: (a.az + b.az) / 2, el: (a.el + b.el) / 2 })).toBe('through the W of Cassiopeia');
  });
  it('says nothing when nothing helpful is near', () => {
    // Straight down is far from everything above the horizon.
    expect(landmarkNear(sky, { az: 0, el: -89 })).toBeNull();
  });
});
