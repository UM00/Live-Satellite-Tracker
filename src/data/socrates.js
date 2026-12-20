// socrates.js - predicted close approaches between objects in orbit, from
// CelesTrak's SOCRATES ("Satellite Orbital Conjunction Reports Assessing
// Threatening Encounters in Space").
//
// Each run takes the orbit of everything tracked, about 17,000 "primaries"
// (satellites that are working) against about 33,000 "secondaries"
// (everything else), and steps them all a week ahead looking for any pair
// that comes within 5 km. That is ~180,000 close approaches a week, and the
// run takes most of a day of computing. For each one it reports:
//   TCA         time of closest approach
//   range       how close they get (km)
//   speed       how fast they pass each other (km/s): usually 10-15 for
//               orbits that cross at a wide angle, almost 0 for satellites
//               flying in formation
//   DSE         days from each orbit's measurement (epoch) to the TCA: the
//               older the data at TCA, the less the range can be trusted
//   max prob.   the highest the chance of collision could be, for the worst
//               size of uncertainty (see conjunction.js)
//
// The results come as an HTML table (CORS allowed); there is no JSON. The
// orbit data each prediction used comes as CSV from data.php.
//
// NOT NEAR MISSES: some runs also count craft docked to the ISS (Soyuz,
// Dragon, Progress...), which "approach" every catalogued ISS module on every
// orbit, 5 m apart at 0.000 km/s. On 19 Dec 2026 they were all of the 500
// "most likely to collide". Satellites flying in formation do the same on a
// smaller scale. Pairs that travel together are left out (travelTogether).

import { fetchCelesTrakText } from './celestrak.js';

const BASE = 'https://celestrak.org/SOCRATES';

/** Orders SOCRATES can sort by. */
export const ORDERS = {
  MINRANGE: 'closest first',
  MAXPROB: 'most likely to collide first',
  TCA: 'soonest first',
};

// Two objects sharing an orbit, d km apart, drift past each other at about
// n*d to 2*n*d, where n is the orbit's turning rate (0.0011 rad/s in low
// orbit). At SOCRATES's 5 km limit that is at most 0.011 km/s. Orbits that
// really cross are faster: even 0.3 degrees apart gives 0.04 km/s.
const TOGETHER_KM_S = 0.02;

/** Docked, or flying in formation: close all the time, not a near miss. */
export const travelTogether = (c) => c.speedKmS < TOGETHER_KM_S;

const ENOUGH = 30;                       // fewer real approaches than this: look further down
const DEEP_BYTES = 1024 * 1024;          // ~9,000 approaches; docked craft can fill ~5,000
const SORTED_CSV = { MINRANGE: 'sort-minRange.csv', MAXPROB: 'sort-maxProb.csv' };

const table = (which, order, max) => fetchCelesTrakText(`${BASE}/table-socrates.php?${which}&ORDER=${order}&MAX=${max}`, parseSocratesTable);

/**
 * Close approaches, with the run's details (records.run). Pairs that travel
 * together are left out; records.leftOut says whether there were any.
 * @param {{catnr?: number, order?: string, max?: number}} opts  catnr: only those involving it
 */
export async function fetchConjunctions({ catnr = null, order = 'MINRANGE', max = 50 } = {}) {
  // CATNR=25544, (with the comma) means "25544 with anything".
  const which = catnr ? `CATNR=${catnr},` : 'NAME=,';
  const first = await table(which, order, max);
  const real = first.records.filter((c) => !travelTogether(c));
  const leftOut = real.length < first.records.length;
  const answer = (records) => ({ ...first, records: Object.assign(records.slice(0, max), { run: first.records.run, leftOut }) });
  if (!leftOut || real.length >= ENOUGH) return answer(real);

  // Crowded out: read further down the list.
  try {
    let deeper;
    if (catnr) {
      // Fastest first puts the ones travelling together at the end.
      deeper = (await table(which, 'RELSPEED', 500)).records;
    } else if (SORTED_CSV[order]) {
      // The table stops at 1,000, which docked craft can fill. The whole run
      // (~19 MB) is also there as CSV, already sorted: take the top of that.
      deeper = (await fetchCelesTrakText(`${BASE}/${SORTED_CSV[order]}`, parseSocratesCsv, { headBytes: DEEP_BYTES })).records;
    } else return answer(real);
    const more = deeper.filter((c) => !travelTogether(c));
    if (order === 'TCA') more.sort((x, y) => x.tca - y.tca);
    return answer(more);
  } catch (err) {
    console.warn('SOCRATES, further down the list:', err);
    return answer(real);                 // the few found are better than none
  }
}

/** The two orbits (OMM records) a prediction was computed from. */
export function fetchConjunctionData(idA, idB) {
  return fetchCelesTrakText(`${BASE}/data.php?CATNR=${idA},${idB}`, parseOmmCsv);
}

// ---------------------------------------------------------------- reading the HTML table
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
const cellText = (html) => html.replace(/<[^>]*>/g, '').replace(/&(\w+|#\d+);/g, (m, e) => ENTITIES[e] ?? m).replace(/\s+/g, ' ').trim();
const MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
/** "2026 Dec 16 14:13:15" -> Date (UTC) */
function runDate(text) {
  const m = /(\d{4}) (\w{3}) (\d+) (\d+):(\d+):(\d+)/.exec(text ?? '');
  return m ? new Date(Date.UTC(+m[1], MONTHS[m[2]], +m[3], +m[4], +m[5], +m[6])) : null;
}
/** "SPACEMOBILE-002 [+]" -> { name, status: '+' } */
function nameAndStatus(text) {
  const m = /^(.*?)\s*\[([^\]]*)\]$/.exec(text);
  return m ? { name: m[1], status: m[2].trim() } : { name: text, status: '' };
}

/**
 * The SOCRATES results page -> { run, records }. Each conjunction is two
 * table rows: the first object with the TCA, range and speed; the second
 * object with the probability and dilution threshold.
 */
export function parseSocratesTable(html) {
  const start = html.indexOf('class="center outline"');
  if (start < 0) throw new Error('SOCRATES: no results table in the answer');
  const table = html.slice(start, html.indexOf('</table>', start));
  const rows = table.split(/<tr\b[^>]*>/).slice(1)
    .map((row) => [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((c) => cellText(c[1])))
    .filter((cells) => cells.length >= 6);
  const records = [];
  for (let i = 0; i + 1 < rows.length; i += 2) {
    const [, idA, nameA, dseA, tca, range, speed] = rows[i];
    const [, idB, nameB, dseB, prob, dilution] = rows[i + 1];
    records.push({
      a: { id: Number(idA), ...nameAndStatus(nameA), dse: Number(dseA) },
      b: { id: Number(idB), ...nameAndStatus(nameB), dse: Number(dseB) },
      tca: new Date(`${tca.replace(' ', 'T')}Z`),
      rangeKm: Number(range),
      speedKmS: Number(speed),
      maxProb: Number(prob),
      dilutionKm: Number(dilution),
    });
  }
  if (records.some((r) => !r.a.id || !r.b.id || Number.isNaN(r.tca.getTime()) || Number.isNaN(r.rangeKm))) {
    throw new Error('SOCRATES: the table has changed shape');
  }
  const text = cellText(html.slice(0, start));
  const num = (re) => { const m = re.exec(text); return m ? Number(m[1].replace(/,/g, '')) : null; };
  const run = {
    asOf: runDate(/current as of ([^U]+)UTC/.exec(text)?.[1]),
    start: runDate(/Start = ([^U]+)UTC/.exec(text)?.[1]),
    stop: runDate(/Stop = ([^U]+)UTC/.exec(text)?.[1]),
    thresholdKm: num(/Threshold: ([\d.]+) km/),
    primaries: num(/Considering: ([\d,]+) Primaries/),
    secondaries: num(/([\d,]+) Secondaries/),
    total: num(/\(([\d,]+) Conjunctions\)/),
  };
  return Object.assign(records, { run });
}

// ---------------------------------------------------------------- reading the CSV files
/** One CSV line -> fields (RFC 4180: "quoted, with "" inside"). */
function csvLine(line) {
  const out = [];
  let field = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { out.push(field); field = ''; } else field += c;
  }
  out.push(field);
  return out;
}

/**
 * The start of a SOCRATES results file -> the same records as the HTML table.
 * The last line is dropped unless it is complete (it may be cut off).
 */
export function parseSocratesCsv(text) {
  const lines = text.slice(0, text.lastIndexOf('\n') + 1).split(/\r?\n/).filter((l) => l.trim());
  const head = csvLine(lines[0] ?? '');
  const col = (name) => {
    const i = head.indexOf(name);
    if (i < 0) throw new Error(`SOCRATES results: no ${name} in ${text.slice(0, 80)}`);
    return i;
  };
  const object = (n) => [col(`NORAD_CAT_ID_${n}`), col(`OBJECT_NAME_${n}`), col(`DSE_${n}`)];
  const A = object(1), B = object(2);
  const [tca, range, speed, prob, dilution] = ['TCA', 'TCA_RANGE', 'TCA_RELATIVE_SPEED', 'MAX_PROB', 'DILUTION'].map(col);
  return lines.slice(1).map((line) => {
    const f = csvLine(line);
    const of = ([id, name, dse]) => ({ id: Number(f[id]), ...nameAndStatus(f[name]), dse: Number(f[dse]) });
    return {
      a: of(A), b: of(B),
      tca: new Date(`${f[tca].replace(' ', 'T')}Z`),
      rangeKm: Number(f[range]), speedKmS: Number(f[speed]), maxProb: Number(f[prob]), dilutionKm: Number(f[dilution]),
    };
  });
}

const TEXT_FIELDS = new Set(['OBJECT_NAME', 'OBJECT_ID', 'EPOCH', 'CLASSIFICATION_TYPE']);

/** OMM as CSV (a header line, then one line per object) -> the same records as the JSON. */
export function parseOmmCsv(text) {
  const lines = text.trim().split(/\r?\n/).filter((l) => l.trim());
  const head = csvLine(lines[0] ?? '');
  if (!head.includes('MEAN_MOTION') || !head.includes('NORAD_CAT_ID')) throw new Error(`SOCRATES data: ${text.slice(0, 80)}`);
  return lines.slice(1).map((line) => {
    const cells = csvLine(line);
    return Object.fromEntries(head.map((key, i) => [key, TEXT_FIELDS.has(key) ? cells[i] : Number(cells[i])]));
  });
}
