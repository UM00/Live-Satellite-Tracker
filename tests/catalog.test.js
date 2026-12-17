import { afterEach, describe as group, expect, it, vi } from 'vitest';
import { aboutText, describe, fmtDay, onEarthOrbit, orbitClass, parseQuery, rankResults, stdMagFromRcs } from '../src/data/catalog.js';
import { fetchGP, fetchSatcat } from '../src/data/celestrak.js';

// Real SATCAT records (celestrak.org/satcat/records.php, December 2026).
const rec = (o) => ({ DATA_STATUS_CODE: '', ORBIT_TYPE: 'ORB', ORBIT_CENTER: 'EA', DECAY_DATE: '', ...o });
const TIANHE = rec({ OBJECT_NAME: 'CSS (TIANHE)', OBJECT_ID: '2021-035A', NORAD_CAT_ID: 48274, OBJECT_TYPE: 'PAY', OPS_STATUS_CODE: '+', OWNER: 'PRC', LAUNCH_DATE: '2021-04-29', LAUNCH_SITE: 'WSC', PERIOD: 92.35, INCLINATION: 41.47, APOGEE: 394, PERIGEE: 386, RCS: null });
const WENTIAN = rec({ OBJECT_NAME: 'CSS (WENTIAN)', OBJECT_ID: '2022-085A', NORAD_CAT_ID: 53239, OBJECT_TYPE: 'PAY', OPS_STATUS_CODE: '+', OWNER: 'PRC', LAUNCH_DATE: '2022-07-24', LAUNCH_SITE: 'WSC', PERIOD: 92.35, INCLINATION: 41.47, APOGEE: 394, PERIGEE: 386, RCS: null, ORBIT_CENTER: '48274', ORBIT_TYPE: 'DOC' });
const CSSWE = rec({ OBJECT_NAME: 'CSSWE', OBJECT_ID: '2012-048D', NORAD_CAT_ID: 38761, OBJECT_TYPE: 'PAY', OPS_STATUS_CODE: '-', OWNER: 'US', LAUNCH_DATE: '2012-09-13', LAUNCH_SITE: 'AFWTR', PERIOD: 92.58, INCLINATION: 64.66, APOGEE: 415, PERIGEE: 387, RCS: null });
const HST = rec({ OBJECT_NAME: 'HST', OBJECT_ID: '1990-037B', NORAD_CAT_ID: 20580, OBJECT_TYPE: 'PAY', OPS_STATUS_CODE: '+', OWNER: 'US', LAUNCH_DATE: '1990-04-24', LAUNCH_SITE: 'AFETR', PERIOD: 93.96, INCLINATION: 28.47, APOGEE: 469, PERIGEE: 467, RCS: 28.0799 });
const SPUTNIK1 = rec({ OBJECT_NAME: 'SPUTNIK 1', OBJECT_ID: '1957-001B', NORAD_CAT_ID: 2, OBJECT_TYPE: 'PAY', OPS_STATUS_CODE: 'D', OWNER: 'CIS', LAUNCH_DATE: '1957-10-04', LAUNCH_SITE: 'TYMSC', DECAY_DATE: '1958-01-03', PERIOD: 96.1, INCLINATION: 65, APOGEE: 1080, PERIGEE: 64, RCS: null, ORBIT_TYPE: 'IMP' });
const CZ2C_RB = rec({ OBJECT_NAME: 'CZ-2C R/B', OBJECT_ID: '2004-029B', NORAD_CAT_ID: 28448, OBJECT_TYPE: 'R/B', OPS_STATUS_CODE: '', OWNER: 'PRC', LAUNCH_DATE: '2004-07-25', LAUNCH_SITE: 'TAISC', PERIOD: 615.2, INCLINATION: 88.09, APOGEE: 34932, PERIGEE: 234, RCS: 3.138 });
const GOES18 = rec({ OBJECT_NAME: 'GOES 18', OBJECT_ID: '2022-021A', NORAD_CAT_ID: 51850, OBJECT_TYPE: 'PAY', OPS_STATUS_CODE: '+', OWNER: 'US', LAUNCH_DATE: '2022-03-01', LAUNCH_SITE: 'AFETR', PERIOD: 1436.1, INCLINATION: 0.07, APOGEE: 35788, PERIGEE: 35786, RCS: null });
const NOAA19 = rec({ OBJECT_NAME: 'NOAA 19', OBJECT_ID: '2009-005A', NORAD_CAT_ID: 33591, OBJECT_TYPE: 'PAY', OPS_STATUS_CODE: '-', OWNER: 'US', LAUNCH_DATE: '2009-02-06', LAUNCH_SITE: 'AFWTR', PERIOD: 101.87, INCLINATION: 98.93, APOGEE: 857, PERIGEE: 838, RCS: 5.123 });
const NOAA1_DEB = rec({ OBJECT_NAME: 'NOAA 1 DEB', OBJECT_ID: '1970-106C', NORAD_CAT_ID: 8828, OBJECT_TYPE: 'DEB', OPS_STATUS_CODE: '', OWNER: 'US', LAUNCH_DATE: '1970-12-11', LAUNCH_SITE: 'AFWTR', PERIOD: 116.15, INCLINATION: 102.27, APOGEE: 1530, PERIGEE: 1486, RCS: 0.0397 });
const JWST = rec({ OBJECT_NAME: 'JWST', OBJECT_ID: '2021-130A', NORAD_CAT_ID: 50463, OBJECT_TYPE: 'PAY', OPS_STATUS_CODE: '+', OWNER: 'US', LAUNCH_DATE: '2021-12-25', LAUNCH_SITE: 'FRGUI', PERIOD: null, INCLINATION: null, APOGEE: null, PERIGEE: null, RCS: null, ORBIT_CENTER: 'EL2' });

group('parseQuery', () => {
  it('reads catalogue numbers, including six-digit ones and a leading #', () => {
    expect(parseQuery('25544')).toMatchObject({ by: 'number', query: { CATNR: '25544' } });
    expect(parseQuery(' #101286 ')).toMatchObject({ by: 'number', query: { CATNR: '101286' } });
    expect(parseQuery('00005').query).toEqual({ CATNR: '5' });
  });
  it('reads international designators (launch year-number, piece letter)', () => {
    expect(parseQuery('1998-067')).toMatchObject({ by: 'launch', query: { INTDES: '1998-067' } });
    expect(parseQuery('1998-067a').query).toEqual({ INTDES: '1998-067A' });
  });
  it('searches names in capitals, with spaces tidied', () => {
    expect(parseQuery('  noaa   19 ')).toMatchObject({ by: 'name', query: { NAME: 'NOAA 19' }, exact: 'NOAA 19' });
    expect(parseQuery('cz-2c r/b').query).toEqual({ NAME: 'CZ-2C R/B' });
  });
  it('translates the common names the catalogue does not use, and says so', () => {
    expect(parseQuery('Tiangong')).toMatchObject({ query: { NAME: 'CSS' } });
    expect(parseQuery('Tiangong').note).toMatch(/CSS/);
    expect(parseQuery('hubble').query).toEqual({ NAME: 'HST' });
  });
  it('refuses what would only earn an error from CelesTrak', () => {
    expect(parseQuery('').error).toBeTruthy();
    expect(parseQuery('ab').error).toMatch(/3 characters/);
    expect(parseQuery('ISS; drop').error).toBeTruthy();
    expect(parseQuery('<script>').error).toBeTruthy();
  });
});

group('rankResults', () => {
  it('puts the exact name first, then what is still up, satellites before stages before debris', () => {
    const names = rankResults([NOAA1_DEB, SPUTNIK1, CZ2C_RB, NOAA19, CSSWE], 'NOAA 19').map((r) => r.OBJECT_NAME);
    expect(names).toEqual(['NOAA 19', 'CSSWE', 'CZ-2C R/B', 'NOAA 1 DEB', 'SPUTNIK 1']);
  });
  it('treats "NAME (MODULE)" as an exact match: CSS finds the station before CSSWE', () => {
    expect(rankResults([CSSWE, WENTIAN, TIANHE], 'CSS').map((r) => r.NORAD_CAT_ID)).toEqual([48274, 53239, 38761]);
  });
  it('does not change the list it is given', () => {
    const list = [SPUTNIK1, HST];
    rankResults(list, 'X');
    expect(list[0]).toBe(SPUTNIK1);
  });
});

group('describe', () => {
  it('can follow what is up, including modules docked to another', () => {
    expect([TIANHE, WENTIAN, HST, CZ2C_RB, NOAA1_DEB].every(onEarthOrbit)).toBe(true);
    expect(onEarthOrbit(SPUTNIK1)).toBe(false);
    expect(onEarthOrbit(JWST)).toBe(false);
  });
  it('puts the codes in words', () => {
    expect(describe(TIANHE)).toMatchObject({ id: 48274, type: 'satellite', owner: 'China', site: 'Wenchang', status: 'working', year: '2021', trackable: true });
    expect(describe(TIANHE).where).toBe('390 km up, low orbit');
    expect(describe(CZ2C_RB)).toMatchObject({ type: 'rocket body', site: 'Taiyuan', status: '' });
    expect(describe(CZ2C_RB).where).toBe('234–34,932 km up, long, stretched orbit');
    expect(describe(GOES18).where).toBe('35,787 km up, geostationary');
    expect(describe(SPUTNIK1)).toMatchObject({ owner: 'USSR / Russia', trackable: false, where: 'came down 3 Jan 1958' });
    expect(describe(JWST).where).toMatch(/not orbiting Earth: near the Sun–Earth L2/);
    expect(describe(WENTIAN)).toMatchObject({ docked: true, dockedTo: 48274 });
  });
  it('writes a card text', () => {
    expect(aboutText(WENTIAN)).toBe('A satellite (China), launched 24 Jul 2022 from Wenchang. Working. Docked to catalogue number 48274, so it moves with it. International designator 2022-085A.');
    expect(aboutText(NOAA1_DEB)).toMatch(/^A piece of debris \(USA\), launched 11 Dec 1970 from Vandenberg\. Radar size 0\.040 m² \(small\)\./);
    expect(aboutText(CZ2C_RB)).toMatch(/^A rocket body/);
  });
  it('formats dates and orbit kinds', () => {
    expect(fmtDay('2021-04-29')).toBe('29 Apr 2021');
    expect(fmtDay('')).toBe('');
    expect(orbitClass(19100, 19140, 676)).toBe('medium orbit');   // a GPS-like orbit
  });
});

group('stdMagFromRcs', () => {
  it('matches the two points it was fitted to (ISS, Hubble)', () => {
    expect(stdMagFromRcs(399.05)).toBeCloseTo(-1.8, 1);
    expect(stdMagFromRcs(28.08)).toBeCloseTo(2.2, 1);
  });
  it('makes smaller things fainter, and stays within sensible limits', () => {
    expect(stdMagFromRcs(5.123)).toBeGreaterThan(stdMagFromRcs(28.08));
    expect(stdMagFromRcs(0.0397)).toBeGreaterThan(11);
    expect(stdMagFromRcs(1e-6)).toBe(15);
    expect(stdMagFromRcs(1e6)).toBe(-2);
  });
  it('gives null when no size is published', () => {
    expect(stdMagFromRcs(null)).toBeNull();
    expect(stdMagFromRcs(0)).toBeNull();
  });
});

group('CelesTrak "nothing found" answers', () => {
  afterEach(() => vi.unstubAllGlobals());
  const reply = (text) => vi.fn(async () => new Response(text, { status: 200 }));

  it('are an empty list for a search, not an error', async () => {
    vi.stubGlobal('fetch', reply('No SATCAT records found'));
    await expect(fetchSatcat({ NAME: 'ZZQQXX' })).resolves.toMatchObject({ records: [] });
    vi.stubGlobal('fetch', reply('No GP data found'));
    await expect(fetchGP({ CATNR: 2 }, { allowEmpty: true })).resolves.toMatchObject({ records: [] });
  });
  it('are still an error where a satellite was expected', async () => {
    vi.stubGlobal('fetch', reply('No GP data found'));
    await expect(fetchGP({ CATNR: 2 })).rejects.toThrow(/No GP data found/);
  });
  it('asks for JSON from the right address', async () => {
    const f = vi.fn(async () => new Response('[]', { status: 200 }));
    vi.stubGlobal('fetch', f);
    await fetchSatcat({ NAME: 'CZ-2C R/B' });
    expect(f.mock.calls[0][0]).toBe('https://celestrak.org/satcat/records.php?NAME=CZ-2C+R%2FB&FORMAT=json');
  });
});
