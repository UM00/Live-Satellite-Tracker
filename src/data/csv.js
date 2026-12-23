// csv.js - reading CelesTrak's CSV (RFC 4180) answers.
//
// CelesTrak serves the same orbit data (OMM) as JSON or CSV. CSV names each
// field once, in the header, instead of on every record, so for the ~11,000
// Starlinks it is well under half the size, even after both are compressed.

/** One CSV line -> fields (RFC 4180: "quoted, with "" inside"). */
export function csvLine(line) {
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

const TEXT_FIELDS = new Set(['OBJECT_NAME', 'OBJECT_ID', 'EPOCH', 'CLASSIFICATION_TYPE']);

/** OMM as CSV (a header line, then one line per object) -> the same records as the JSON. */
export function parseOmmCsv(text) {
  const lines = text.trim().split(/\r?\n/).filter((l) => l.trim());
  const head = csvLine(lines[0] ?? '');
  if (!head.includes('MEAN_MOTION') || !head.includes('NORAD_CAT_ID')) throw new Error(`CelesTrak CSV: ${text.slice(0, 80)}`);
  return lines.slice(1).map((line) => {
    const cells = csvLine(line);
    return Object.fromEntries(head.map((key, i) => [key, TEXT_FIELDS.has(key) ? cells[i] : Number(cells[i])]));
  });
}
