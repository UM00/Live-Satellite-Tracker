import fs from 'node:fs';
import path from 'node:path';
import { json2satrec, propagate } from 'satellite.js';
import { describe, expect, it } from 'vitest';
import { parseOmmCsv } from '../src/data/csv.js';

// The ISS downloaded from CelesTrak twice, a minute apart on 23 Dec 2026: as JSON and as CSV.
const DIR = path.join(import.meta.dirname, 'fixtures', 'celestrak');
const [json] = JSON.parse(fs.readFileSync(path.join(DIR, 'iss.json'), 'utf8'));
const [csv] = parseOmmCsv(fs.readFileSync(path.join(DIR, 'iss.csv'), 'utf8'));

describe('orbit data as CSV', () => {
  it('gives exactly the records the JSON gives', () => {
    expect(csv).toEqual(json);
  });
  it('so SGP4 puts the satellite in the same place', () => {
    const t = new Date('2026-12-24T00:00:00Z');
    expect(propagate(json2satrec(csv), t).position).toEqual(propagate(json2satrec(json), t).position);
  });
  it('refuses an answer that is not orbit data', () => {
    expect(() => parseOmmCsv('No GP data found')).toThrow(/CelesTrak CSV/);
  });
});
