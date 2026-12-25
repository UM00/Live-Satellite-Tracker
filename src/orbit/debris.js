// debris.js - what became of the pieces of a break-up.
//
// HOW A CLOUD BECOMES A SHELL: at the moment of the break-up every piece is
// at the same place, in almost the same orbit plane. But Earth is not a
// perfect ball: its equator bulges out by 21 km. The bulge pulls on every
// orbit and turns its plane slowly about Earth's axis ("nodal precession"),
// at a rate that depends on the orbit's height and tilt:
//     dΩ/dt = -3/2 · n · J2 · (R / p)² · cos i
// (n: the orbit's mean motion, p = a(1 - e²), R: Earth's radius, J2: the
// size of the bulge). Pieces thrown into slightly different orbits turn at
// slightly different rates, so over the years their planes fan out, until
// the cloud wraps all the way round Earth. The ISS's plane turns 5° a day
// westward; sun-synchronous satellites are tilted so theirs turns 1° a day
// eastward, keeping pace with Earth's trip round the Sun.
//
// THE GABBARD DIAGRAM: each piece drawn twice, its highest point (apogee)
// and lowest (perigee), against the time it takes to go round (period). The
// pieces form an X crossing at the parent's orbit: a piece thrown forward
// gained speed, climbed into a bigger orbit and goes round more slowly (to
// the right); one thrown backward lost speed and dropped into a smaller,
// faster orbit (to the left). Each keeps passing the break-up point, so one
// end of its orbit stays at that height: the arms of the X.

const MU = 398600.4418;              // Earth's GM, km³/s²
const R = 6378.137;                  // Earth's equatorial radius, km
const J2 = 1.08262668e-3;            // how much the equator bulges (WGS-84)
const DEG = 180 / Math.PI;

/** Size and shape of an orbit from its OMM record. */
export function orbitHeights(record) {
  const n = (record.MEAN_MOTION * 2 * Math.PI) / 86400;          // rad/s
  const a = Math.cbrt(MU / (n * n));
  const e = record.ECCENTRICITY;
  return { periodMin: 1440 / record.MEAN_MOTION, apogeeKm: a * (1 + e) - R, perigeeKm: a * (1 - e) - R };
}

/** How fast the orbit's plane turns about Earth's axis, degrees a day (negative: westward). */
export function nodalDriftDegPerDay(record) {
  const n = (record.MEAN_MOTION * 2 * Math.PI) / 86400;
  const a = Math.cbrt(MU / (n * n));
  const p = a * (1 - record.ECCENTRICITY ** 2);
  return -1.5 * n * J2 * (R / p) ** 2 * Math.cos(record.INCLINATION / DEG) * 86400 * DEG;
}

/**
 * How far round Earth the orbit planes are spread: the smallest arc (degrees)
 * holding every plane's crossing of the equator (RA_OF_ASC_NODE).
 */
export function planeSpreadDeg(records) {
  const nodes = records.map((r) => ((r.RA_OF_ASC_NODE % 360) + 360) % 360).sort((x, y) => x - y);
  if (nodes.length < 2) return 0;
  let gap = 360 - nodes[nodes.length - 1] + nodes[0];              // the gap across 0°
  for (let i = 1; i < nodes.length; i++) gap = Math.max(gap, nodes[i] - nodes[i - 1]);
  return 360 - gap;
}

/**
 * Counts from the catalogue: how many pieces were tracked, how many are
 * still up, and how many fell back each year from the event to `now`.
 * @param {object[]} catalogue  SATCAT records of the event's pieces (data/debris.js)
 * @param {(name: string) => {part, isParent}|null} partOf
 */
export function fates(catalogue, partOf, eventDate, now) {
  const firstYear = Number(eventDate.slice(0, 4));
  const lastYear = now.getUTCFullYear();
  const perYear = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => ({ year: firstYear + i, count: 0 }));
  const parts = new Map();
  let pieces = 0, up = 0;
  for (const r of catalogue) {
    const of = partOf(r.OBJECT_NAME);
    if (!of || of.isParent) continue;
    const fell = r.DECAY_DATE ? new Date(`${r.DECAY_DATE}T00:00:00Z`) : null;
    const stillUp = !fell || fell > now;
    pieces++;
    if (stillUp) up++;
    const p = parts.get(of.part) ?? { part: of.part, pieces: 0, up: 0 };
    p.pieces++;
    if (stillUp) p.up++;
    parts.set(of.part, p);
    // Before the event: a piece from an older, smaller break-up of the same satellite.
    if (!stillUp && fell.getUTCFullYear() >= firstYear) perYear[fell.getUTCFullYear() - firstYear].count++;
  }
  return { pieces, up, fallen: pieces - up, perYear, parts: [...parts.values()] };
}

/** The middle half of a list of numbers: [25th, 50th, 75th percentile]. */
export function quartiles(values) {
  const v = [...values].sort((x, y) => x - y);
  const at = (q) => v[Math.min(v.length - 1, Math.max(0, Math.round(q * (v.length - 1))))];
  return v.length ? [at(0.25), at(0.5), at(0.75)] : [NaN, NaN, NaN];
}
