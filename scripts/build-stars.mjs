// build-stars.mjs - make src/data/stars.json from the Yale Bright Star Catalogue.
//
//   node scripts/build-stars.mjs "<path to>/bright_stars.json"
//
// The input is the file the Solar System Simulator downloads from VizieR
// (catalogue V/50, the Yale Bright Star Catalogue, 5th edition):
//   [[ra_deg, dec_deg, vmag, b_minus_v, name], ...]   9,096 stars
// where `name` is the catalogue's 10-character name with leading spaces
// removed: Flamsteed number, Bayer letter (3 chars), superscript digit,
// constellation (3 chars), e.g. "21Alp And", "Alp1Cru", "33 Psc".
//
// We keep stars to magnitude 6.0 (the naked-eye limit on a good night) and
// split the name so the constellation figures can find stars by Bayer letter.
// Output rows: [ra, dec, mag, bv, bayer, con]   (bayer "" if it has none)

import { readFileSync, writeFileSync } from 'node:fs';

const [, , input] = process.argv;
if (!input) { console.error('usage: node scripts/build-stars.mjs <bright_stars.json>'); process.exit(1); }

// The simulator's copy has runs of spaces collapsed ("13Mu Gem", not "13Mu  Gem"),
// so the fixed-width columns are gone: read the parts with a pattern instead.
//   optional Flamsteed number, optional Greek letter + superscript digit, constellation
const NAME = /^(\d*)\s*(?:(Alp|Bet|Gam|Del|Eps|Zet|Eta|The|Iot|Kap|Lam|Mu|Nu|Xi|Omi|Pi|Rho|Sig|Tau|Ups|Phi|Chi|Psi|Ome)\s?(\d?))?\s*([A-Z][A-Za-z]{2})$/;

export function splitName(name) {
  const m = NAME.exec(name.trim());
  if (!m) return { bayer: '', con: '' };
  return { bayer: m[2] ? m[2] + m[3] : '', con: m[4] };
}

const rows = JSON.parse(readFileSync(input, 'utf8'))
  .filter(([, , mag]) => mag != null && mag <= 6.0)
  .map(([ra, dec, mag, bv, name]) => {
    const { bayer, con } = splitName(name);
    return [+ra.toFixed(4), +dec.toFixed(4), mag, bv ?? 0.6, bayer, con];
  })
  .sort((a, b) => a[2] - b[2]);                       // brightest first

writeFileSync(new URL('../src/data/stars.json', import.meta.url), JSON.stringify(rows));
console.log(`${rows.length} stars, ${rows.filter((r) => r[4]).length} with Bayer letters`);
