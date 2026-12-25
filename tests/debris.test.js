import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseOmmCsv } from '../src/data/csv.js';
import { EVENTS, fetchDebris, partOf } from '../src/data/debris.js';
import { fates, nodalDriftDegPerDay, orbitHeights, planeSpreadDeg, quartiles } from '../src/orbit/debris.js';

// Real CelesTrak answers from 25 Dec 2026: the pieces of Iridium 33 and
// Cosmos 2251 still in orbit (all of Iridium's, the first 200 of Cosmos's),
// and the catalogue of both launches, cut to name, number and re-entry date.
const DIR = path.join(import.meta.dirname, 'fixtures', 'debris');
const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');
const iridium = parseOmmCsv(read('gp-iridium-33-debris.csv'));
const cosmos = parseOmmCsv(read('gp-cosmos-2251-debris.csv'));
const catalogue = JSON.parse(read('satcat-iridium-cosmos.json'))
  .map(([OBJECT_NAME, NORAD_CAT_ID, DECAY_DATE]) => ({ OBJECT_NAME, NORAD_CAT_ID, DECAY_DATE }));
const event = EVENTS.find((e) => e.key === 'iridium-cosmos');
const of = (name) => partOf(event, name);
const NOW = new Date('2026-12-25T00:00:00Z');

describe('which pieces belong to an event', () => {
  it('matches the debris and the parent by exact name', () => {
    expect(of('IRIDIUM 33 DEB')).toMatchObject({ part: { label: 'Iridium 33' }, isParent: false });
    expect(of('COSMOS 2251')).toMatchObject({ part: { label: 'Cosmos 2251' }, isParent: true });
  });
  it('leaves out the launch\'s other satellites and other debris', () => {
    expect(of('IRIDIUM 29')).toBeNull();          // launched with Iridium 33
    expect(of('SL-8 DEB')).toBeNull();            // a piece of Cosmos 2251's rocket
    expect(of('IRIDIUM 33 DEBRIS')).toBeNull();
  });
});

describe('fates: what became of the pieces', () => {
  const f = fates(catalogue, of, event.date, NOW);
  it('counts pieces tracked, still up and fallen', () => {
    expect(f.pieces).toBe(2370);                  // 656 + 1714, without the parents and the rocket's pieces
    expect(f.up).toBe(719);
    expect(f.fallen).toBe(2370 - 719);
    expect(f.parts.find((p) => p.part.label === 'Iridium 33')).toMatchObject({ pieces: 656, up: 115 });
  });
  it('counts re-entries per year from the event to now', () => {
    expect(f.perYear[0]).toEqual({ year: 2009, count: 57 });
    expect(f.perYear.at(-1).year).toBe(2026);
    expect(f.perYear.find((y) => y.year === 2014).count).toBe(194);
    expect(f.perYear.reduce((s, y) => s + y.count, 0)).toBe(f.fallen);
  });
  it('shows the Sun\'s 11-year cycle: more fall near solar maximum (2014, 2024) than at minimum (2019)', () => {
    const n = (y) => f.perYear.find((x) => x.year === y).count;
    expect(n(2014)).toBeGreaterThan(5 * n(2019));
    expect(n(2024)).toBeGreaterThan(5 * n(2019));
  });
  it('a piece still up today, but with a re-entry date in the future, is still up', () => {
    const g = fates([{ OBJECT_NAME: 'IRIDIUM 33 DEB', DECAY_DATE: '2027-03-01' }], of, event.date, NOW);
    expect(g).toMatchObject({ pieces: 1, up: 1, fallen: 0 });
  });
});

describe('the orbits', () => {
  const parent = iridium.find((r) => r.OBJECT_NAME === 'IRIDIUM 33');
  it('gives height and period from mean motion and eccentricity', () => {
    const h = orbitHeights(parent);
    expect(h.periodMin).toBeCloseTo(1440 / parent.MEAN_MOTION, 9);
    // What's left of Iridium 33 is still near the 789 km where it was hit.
    expect(h.perigeeKm).toBeGreaterThan(740);
    expect(h.apogeeKm).toBeLessThan(820);
    expect(h.apogeeKm).toBeGreaterThan(h.perigeeKm);
  });
  it('turns the ISS\'s orbit plane about 5° a day westward', () => {
    const iss = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'celestrak', 'iss.json'), 'utf8'))[0];
    expect(nodalDriftDegPerDay(iss)).toBeGreaterThan(-5.1);
    expect(nodalDriftDegPerDay(iss)).toBeLessThan(-4.9);
  });
  it('turns a sun-synchronous orbit about 1° a day eastward, with the Sun', () => {
    // 800 km, tilted 98.6°: the classic weather-satellite orbit (Fengyun-1C's own).
    expect(nodalDriftDegPerDay({ MEAN_MOTION: 14.2, ECCENTRICITY: 0.001, INCLINATION: 98.6 })).toBeCloseTo(0.9856, 1);
  });
  it('turns pieces with different orbits at different rates: that is how the cloud spreads', () => {
    const rates = [...iridium, ...cosmos].map(nodalDriftDegPerDay);
    expect(Math.max(...rates) - Math.min(...rates)).toBeGreaterThan(0.1);
  });
  it('finds how far round Earth the orbit planes are spread', () => {
    expect(planeSpreadDeg([{ RA_OF_ASC_NODE: 350 }, { RA_OF_ASC_NODE: 10 }])).toBeCloseTo(20, 9);
    expect(planeSpreadDeg([0, 90, 180, 270].map((x) => ({ RA_OF_ASC_NODE: x })))).toBe(270);
    expect(planeSpreadDeg([{ RA_OF_ASC_NODE: 42 }])).toBe(0);
    // Seventeen years on, Cosmos 2251's pieces have spread all the way round.
    expect(planeSpreadDeg(cosmos)).toBeGreaterThan(300);
  });
  it('finds the middle half of a list', () => {
    expect(quartiles([5, 1, 4, 2, 3])).toEqual([2, 3, 4]);
    expect(quartiles([]).every(Number.isNaN)).toBe(true);
  });
});

describe('fetchDebris', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('downloads each group and each launch\'s catalogue, and keeps only the event\'s pieces', async () => {
    const asked = [];
    vi.stubGlobal('fetch', async (url) => {
      asked.push(url);
      if (url.includes('GROUP=iridium-33-debris')) return new Response(read('gp-iridium-33-debris.csv'));
      if (url.includes('GROUP=cosmos-2251-debris')) return new Response(read('gp-cosmos-2251-debris.csv'));
      if (url.includes('INTDES=')) {
        const launch = url.includes('1997-051') ? 'IRIDIUM' : 'COSMOS';
        return new Response(JSON.stringify(catalogue.filter((r) => r.OBJECT_NAME.startsWith(launch) || r.OBJECT_NAME.startsWith('SL-'))));
      }
      return new Response('', { status: 404 });
    });
    const d = await fetchDebris(event);
    expect(asked).toHaveLength(4);
    expect(asked.filter((u) => u.includes('FORMAT=csv'))).toHaveLength(2);
    expect(d.records).toHaveLength(iridium.length + cosmos.length);
    expect(d.catalogue.every((r) => of(r.OBJECT_NAME))).toBe(true);
    expect(d.catalogue.some((r) => r.OBJECT_NAME === 'SL-8 DEB')).toBe(false);
    expect(d.stale).toBe(false);
  });
});
