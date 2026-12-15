// nightSky.js - stars, constellation figures, the Moon and planets, in YOUR sky.
//
// The same idea as for the Sun (passes.js sunLook): take a direction in the
// inertial frame, undo Earth's turn (GMST) to get it in the Earth-fixed frame,
// then measure it against your local east, north and up. For stars and
// planets the direction from you equals the direction from Earth's centre
// (they're far away); the Moon is close, so for it we subtract your position.

import STAR_ROWS from '../data/stars.json';
import { CONSTELLATION_NAMES, FIGURES, FIGURE_NICKNAMES, STAR_NAMES } from './constellations.js';
import { applyMatrix, precessionMatrix, raDecToVector } from './precession.js';
import { gmst } from './sidereal.js';
import { sunDirection } from './sun.js';
import { moonPhase, moonPosition, phaseName } from './moon.js';
import { planetPositions } from './planets.js';
import { eciToEcef, lookAngles } from '../orbit/passes.js';

const DEG = Math.PI / 180;
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

// ---------------------------------------------------------------- the catalogue

/** All 5,080 stars to magnitude 6, brightest first. `id` drops the superscript: "Alp1 Cen" -> "Alp Cen". */
export const STARS = STAR_ROWS.map(([ra, dec, mag, bv, bayer, con]) => {
  const id = bayer ? `${bayer.replace(/\d$/, '')} ${con}` : '';
  return { ra, dec, mag, bv, bayer, con, id, name: STAR_NAMES[id] ?? null, j2000: raDecToVector(ra, dec) };
});

/**
 * Find a star by Bayer name: "Alp" in `con`, or a full "Alp And".
 * A close pair (Alp1 and Alp2 Cru) gives the brighter, because the list is brightest first.
 */
export function findStar(name, con) {
  const id = name.includes(' ') ? name : `${name} ${con}`;
  return STARS.findIndex((s) => s.id === id);
}

/** Every figure line as a pair of star indices, checked once at load. */
export const FIGURE_LINES = Object.entries(FIGURES).flatMap(([con, chains]) => chains.flatMap((chain) =>
  chain.slice(1).map((name, k) => ({ con, a: findStar(chain[k], con), b: findStar(name, con) }))));

const FIGURE_STARS = new Set(FIGURE_LINES.flatMap((l) => [l.a, l.b]));

/** A star's everyday description: "Vega (alpha Lyrae), in Lyra". */
export function starLabel(star) {
  const con = CONSTELLATION_NAMES[star.con] ?? star.con;
  return star.name ? `${star.name}, in ${con}` : `a star in ${con}`;
}

export const figureName = (con) => FIGURE_NICKNAMES[con] ?? CONSTELLATION_NAMES[con] ?? con;

// ---------------------------------------------------------------- positions in your sky

// Today's precessed star directions. Precession moves stars ~0.004 deg a month,
// so recomputing once a day is far more than enough.
let precessed = { day: NaN, dirs: null };
function starDirections(date) {
  const day = Math.floor(date.getTime() / 86400000);
  if (precessed.day !== day) {
    const P = precessionMatrix(date);
    precessed = { day, dirs: STARS.map((s) => applyMatrix(P, s.j2000)) };
  }
  return precessed.dirs;
}

/** A direction (unit vector, inertial frame of date) -> { az, el } in degrees. */
export function directionLook(observer, gmstRad, dir) {
  const d = eciToEcef(dir, gmstRad);
  let az = Math.atan2(dot(d, observer.east), dot(d, observer.north)) / DEG;
  if (az < 0) az += 360;
  return { az, el: Math.asin(Math.min(1, Math.max(-1, dot(d, observer.up)))) / DEG };
}

/** One star (index into STARS) in your sky, above the horizon or not. */
export function starLook(observer, date, i) {
  return directionLook(observer, gmst(date), starDirections(date)[i]);
}

/**
 * Everything in your sky at `date` (besides satellites).
 * @param {object} observer  from makeObserver
 * @param {object} [opts]
 * @param {number} [opts.starLimit=6]  faintest star to return
 * @returns {{
 *   stars: {i:number, az:number, el:number}[],                    above the horizon, star = STARS[i]
 *   lines: {con:string, a:{az,el}, b:{az,el}}[],                  figure lines with an end above the horizon
 *   moon: {az, el, lit, phaseAngle, waxing, phase:string, magnitude, toSun:{az,el}},
 *   planets: {name, az, el, magnitude}[],                        all five, above the horizon or not
 * }}
 */
export function nightSky(observer, date, { starLimit = 6 } = {}) {
  const g = gmst(date);
  const dirs = starDirections(date);
  const look = new Map();
  const stars = [];
  for (let i = 0; i < STARS.length; i++) {
    if (STARS[i].mag > starLimit && !FIGURE_STARS.has(i)) continue;
    const p = directionLook(observer, g, dirs[i]);
    look.set(i, p);
    if (STARS[i].mag <= starLimit && p.el > 0) stars.push({ i, ...p });
  }
  const lines = [];
  for (const l of FIGURE_LINES) {
    const a = look.get(l.a), b = look.get(l.b);
    if (a.el > 0 || b.el > 0) lines.push({ con: l.con, a, b });
  }
  const planets = planetPositions(date).map((p) => ({ name: p.name, magnitude: p.magnitude, ...directionLook(observer, g, p.dir) }));
  return { stars, lines, moon: moonInSky(observer, date, g), planets };
}

function moonInSky(observer, date, g) {
  const moonEcef = eciToEcef(moonPosition(date), g);
  const sunEcef = eciToEcef(sunDirection(date), g);
  const look = lookAngles(observer, moonEcef);               // from YOUR spot: parallax included
  const phase = moonPhase(moonEcef, observer.ecef, sunEcef);
  // Waxing (growing) or waning: is more of it lit an hour from now?
  const later = new Date(date.getTime() + 3600e3), gl = gmst(later);
  const litLater = moonPhase(eciToEcef(moonPosition(later), gl), observer.ecef,
    eciToEcef(sunDirection(later), gl)).lit;
  const waxing = litLater > phase.lit;
  // A point a little way from the Moon toward the Sun, so the chart knows which side is lit.
  const toMoon = { x: moonEcef.x - observer.ecef.x, y: moonEcef.y - observer.ecef.y, z: moonEcef.z - observer.ecef.z };
  const m = Math.hypot(toMoon.x, toMoon.y, toMoon.z);
  const u = { x: toMoon.x / m, y: toMoon.y / m, z: toMoon.z / m };
  const along = dot(sunEcef, u);
  const side = { x: sunEcef.x - along * u.x, y: sunEcef.y - along * u.y, z: sunEcef.z - along * u.z };
  const s = Math.hypot(side.x, side.y, side.z) || 1;
  const nudge = { x: u.x + 0.05 * side.x / s, y: u.y + 0.05 * side.y / s, z: u.z + 0.05 * side.z / s };
  const toSun = { az: Math.atan2(dot(nudge, observer.east), dot(nudge, observer.north)) / DEG, el: Math.asin(dot(nudge, observer.up) / Math.hypot(nudge.x, nudge.y, nudge.z)) / DEG };
  return { az: look.az, el: look.el, lit: phase.lit, phaseAngle: phase.phaseAngle, waxing, phase: phaseName(phase.lit, waxing), magnitude: phase.magnitude, toSun };
}

// ---------------------------------------------------------------- landmarks

// A sky direction as a local unit vector (x east, y north, z up).
const local = ({ az, el }) => ({ x: Math.cos(el * DEG) * Math.sin(az * DEG), y: Math.cos(el * DEG) * Math.cos(az * DEG), z: Math.sin(el * DEG) });
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
export const separation = (p, q) => Math.acos(Math.min(1, Math.max(-1, dot(local(p), local(q))))) / DEG;

// Angle (deg) from point p to the shorter great-circle arc a-b.
function arcDistance(p, a, b) {
  const P = local(p), A = local(a), B = local(b);
  const n = cross(A, B), nl = Math.hypot(n.x, n.y, n.z);
  if (nl < 1e-9) return separation(p, a);
  const N = { x: n.x / nl, y: n.y / nl, z: n.z / nl };
  // Is p's foot on the circle between a and b? Then the distance is to the circle, else to the nearer end.
  if (dot(cross(A, P), N) >= 0 && dot(cross(P, B), N) >= 0) return Math.abs(Math.asin(Math.min(1, Math.abs(dot(P, N))))) / DEG;
  return Math.min(separation(p, a), separation(p, b));
}

const BRIGHT_STAR = 2.6;       // stars a town sky still shows
const BRIGHT_PLANET = 2.0;

/**
 * Something easy to find near a point in the sky, as words: "right by Vega",
 * "through the Big Dipper", "near Jupiter"; null if nothing helpful is near.
 * @param {object} sky  from nightSky
 */
export function landmarkNear(sky, point) {
  const things = [];
  for (const s of sky.stars) {
    const star = STARS[s.i];
    if (star.mag <= BRIGHT_STAR && star.name) things.push({ name: star.name.replace(/ \(.*\)$/, ''), az: s.az, el: s.el });
  }
  for (const p of sky.planets) if (p.el > 0 && p.magnitude <= BRIGHT_PLANET) things.push({ name: p.name, az: p.az, el: p.el });
  if (sky.moon.el > 0) things.push({ name: 'the Moon', az: sky.moon.az, el: sky.moon.el });

  let best = null;
  for (const t of things) {
    const d = separation(point, t);
    if (!best || d < best.d) best = { name: t.name, d };
  }
  if (best && best.d <= 4) return `right by ${best.name}`;
  let figure = null;
  for (const l of sky.lines) {
    const d = arcDistance(point, l.a, l.b);
    if (d <= 3 && (!figure || d < figure.d)) figure = { con: l.con, d };
  }
  if (figure) return `through ${figureName(figure.con)}`;
  if (best && best.d <= 12) return `near ${best.name}`;
  return null;
}
