// conjunction.js - two objects passing close: exactly when, how close, how fast.
//
// FINDING THE MOMENT: near the closest approach both objects move in almost
// straight lines (in a few seconds they turn through a fraction of a degree
// of their orbits). For straight-line motion, with r the vector from A to B
// and v their relative velocity, the distance is smallest when r is at right
// angles to v, which happens after
//     dt = -(r . v) / (v . v)
// So: scan for the rough minimum, then jump by dt, propagate again, and
// repeat. Each jump is ~1000 times more exact than the last; three or four
// reach microseconds. (Timing matters: at 15 km/s, 1 ms is 15 m.)
//
// WHICH WAY IS "CLOSE": the miss is split into A's own directions:
//   radial      up/down (away from Earth's centre)
//   along track ahead/behind (the direction A is moving)
//   cross track sideways (out of A's orbit plane)
// Orbit data is least sure ALONG the track: a small error in the drag (and so
// the speed) piles up into km ahead or behind after a few days. That is why
// a predicted miss of 50 m is "somewhere within a few km" until fresh data
// is measured.

import { eciToGeodetic, sgp4 } from 'satellite.js';
import { gmst } from '../astro/sidereal.js';

const RAD = 180 / Math.PI;
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const len = (a) => Math.sqrt(dot(a, a));
const unit = (a) => { const l = len(a); return { x: a.x / l, y: a.y / l, z: a.z / l }; };

/**
 * Position and velocity (TEME, km and km/s) at a time in ms, which may have a
 * fraction: SGP4 is given minutes since the epoch directly, so the time is
 * not rounded to a whole millisecond as a Date would be.
 */
export function stateAtMs(satrec, ms) {
  const epochMs = (satrec.jdsatepoch - 2440587.5) * 86400000;
  const pv = sgp4(satrec, (ms - epochMs) / 60000);
  if (!pv || !pv.position || Number.isNaN(pv.position.x)) return null;
  return pv;
}

/** A's directions at its position: radial (up), along track, cross track. */
export function ricAxes(r, v) {
  const R = unit(r);
  const C = unit(cross(r, v));
  return { R, I: cross(C, R), C };
}

/**
 * The closest approach of two satellites near a given moment.
 * @param {object} satrecA  satellite.js records (Satellite.satrec)
 * @param {object} satrecB
 * @param {number} aroundMs  where to look (e.g. the SOCRATES TCA)
 * @param {number} spanS     how far either side to look
 * @returns {null | {time: Date, ms: number, rangeKm, speedKmS, crossingDeg, miss: {radial, along, cross},
 *   a: {r, v}, b: {r, v}, altKm, lat, lon}}
 */
export function closestApproach(satrecA, satrecB, aroundMs, spanS = 300) {
  const relative = (ms) => {
    const a = stateAtMs(satrecA, ms), b = stateAtMs(satrecB, ms);
    if (!a || !b) return null;
    return { a, b, r: sub(b.position, a.position), v: sub(b.velocity, a.velocity) };
  };
  // 1. Rough minimum, every second.
  let best = null, bestMs = aroundMs;
  for (let s = -spanS; s <= spanS; s += 1) {
    const rel = relative(aroundMs + s * 1000);
    if (rel && (!best || len(rel.r) < len(best.r))) { best = rel; bestMs = aroundMs + s * 1000; }
  }
  if (!best) return null;
  // 2. Straight-line jumps to the exact moment.
  let ms = bestMs, rel = best;
  for (let i = 0; i < 8; i++) {
    const vv = dot(rel.v, rel.v);
    if (vv < 1e-12) break;                                   // not moving apart at all
    const dt = Math.max(-2, Math.min(2, -dot(rel.r, rel.v) / vv));   // seconds; never leave the rough minimum's second
    ms += dt * 1000;
    rel = relative(ms);
    if (!rel) return null;
    if (Math.abs(dt) < 1e-6) break;
  }
  const { a, b, r, v } = rel;
  const axes = ricAxes(a.position, a.velocity);
  const date = new Date(ms);
  const ground = eciToGeodetic(a.position, gmst(date));
  return {
    time: date, ms,
    rangeKm: len(r),
    speedKmS: len(v),
    // The angle between the two directions of travel: 180° is head-on.
    crossingDeg: Math.acos(Math.max(-1, Math.min(1, dot(a.velocity, b.velocity) / (len(a.velocity) * len(b.velocity))))) * RAD,
    miss: { radial: dot(r, axes.R), along: dot(r, axes.I), cross: dot(r, axes.C) },
    a: { r: a.position, v: a.velocity },
    b: { r: b.position, v: b.velocity },
    altKm: ground.height,
    lat: ground.latitude * RAD,
    lon: ((ground.longitude * RAD + 540) % 360) - 180,
  };
}

/**
 * The view along the direction they pass each other (the "encounter plane"):
 * B's position relative to A, and the uncertainty of that, as a 2-D ellipse.
 * Axes: x = sideways, y = up (both at right angles to the relative velocity).
 * sigma: position uncertainty of EACH object, km, in its own directions;
 * the default is the one SOCRATES assumes (100 m up/down and sideways,
 * 300 m along track). The two uncertainties add, as independent errors do.
 * @returns {{miss: [number, number], cov: [[number, number], [number, number]]}}  km, km²
 */
export function encounterPlane(ca, sigma = { radial: 0.1, along: 0.3, cross: 0.1 }) {
  const z = unit(sub(ca.b.v, ca.a.v));
  const upA = unit(ca.a.r);
  const ey = unit(sub(upA, { x: z.x * dot(upA, z), y: z.y * dot(upA, z), z: z.z * dot(upA, z) }));
  const ex = cross(ey, z);
  const m = sub(ca.b.r, ca.a.r);
  const cov = [[0, 0], [0, 0]];
  for (const o of [ca.a, ca.b]) {
    const { R, I, C } = ricAxes(o.r, o.v);
    for (const [u, s] of [[R, sigma.radial], [I, sigma.along], [C, sigma.cross]]) {
      const p = [dot(u, ex), dot(u, ey)];
      for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) cov[j][k] += s * s * p[j] * p[k];
    }
  }
  return { miss: [dot(m, ex), dot(m, ey)], cov };
}

/** The ellipse of a 2x2 covariance: half-axes (1 sigma) and the angle of the long one. */
export function ellipseOf([[a, b], [, c]]) {
  const mean = (a + c) / 2, diff = Math.sqrt(((a - c) / 2) ** 2 + b * b);
  return { major: Math.sqrt(mean + diff), minor: Math.sqrt(Math.max(0, mean - diff)), angle: 0.5 * Math.atan2(2 * b, a - c) };
}

/**
 * Energy of a collision, per kg of the lighter object: (1/2) v² of the
 * relative speed. At 10 km/s that is 50 MJ per kg, about 12 kg of TNT
 * (4.184 MJ per kg): a 1 cm aluminium ball (1.4 g) hits with 70 kJ, as much
 * as a one-tonne car at 40 km/h.
 */
export function impactEnergy(speedKmS) {
  const mjPerKg = 0.5 * (speedKmS * 1000) ** 2 / 1e6;
  return { mjPerKg, tntKgPerKg: mjPerKg / 4.184 };
}

/** "1 in 26", "1 in 150,000" (3 significant figures) */
export function fmtOdds(p) {
  if (!(p > 0)) return 'none';
  if (p >= 0.5) return p >= 1 ? 'certain, if the sizes are right' : `1 in ${(1 / p).toFixed(1)}`;
  const n = 1 / p;
  const digits = Math.max(0, Math.floor(Math.log10(n)) - 2);
  return `1 in ${(Math.round(n / 10 ** digits) * 10 ** digits).toLocaleString('en')}`;
}

/** "8 m", "180 m", "2.4 km" */
export function fmtDistance(km) {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km < 10 ? km.toFixed(1) : Math.round(km).toLocaleString('en')} km`;
}
