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
// If a download fails, an older saved copy is better than nothing.
//
// WHERE IT'S SAVED: the browser's Cache API, which holds tens of megabytes.
// (localStorage holds only ~5 MB in total, and Starlink alone is 4.7 MB: saving
// it there would silently fail and we'd download it again on every reload.)

const BASE = 'https://celestrak.org/NORAD/elements/gp.php';
const MAX_AGE_MS = 2 * 60 * 60 * 1000;
const CACHE_NAME = 'celestrak-v1';

/**
 * Orbit records for a CelesTrak query, e.g. { CATNR: 25544 } (one satellite by
 * its catalogue number) or { GROUP: 'starlink' }.
 * @returns {Promise<{records: object[], fetchedAt: Date, fromCache: boolean, stale: boolean}>}
 */
export async function fetchGP(query) {
  const url = `${BASE}?${new URLSearchParams({ ...query, FORMAT: 'json' })}`;
  const saved = await readCache(url);
  if (saved && Date.now() - saved.fetchedAt < MAX_AGE_MS) {
    return { records: saved.records, fetchedAt: new Date(saved.fetchedAt), fromCache: true, stale: false };
  }
  try {
    const reply = await fetch(url);
    if (!reply.ok) throw new Error(`CelesTrak answered ${reply.status}`);
    // For an unknown satellite CelesTrak answers 200 with plain text ("No GP data found").
    const text = await reply.text();
    const records = JSON.parse(text);
    if (!Array.isArray(records) || records.length === 0) throw new Error(`CelesTrak: ${text.slice(0, 80)}`);
    const fetchedAt = Date.now();
    await writeCache(url, text, fetchedAt);
    return { records, fetchedAt: new Date(fetchedAt), fromCache: false, stale: false };
  } catch (err) {
    if (saved) {
      console.warn(`${err.message}; using the saved copy from ${new Date(saved.fetchedAt).toISOString()}`);
      return { records: saved.records, fetchedAt: new Date(saved.fetchedAt), fromCache: true, stale: true };
    }
    throw err;
  }
}

// The saved answer is stored as a Response, with the download time in a header.
async function readCache(url) {
  try {
    if (!('caches' in globalThis)) return null;
    const reply = await (await caches.open(CACHE_NAME)).match(url);
    if (!reply) return null;
    return { fetchedAt: Number(reply.headers.get('x-fetched-at')), records: await reply.json() };
  } catch { return null; }
}

async function writeCache(url, text, fetchedAt) {
  try {
    if (!('caches' in globalThis)) return;
    const response = new Response(text, {
      headers: { 'content-type': 'application/json', 'x-fetched-at': String(fetchedAt) },
    });
    await (await caches.open(CACHE_NAME)).put(url, response);
  } catch (err) {
    console.warn('Could not save the orbit data; it will be downloaded again next time.', err);
  }
}
