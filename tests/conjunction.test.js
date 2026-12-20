import fs from 'node:fs';
import path from 'node:path';
import { json2satrec } from 'satellite.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchConjunctions, parseOmmCsv, parseSocratesCsv, parseSocratesTable, travelTogether } from '../src/data/socrates.js';
import { closestApproach, ellipseOf, encounterPlane, fmtDistance, fmtOdds, impactEnergy } from '../src/orbit/conjunction.js';
import { fmtCountdown } from '../src/ui/conjunctionsPanel.js';

// Real SOCRATES answers from the run of 16 Dec 2026 14:13 UTC, with the orbit
// data each prediction was computed from (data.php).
const DIR = path.join(import.meta.dirname, 'fixtures', 'socrates');
const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');
const top8 = parseSocratesTable(read('top8.html'));
const iss = parseSocratesTable(read('iss.html'));
const dataFor = (c) => {
  const f = `data_${c.a.id}_${c.b.id}.csv`;
  if (!fs.existsSync(path.join(DIR, f))) return null;
  const omm = parseOmmCsv(read(f));
  return [omm.find((o) => o.NORAD_CAT_ID === c.a.id), omm.find((o) => o.NORAD_CAT_ID === c.b.id)].map(json2satrec);
};

describe('parseSocratesTable', () => {
  it('reads the run details', () => {
    expect(top8.run).toEqual({
      asOf: new Date('2026-12-16T14:13:15Z'), start: new Date('2026-12-16T14:00:00Z'), stop: new Date('2026-12-23T14:00:00Z'),
      thresholdKm: 5, primaries: 16963, secondaries: 33066, total: 182588,
    });
  });
  it('reads each approach from its pair of rows', () => {
    expect(top8).toHaveLength(8);
    expect(top8[0]).toEqual({
      a: { id: 61048, name: 'SPACEMOBILE-002', status: '+', dse: 2.777 },
      b: { id: 64901, name: 'CO3D 4', status: '+', dse: 2.13 },
      tca: new Date('2026-12-18T09:11:45.953Z'), rangeKm: 0.008, speedKmS: 12.747, maxProb: 0.03832, dilutionKm: 0.003,
    });
    expect(top8.map((c) => c.rangeKm)).toEqual([...top8.map((c) => c.rangeKm)].sort((x, y) => x - y));   // closest first
    expect(iss.every((c) => c.a.id === 25544 || c.b.id === 25544)).toBe(true);
  });
  it('refuses a page without the table, rather than returning nothing', () => {
    expect(() => parseSocratesTable('<html>Service unavailable</html>')).toThrow(/no results table/);
  });
});

describe('parseSocratesCsv', () => {
  it('reads the start of the results file, dropping the cut-off last line', () => {
    const text = read('sort-minRange-head.csv');
    const records = parseSocratesCsv(text);
    expect(records).toHaveLength(text.split('\n').length - 2);     // less the header and the cut line
    expect(records.find((r) => r.a.id === 59765)).toEqual({
      a: { id: 59765, name: 'STARLINK-11106', status: '+', dse: 4.653 },
      b: { id: 57429, name: 'OBJECT F', status: '?', dse: 4.48 },
      tca: new Date('2026-12-23T18:46:52.512Z'), rangeKm: 0.009, speedKmS: 14.296, maxProb: 1, dilutionKm: 0,
    });
    expect(records.every((r) => r.a.id && r.b.id && r.tca.getTime() && r.rangeKm < 5)).toBe(true);
  });
  it('refuses anything else', () => expect(() => parseSocratesCsv('Service unavailable\n')).toThrow(/SOCRATES results/));
});

// The run of 19 Dec 2026, with craft docked to the ISS at the top of the list.
describe('pairs that travel together', () => {
  const docked = parseSocratesTable(read('docked.html'));
  const moving = docked.filter((c) => c.speedKmS > 0.1);
  const serve = (answers) => {
    const asked = [];
    vi.stubGlobal('fetch', async (url, init) => {
      asked.push({ url, range: init?.headers?.Range });
      const key = Object.keys(answers).find((k) => url.includes(k));
      return key ? new Response(answers[key]) : new Response('', { status: 503 });
    });
    return asked;
  };
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('tells docked craft from slow but real crossings', () => {
    expect(docked).toHaveLength(12);
    expect(moving.length).toBeGreaterThan(0);
    expect(moving.some(travelTogether)).toBe(false);
    expect(docked.filter(travelTogether)).toHaveLength(12 - moving.length);
    expect([...top8, ...iss].some(travelTogether)).toBe(false);
  });
  it('looks further down when they crowd out the list', async () => {
    const asked = serve({ 'table-socrates': read('docked.html'), 'sort-minRange.csv': read('sort-minRange-head.csv') });
    const { records } = await fetchConjunctions({ order: 'MINRANGE' });
    expect(asked).toHaveLength(2);
    expect(asked[1].range).toBe('bytes=0-1048575');
    expect(records[0].a.name).toBe('STARLINK-11106');
    expect(records.some(travelTogether)).toBe(false);
    expect(records.leftOut).toBe(true);
    expect(records.run.total).toBe(docked.run.total);
  });
  it('for one satellite, asks for the fastest and puts the soonest first', async () => {
    const asked = serve({ 'ORDER=TCA': read('docked.html'), 'ORDER=RELSPEED': read('iss.html') });
    const { records } = await fetchConjunctions({ catnr: 25544, order: 'TCA' });
    expect(asked[1].url).toContain('CATNR=25544,&ORDER=RELSPEED');
    const times = records.map((c) => c.tca.getTime());
    expect(times).toEqual([...times].sort((x, y) => x - y));
    expect(records).toHaveLength(iss.length);
  });
  it('keeps the few it has if the second download fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    serve({ 'table-socrates': read('docked.html') });
    expect((await fetchConjunctions({ order: 'MAXPROB' })).records).toHaveLength(moving.length);
  });
  it('asks only once when nothing has to be left out', async () => {
    const asked = serve({ 'table-socrates': read('top8.html') });
    const { records } = await fetchConjunctions();
    expect(asked).toHaveLength(1);
    expect(records).toHaveLength(8);
    expect(records.leftOut).toBe(false);
  });
});

describe('parseOmmCsv', () => {
  it('gives the same fields as the JSON, with numbers as numbers', () => {
    const [a] = parseOmmCsv(read('data_61048_64901.csv'));
    expect(a).toMatchObject({ OBJECT_NAME: 'SPACEMOBILE-002', OBJECT_ID: '2024-163D', EPOCH: '2026-12-15T14:33:32.755104', NORAD_CAT_ID: 61048 });
    expect(a.ECCENTRICITY).toBeCloseTo(0.00028006, 10);
    expect(a.BSTAR).toBeCloseTo(0.43296318e-3, 12);
  });
  it('reads quoted names with commas', () => {
    const [r] = parseOmmCsv('OBJECT_NAME,NORAD_CAT_ID,MEAN_MOTION\n"A, ""B""",5,15.5\n');
    expect(r).toEqual({ OBJECT_NAME: 'A, "B"', NORAD_CAT_ID: 5, MEAN_MOTION: 15.5 });
  });
});

describe('closestApproach reproduces SOCRATES from the same orbit data', () => {
  const cases = [...top8, ...iss].filter(dataFor);
  it('has cases to check', () => expect(cases.length).toBeGreaterThanOrEqual(10));
  for (const c of cases) {
    it(`${c.a.name} / ${c.b.name}: ${c.rangeKm * 1000} m at ${c.speedKmS} km/s`, () => {
      const [A, B] = dataFor(c);
      const ca = closestApproach(A, B, c.tca.getTime());
      expect(Math.abs(ca.ms - c.tca.getTime())).toBeLessThan(1);             // ms (SOCRATES gives ms)
      expect(Math.abs(ca.rangeKm - c.rangeKm)).toBeLessThan(0.0006);          // m (SOCRATES rounds to 1 m)
      expect(ca.speedKmS).toBeCloseTo(c.speedKmS, 3);
    });
  }
  it('finds the moment from a guess a few minutes off', () => {
    const c = top8[0];
    const ca = closestApproach(...dataFor(c), c.tca.getTime() - 200e3);
    expect(Math.abs(ca.ms - c.tca.getTime())).toBeLessThan(1);
  });
});

describe('the geometry of the miss', () => {
  const c = iss.find((x) => x.b.id === 39452);              // ISS and SWARM A, 4.9 km
  const ca = closestApproach(...dataFor(c), c.tca.getTime());
  const v = { x: ca.b.v.x - ca.a.v.x, y: ca.b.v.y - ca.a.v.y, z: ca.b.v.z - ca.a.v.z };
  const r = { x: ca.b.r.x - ca.a.r.x, y: ca.b.r.y - ca.a.r.y, z: ca.b.r.z - ca.a.r.z };
  it('at the closest moment, the miss is at right angles to the relative motion', () => {
    expect((r.x * v.x + r.y * v.y + r.z * v.z) / (ca.rangeKm * ca.speedKmS)).toBeCloseTo(0, 6);
  });
  it('splits the miss into up, along and across without changing its length', () => {
    const { radial, along, cross } = ca.miss;
    expect(Math.hypot(radial, along, cross)).toBeCloseTo(ca.rangeKm, 9);
    expect(radial).toBeLessThan(-4.5);                     // SWARM A passes ~4.9 km below the ISS
  });
  it('puts the whole miss in the encounter plane', () => {
    const plane = encounterPlane(ca);
    expect(Math.hypot(...plane.miss)).toBeCloseTo(ca.rangeKm, 9);
    const e = ellipseOf(plane.cov);
    // Each object: 0.1 km in two directions, 0.3 along track; seen side-on, two objects add up to between 0.14 and 0.45 km.
    expect(e.minor).toBeGreaterThan(0.14 - 1e-9);
    expect(e.major).toBeLessThan(Math.sqrt(2) * 0.3 + 1e-9);
  });
  it('describes the meeting place', () => {
    expect(ca.altKm).toBeGreaterThan(400);
    expect(ca.altKm).toBeLessThan(440);
    expect(ca.crossingDeg).toBeCloseTo(115.1, 0);
  });
});

describe('ellipseOf', () => {
  it('finds axes and angle', () => {
    expect(ellipseOf([[4, 0], [0, 1]])).toEqual({ major: 2, minor: 1, angle: 0 });
    const tilted = ellipseOf([[2.5, 1.5], [1.5, 2.5]]);      // 2 and 1, at 45°
    expect(tilted.major).toBeCloseTo(2, 12);
    expect(tilted.minor).toBeCloseTo(1, 12);
    expect(tilted.angle).toBeCloseTo(Math.PI / 4, 12);
  });
});

describe('words and numbers', () => {
  it('formats odds', () => {
    expect(fmtOdds(3.832e-2)).toBe('1 in 26');
    expect(fmtOdds(6.673e-6)).toBe('1 in 150,000');
    expect(fmtOdds(1)).toMatch(/certain/);
    expect(fmtOdds(0)).toBe('none');
  });
  it('formats distances', () => {
    expect(fmtDistance(0.008)).toBe('8 m');
    expect(fmtDistance(0.18)).toBe('180 m');
    expect(fmtDistance(4.931)).toBe('4.9 km');
    expect(fmtDistance(17.085)).toBe('17 km');
  });
  it('works out the energy of a hit', () => {
    const e = impactEnergy(10);
    expect(e.mjPerKg).toBe(50);
    expect(e.tntKgPerKg).toBeCloseTo(11.95, 2);
  });
  it('counts down', () => {
    expect(fmtCountdown((((1 * 24 + 2) * 60 + 14) * 60 + 33) * 1000 + 400)).toBe('in 1 d 02:14:33');
    expect(fmtCountdown(245e3)).toBe('in 4:05');
    expect(fmtCountdown(12e3)).toBe('in 12 s');
    expect(fmtCountdown(-12e3)).toBe('12 s ago');
  });
});
