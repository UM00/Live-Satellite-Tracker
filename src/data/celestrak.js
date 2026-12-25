// celestrak.js - orbit data from CelesTrak, the free public satellite catalogue.
//
// CelesTrak serves "GP" (general perturbations) data: each satellite's orbit
// as a set of mean orbital elements at one moment (the EPOCH), exactly the
// input SGP4 expects. We ask for JSON (the "OMM" format), which carries the
// same numbers as the classic two-line elements, with readable names.
//
// BE A GOOD CITIZEN: CelesTrak updates the data only every few hours, and asks
// people not to download the same thing again within 2 hours. Clients that
// hammer it get their address blocked. So every answer is saved in the
// browser with the time it was fetched, and reused until it is 2 hours old.
// If a download fails, an older saved copy is better than nothing, and we
// note the failed try so we don't ask again for another 2 hours either.
// (CelesTrak answers 403 to a repeat request: "GP data has not updated since
// your last successful download". That happens if the page is closed after
// a download but before the 4.7 MB Starlink answer was saved.)
//
// WHERE IT'S SAVED: the browser's Cache API, which holds tens of megabytes.
// (localStorage holds only ~5 MB in total, and Starlink alone is 4.7 MB: saving
// it there would silently fail and we'd download it again on every reload.)

import { parseOmmCsv } from './csv.js';

const GP_URL = 'https://celestrak.org/NORAD/elements/gp.php';
const SATCAT_URL = 'https://celestrak.org/satcat/records.php';
const MAX_AGE_MS = 2 * 60 * 60 * 1000;
const CACHE_NAME = 'celestrak-v1';

/**
 * Orbit records for a CelesTrak query, e.g. { CATNR: 25544 } (one satellite by
 * its catalogue number) or { GROUP: 'starlink' }.
 * allowEmpty: "nothing found" is an answer (records = []) rather than an error,
 * and is saved like any other, so the same empty search isn't sent again.
 * @returns {Promise<{records: object[], fetchedAt: Date, fromCache: boolean, stale: boolean}>}
 */
export function fetchGP(query, { allowEmpty = false } = {}) {
  return fetchCelesTrak(`${GP_URL}?${new URLSearchParams({ ...query, FORMAT: 'json' })}`, parseJsonList, allowEmpty);
}

/**
 * The same records as fetchGP, downloaded as CSV: for a big group (Starlink,
 * ~11,000 satellites) well under half the bytes of the JSON.
 */
export function fetchGPcsv(query) {
  return fetchCelesTrak(`${GP_URL}?${new URLSearchParams({ ...query, FORMAT: 'csv' })}`, parseOmmCsv, false);
}

/** Delete a saved answer (e.g. one superseded by fetchGPcsv), to free the space in the browser. */
export async function forgetGP(query) {
  try {
    if ('caches' in globalThis) await (await caches.open(CACHE_NAME)).delete(`${GP_URL}?${new URLSearchParams({ ...query, FORMAT: 'json' })}`);
  } catch { /* nothing to free */ }
}

/**
 * Catalogue records (SATCAT): what each object IS, not where it is. One per
 * object ever catalogued, including those that have fallen back to Earth:
 * name, type (payload, rocket body, debris), owner, launch date and site,
 * decay date, radar size. Queries: { CATNR }, { NAME } (part of a name),
 * { INTDES } (launch designator, e.g. 1998-067).
 */
export function fetchSatcat(query) {
  return fetchCelesTrak(`${SATCAT_URL}?${new URLSearchParams({ ...query, FORMAT: 'json' })}`, parseJsonList, true);
}

/**
 * Any other CelesTrak address whose answer is text (SOCRATES serves HTML
 * tables and CSV, not JSON), with the same 2-hour saving and back-off.
 * parse(text) turns the answer into `records`; it throws if the answer is wrong.
 * headBytes: read only the start of a big file (it may stop in mid-line).
 */
export function fetchCelesTrakText(url, parse, { headBytes = null } = {}) {
  return fetchCelesTrak(url, parse, false, headBytes);
}

/** The first `bytes` of an answer, for a server that sends more than was asked for. */
async function readHead(reply, bytes) {
  const reader = reply.body.getReader();
  const decoder = new TextDecoder();
  let text = '', left = bytes;
  while (left > 0) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value.subarray(0, left), { stream: true });
    left -= value.length;
  }
  await reader.cancel();
  return text;
}

// For an unknown object CelesTrak answers 200 with plain text: "No GP data
// found", "No SATCAT records found".
const NOTHING_FOUND = /^\s*No .*found/i;

function parseJsonList(text, allowEmpty) {
  if (allowEmpty && NOTHING_FOUND.test(text)) return [];
  let records = null;
  try { records = JSON.parse(text); } catch { /* plain text: an error message */ }
  if (!Array.isArray(records) || (records.length === 0 && !allowEmpty)) throw new Error(`CelesTrak: ${text.slice(0, 80)}`);
  return records;
}

async function fetchCelesTrak(url, parse, allowEmpty, headBytes = null) {
  const saved = await readCache(url, parse, allowEmpty);
  if (saved && Date.now() - saved.fetchedAt < MAX_AGE_MS) {
    return { records: saved.records, fetchedAt: new Date(saved.fetchedAt), fromCache: true, stale: false };
  }
  // Tried and failed less than 2 hours ago: don't ask again yet.
  if (saved && Date.now() - saved.triedAt < MAX_AGE_MS) {
    return { records: saved.records, fetchedAt: new Date(saved.fetchedAt), fromCache: true, stale: true };
  }
  try {
    const reply = await fetch(url, headBytes ? { headers: { Range: `bytes=0-${headBytes - 1}` } } : undefined);
    if (!reply.ok) throw Object.assign(new Error(`CelesTrak answered ${reply.status}`), { status: reply.status });
    const text = headBytes ? await readHead(reply, headBytes) : await reply.text();
    const records = parse(text, allowEmpty);
    const fetchedAt = Date.now();
    await writeCache(url, text, fetchedAt);
    return { records, fetchedAt: new Date(fetchedAt), fromCache: false, stale: false };
  } catch (err) {
    if (saved) {
      await writeCache(url, saved.text, saved.fetchedAt, Date.now());   // remember the failed try
      console.warn(`${err.message}; using the saved copy from ${new Date(saved.fetchedAt).toISOString()}`);
      return { records: saved.records, fetchedAt: new Date(saved.fetchedAt), fromCache: true, stale: true };
    }
    throw err;
  }
}

// The saved answer is stored as a Response, with the download time in a header.
async function readCache(url, parse, allowEmpty) {
  try {
    if (!('caches' in globalThis)) return null;
    const reply = await (await caches.open(CACHE_NAME)).match(url);
    if (!reply) return null;
    const text = await reply.text();
    return {
      fetchedAt: Number(reply.headers.get('x-fetched-at')),
      triedAt: Number(reply.headers.get('x-tried-at') ?? 0),
      text, records: parse(text, allowEmpty),
    };
  } catch { return null; }
}

async function writeCache(url, text, fetchedAt, triedAt = fetchedAt) {
  try {
    if (!('caches' in globalThis)) return;
    const response = new Response(text, {
      headers: { 'content-type': 'text/plain', 'x-fetched-at': String(fetchedAt), 'x-tried-at': String(triedAt) },
    });
    await (await caches.open(CACHE_NAME)).put(url, response);
  } catch (err) {
    console.warn('Could not save the orbit data; it will be downloaded again next time.', err);
  }
}
