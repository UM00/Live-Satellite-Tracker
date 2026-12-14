// passes.js - when a satellite crosses YOUR sky, and when you can actually see it.
//
// THE SKY FROM WHERE YOU STAND. Two numbers say where to look:
//   azimuth   the compass direction: 0 = north, 90 = east, 180 = south, 270 = west
//   elevation the height above the horizon: 0 = on the horizon, 90 = straight up
// To get them: put you and the satellite in the same Earth-fixed frame (ECEF),
// take the arrow from you to it, and measure that arrow along three local
// directions at your spot: east, north and up. "Up" is perpendicular to the
// WGS84 ellipsoid (frames.js), which is what a plumb line and the horizon follow.
//
// FINDING PASSES. Step through time (every 20 s; even a low ISS pass lasts
// minutes) and watch the elevation. When it changes sign, the satellite rose or
// set; halving the gap (bisection) pins the moment to under a second. The top of
// the pass is the highest point between rise and set.
//
// SEEING IT. A satellite gives no light of its own: you see sunlight reflected
// off it. So at each moment of a pass, it is visible only when ALL of these hold:
//   1. it is at least 10 deg up (lower, it's lost in haze, trees and buildings);
//   2. your sky is dark: the Sun at least 6 deg below your horizon ("civil twilight");
//   3. the satellite itself is in sunlight, not in Earth's shadow.
// That is why ISS sightings come in the hour or two after sunset and before
// sunrise: in the middle of the night, at 420 km up, the ISS is in Earth's shadow too.

import { latLonToEcef, EARTH_RADIUS_KM } from '../astro/frames.js';
import { gmst } from '../astro/sidereal.js';
import { sunDirection } from '../astro/sun.js';
import { magnitude, phaseAngle } from './brightness.js';

const DEG = Math.PI / 180;
export const MIN_VISIBLE_ELEVATION = 10;   // deg
export const DARK_SKY_SUN_ELEVATION = -6;  // deg: civil twilight ends

const SEARCH_STEP_MS = 20 * 1000;
const VISIBILITY_STEP_MS = 2 * 1000;

// ---------------------------------------------------------------- you, the observer

/**
 * Everything about a place on the ground that the sky calculations need.
 * @param {number} latDeg  + north   @param {number} lonDeg  + east   @param {number} heightKm
 */
export function makeObserver(latDeg, lonDeg, heightKm = 0) {
  const lat = latDeg * DEG, lon = lonDeg * DEG;
  const sinLat = Math.sin(lat), cosLat = Math.cos(lat), sinLon = Math.sin(lon), cosLon = Math.cos(lon);
  return {
    latDeg, lonDeg, heightKm,
    ecef: latLonToEcef(latDeg, lonDeg, heightKm),
    // The three local directions at your spot, as ECEF unit vectors.
    east: { x: -sinLon, y: cosLon, z: 0 },
    north: { x: -sinLat * cosLon, y: -sinLat * sinLon, z: cosLat },
    up: { x: cosLat * cosLon, y: cosLat * sinLon, z: sinLat },
  };
}

const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

/** Inertial (ECI/TEME) -> Earth-fixed (ECEF): undo Earth's turn by GMST about the pole. */
export function eciToEcef(v, gmstRad) {
  const c = Math.cos(gmstRad), s = Math.sin(gmstRad);
  return { x: c * v.x + s * v.y, y: -s * v.x + c * v.y, z: v.z };
}

/**
 * Where something is in your sky.
 * @param {object} observer   from makeObserver
 * @param {{x,y,z}} targetEcef  km, Earth-fixed
 * @returns {{az:number, el:number, rangeKm:number}}  degrees; az from north, clockwise
 */
export function lookAngles(observer, targetEcef) {
  const o = observer.ecef;
  const r = { x: targetEcef.x - o.x, y: targetEcef.y - o.y, z: targetEcef.z - o.z };
  const rangeKm = Math.hypot(r.x, r.y, r.z);
  const e = dot(r, observer.east), n = dot(r, observer.north), u = dot(r, observer.up);
  let az = Math.atan2(e, n) / DEG;
  if (az < 0) az += 360;
  // Clamp: straight overhead, rounding can make u / range a hair over 1, and asin(1.0000000001) is NaN.
  return { az, el: Math.asin(Math.min(1, Math.max(-1, u / rangeKm))) / DEG, rangeKm };
}

/** How high the Sun is in your sky (deg). The Sun is so far away that "from you" = "from Earth's centre". */
export function sunElevation(observer, date) {
  const s = eciToEcef(sunDirection(date), gmst(date));
  return Math.asin(Math.min(1, Math.max(-1, dot(s, observer.up)))) / DEG;
}

/** Where the Sun is in your sky: { az, el } in degrees. */
export function sunLook(observer, date) {
  const s = eciToEcef(sunDirection(date), gmst(date));
  let az = Math.atan2(dot(s, observer.east), dot(s, observer.north)) / DEG;
  if (az < 0) az += 360;
  return { az, el: Math.asin(Math.min(1, Math.max(-1, dot(s, observer.up)))) / DEG };
}

/**
 * Many satellites at once, from SCENE positions (Earth radii, the scene's
 * x, z, -y axes: frames.js) to your sky. Returns only those above the horizon,
 * packed as [az, el, az, el, ...] with a matching list of their indices.
 * Used for the Starlinks in the sky chart: ~11,000 a few times a second.
 */
export function swarmInSky(scenePositions, observer, gmstRad, minEl = 0) {
  const c = Math.cos(gmstRad), s = Math.sin(gmstRad), R = EARTH_RADIUS_KM;
  const { ecef: o, east: E, north: N, up: U } = observer;
  const out = [], index = [];
  for (let i = 0; i < scenePositions.length / 3; i++) {
    const X = scenePositions[i * 3], Y = scenePositions[i * 3 + 1], Z = scenePositions[i * 3 + 2];
    if (X === 0 && Y === 0 && Z === 0) continue;               // no position (decayed)
    // scene -> ECI km (undo frames.toSceneXYZ), then ECI -> ECEF (undo Earth's turn), then minus you
    const ex = X * R, ey = -Z * R, ez = Y * R;
    const rx = c * ex + s * ey - o.x, ry = -s * ex + c * ey - o.y, rz = ez - o.z;
    const range = Math.hypot(rx, ry, rz);
    const el = Math.asin((rx * U.x + ry * U.y + rz * U.z) / range) / DEG;
    if (el < minEl) continue;
    let az = Math.atan2(rx * E.x + ry * E.y, rx * N.x + ry * N.y + rz * N.z) / DEG;   // E.z = 0
    if (az < 0) az += 360;
    out.push(az, el);
    index.push(i);
  }
  return { azEl: out, index };
}

/**
 * Is a point in Earth's shadow? Earth's shadow is treated as a cylinder of
 * Earth's radius pointing away from the Sun (the Sun is so far away that the
 * real cone narrows only ~0.5 deg; the fuzzy edge, the penumbra, lasts a few seconds).
 * @param {{x,y,z}} posEci km   @param {{x,y,z}} sunDir unit vector, same frame
 */
export function inEarthShadow(posEci, sunDir) {
  const along = dot(posEci, sunDir);               // how far toward the Sun
  if (along > 0) return false;                     // on the day side of Earth's centre
  const sideways = Math.hypot(posEci.x - along * sunDir.x, posEci.y - along * sunDir.y, posEci.z - along * sunDir.z);
  return sideways < EARTH_RADIUS_KM;
}

// ---------------------------------------------------------------- one moment of a pass

/** The satellite in your sky at `date`, plus whether you could see it then. Null if SGP4 fails. */
export function skyAt(sat, observer, date) {
  const pv = sat.stateAt(date);
  if (!pv) return null;
  const g = gmst(date);
  const satEcef = eciToEcef(pv.position, g);
  const look = lookAngles(observer, satEcef);
  const sunEci = sunDirection(date);
  const sunEcef = eciToEcef(sunEci, g);
  const sunEl = Math.asin(Math.min(1, Math.max(-1, dot(sunEcef, observer.up)))) / DEG;
  const sunlit = !inEarthShadow(pv.position, sunEci);
  const visible = look.el >= MIN_VISIBLE_ELEVATION && sunEl <= DARK_SKY_SUN_ELEVATION && sunlit;
  // Brightness (brightness.js), when the satellite has a standard magnitude and is lit.
  const mag = sunlit && sat.stdMag != null
    ? magnitude(sat.stdMag, look.rangeKm, phaseAngle(satEcef, observer.ecef, sunEcef))
    : null;
  return { time: date, ...look, sunEl, sunlit, visible, mag };
}

function elevationAt(sat, observer, ms) {
  const pv = sat.stateAt(new Date(ms));
  return pv ? lookAngles(observer, eciToEcef(pv.position, gmst(new Date(ms)))).el : -90;
}

// The moment between a and b where the elevation crosses 0 (f(a) and f(b) have opposite signs).
function bisectHorizon(sat, observer, a, b) {
  let elA = elevationAt(sat, observer, a);
  while (b - a > 500) {
    const m = (a + b) / 2, elM = elevationAt(sat, observer, m);
    if ((elM >= 0) === (elA >= 0)) { a = m; elA = elM; } else b = m;
  }
  return (a + b) / 2;
}

// The highest point between rise and set. A pass rises to one top and falls again,
// so a "ternary search" works: compare two inner points, throw away the lower third.
function findPeak(sat, observer, a, b) {
  while (b - a > 500) {
    const m1 = a + (b - a) / 3, m2 = b - (b - a) / 3;
    if (elevationAt(sat, observer, m1) < elevationAt(sat, observer, m2)) a = m1; else b = m2;
  }
  return (a + b) / 2;
}

// ---------------------------------------------------------------- all passes in a window

/**
 * Every pass of `sat` over `observer` that starts within [start, start + hours].
 *
 * @returns {Array<{
 *   rise: object, peak: object, set: object,       // skyAt() moments at 0 deg, the top, 0 deg
 *   visible: null | {start: object, top: object, end: object, endReason: 'shadow'|'horizon'|'twilight',
 *                     dawn: boolean, brightest: object|null}   (brightest: the visible moment with the lowest magnitude)
 * }>}  visible: the part you can see (null if none): when it appears, its highest
 *      visible point, when it vanishes, and why it vanishes.
 */
export function findPasses(sat, observer, start, hours = 120) {
  const passes = [];
  const t0 = start.getTime(), tEnd = t0 + hours * 3600 * 1000;
  let prevT = t0, prevUp = elevationAt(sat, observer, t0) >= 0;
  let riseMs = prevUp ? t0 : undefined;        // already up at the start: a pass in progress, from now

  for (let t = t0 + SEARCH_STEP_MS; t <= tEnd + 30 * 60 * 1000; t += SEARCH_STEP_MS) {
    const up = elevationAt(sat, observer, t) >= 0;
    if (up && !prevUp) {
      riseMs = bisectHorizon(sat, observer, prevT, t);
      if (riseMs > tEnd) break;                // finish a pass in progress, start no new ones
    } else if (!up && prevUp) {
      const setMs = bisectHorizon(sat, observer, prevT, t);
      if (riseMs !== undefined) {
        const pass = describePass(sat, observer, riseMs, setMs);
        pass.inProgress = riseMs === t0;
        passes.push(pass);
      }
      riseMs = undefined;
    }
    prevT = t; prevUp = up;
  }
  return passes;
}

function describePass(sat, observer, riseMs, setMs) {
  const peakMs = findPeak(sat, observer, riseMs, setMs);
  const pass = {
    rise: skyAt(sat, observer, new Date(riseMs)),
    peak: skyAt(sat, observer, new Date(peakMs)),
    set: skyAt(sat, observer, new Date(setMs)),
    visible: null,
  };
  // Walk through the pass and keep the first stretch you could see.
  let first = null, last = null, top = null, after = null, brightest = null;
  for (let t = riseMs; t <= setMs; t += VISIBILITY_STEP_MS) {
    const s = skyAt(sat, observer, new Date(t));
    if (!s) continue;
    if (s.visible) {
      if (!first) first = s;
      last = s;
      if (!top || s.el > top.el) top = s;
      if (s.mag != null && (!brightest || s.mag < brightest.mag)) brightest = s;
    } else if (first) { after = s; break; }
  }
  if (first) {
    // Why it vanished: into Earth's shadow (it fades out in mid-sky, quite a sight),
    // below 10 deg toward the horizon, or the sky getting too bright (dawn).
    const endReason = !after ? 'horizon' : !after.sunlit ? 'shadow'
      : after.el < MIN_VISIBLE_ELEVATION ? 'horizon' : 'twilight';
    // Dawn or dusk, from the Sun itself: rising at your place = a morning pass.
    // (Works for any place typed in, whatever time zone the browser is in.)
    const dawn = sunElevation(observer, new Date(first.time.getTime() + 15 * 60 * 1000)) > first.sunEl;
    // brightest: the moment it looks brightest (usually near the top, but the
    // phase matters too: with the Sun behind you it's brighter, like a full moon).
    pass.visible = { start: first, top, end: last, endReason, dawn, brightest };
  }
  return pass;
}

// ---------------------------------------------------------------- words for directions

const COMPASS = [
  ['N', 'north'], ['NE', 'north-east'], ['E', 'east'], ['SE', 'south-east'],
  ['S', 'south'], ['SW', 'south-west'], ['W', 'west'], ['NW', 'north-west'],
];

/** Azimuth (deg) -> { short: 'NW', long: 'north-west' } (the nearest of 8 directions). */
export function compass(azDeg) {
  const [short, long] = COMPASS[Math.round((((azDeg % 360) + 360) % 360) / 45) % 8];
  return { short, long };
}
