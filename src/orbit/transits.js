// transits.js - when the ISS crosses the face of the Sun or the Moon, and where to stand.
//
// THE IDEA: the CENTRE LINE. At any moment, draw a straight line from the
// Sun (or Moon) through the ISS and on to the ground. Someone standing where
// it lands sees the ISS exactly in front of the disc's centre. As the ISS
// moves at 7.7 km/s, that landing spot races across the ground (10-30 km/s),
// tracing a line. Stand on it and the ISS crosses the middle of the disc; stand
// a little to one side and it clips the edge; a little further and it misses.
//
// HOW WIDE IS THE STRIP? The disc is 0.5 deg across. From 800 km away, half
// a degree spans 800 x tan(0.5 deg) = 7 km, so the strip is a few km wide,
// wider when the ISS is far away or the Sun is low (the strip is then
// stretched across the ground, like a low sun stretching shadows).
//
// HOW LONG? The ISS crosses its own width of sky in no time: about 1 deg/s
// when high, so a 0.5 deg disc takes half a second to a second or two.
//
// WHY IT'S SO TOUCHY: this is PARALLAX at its most extreme. The ISS is 400 km
// up and the Sun is 150 million km away, so moving 1 km on the ground shifts
// the ISS against the Sun by 0.07 deg (from 800 km): a seventh of the disc.
//
// We search the times the ISS is above your horizon (findPasses), step through
// each second by second, and find when the centre line comes closest to you.

import { eciToGeodetic } from 'satellite.js';
import { gmst } from '../astro/sidereal.js';
import { sunDirection } from '../astro/sun.js';
import { moonPhase, moonPosition } from '../astro/moon.js';
import { EARTH_FLATTENING, EARTH_RADIUS_KM } from '../astro/frames.js';
import { eciToEcef, findPasses, makeObserver } from './passes.js';

const DEG = Math.PI / 180;
const AU_KM = 149597870.7;
const SUN_RADIUS_KM = 696000;
const POLAR_RADIUS_KM = EARTH_RADIUS_KM * (1 - EARTH_FLATTENING);
export const MIN_BODY_ELEVATION = 5;      // deg: lower than this, haze and buildings win

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (a, k) => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const len = (a) => Math.hypot(a.x, a.y, a.z);
const unit = (a) => scale(a, 1 / len(a));
const angle = (a, b) => Math.acos(Math.min(1, Math.max(-1, dot(a, b) / (len(a) * len(b))))) / DEG;

// ---------------------------------------------------------------- the two targets

/** Where the Sun or Moon is (km, Earth-fixed), and its true radius in km. */
function bodyEcef(kind, date, g) {
  if (kind === 'sun') {
    const s = sunDirection(date), d = s.distanceAu * AU_KM;
    return { pos: eciToEcef(scale(s, d), g), radiusKm: SUN_RADIUS_KM };
  }
  return { pos: eciToEcef(moonPosition(date), g), radiusKm: 1737.4 };
}

/** The angular radius of a body (deg) seen from `distanceKm` away. */
const angularRadius = (radiusKm, distanceKm) => Math.asin(radiusKm / distanceKm) / DEG;

// ---------------------------------------------------------------- the centre line

/**
 * Where the line from the body through the satellite meets the ground (Earth-fixed
 * km, on the WGS84 ellipsoid), or null if it misses Earth. Squash the ellipsoid into
 * a sphere (stretch z by a/b), and the meeting point is a quadratic equation.
 */
export function centreLinePoint(satEcef, body) {
  const u = unit(sub(satEcef, body));            // from the body, through the satellite, onward
  const k = EARTH_RADIUS_KM / POLAR_RADIUS_KM;
  const p = { x: satEcef.x, y: satEcef.y, z: satEcef.z * k }, v = { x: u.x, y: u.y, z: u.z * k };
  const A = dot(v, v), B = dot(p, v), C = dot(p, p) - EARTH_RADIUS_KM ** 2;
  const disc = B * B - A * C;
  if (B >= 0 || disc < 0) return null;           // heading away from Earth, or passing it by
  const s = (-B - Math.sqrt(disc)) / A;          // the first (near-side) meeting point
  return add(satEcef, scale(u, s));
}

/** Geodetic latitude/longitude (deg) of an Earth-fixed point. */
export function ecefToLatLon(p) {
  const g = eciToGeodetic(p, 0);                 // with GMST = 0, "ECI" is Earth-fixed
  return { lat: g.latitude / DEG, lon: g.longitude / DEG };
}

// The satellite and body at one moment, both Earth-fixed.
function scene(sat, kind, ms) {
  const date = new Date(ms), g = gmst(date);
  const pv = sat.stateAt(date);
  if (!pv) return null;
  return { date, sat: eciToEcef(pv.position, g), body: bodyEcef(kind, date, g) };
}

/** Angle (deg) between the satellite and the body's centre, seen from an Earth-fixed point. */
function separationFrom(point, s) {
  return angle(sub(s.sat, point), sub(s.body.pos, point));
}

// Golden-section search for the minimum of f on [a, b].
function minimise(f, a, b, tol) {
  const r = (Math.sqrt(5) - 1) / 2;
  let c = b - r * (b - a), d = a + r * (b - a), fc = f(c), fd = f(d);
  while (b - a > tol) {
    if (fc < fd) { b = d; d = c; fd = fc; c = b - r * (b - a); fc = f(c); }
    else { a = c; c = d; fc = fd; d = a + r * (b - a); fd = f(d); }
  }
  const x = (a + b) / 2;
  return { x, f: f(x) };
}

// Bisection: where f changes sign between a and b (f(a) and f(b) differ in sign).
function root(f, a, b, tol) {
  let fa = f(a);
  while (Math.abs(b - a) > tol) {
    const m = (a + b) / 2, fm = f(m);
    if ((fm < 0) === (fa < 0)) { a = m; fa = fm; } else b = m;
  }
  return (a + b) / 2;
}

// ---------------------------------------------------------------- the search

/**
 * Every time the satellite crosses the Sun or Moon as seen from somewhere within
 * `maxKm` of you, in [start, start + days].
 * @returns {object[]} see describeTransit
 */
export function findTransits(sat, observer, start, days = 10, { maxKm = 50 } = {}) {
  const found = [];
  const passes = findPasses(sat, observer, start, days * 24);
  for (const pass of passes) {
    // A minute of margin either side: someone 50 km away sees it a little earlier or later.
    const t0 = pass.rise.time.getTime() - 60000, t1 = pass.set.time.getTime() + 60000;
    for (const kind of ['sun', 'moon']) {
      // Skip quickly if the body is well below your horizon for the whole pass.
      const mid = scene(sat, kind, (t0 + t1) / 2);
      if (!mid || elevationFrom(observer, mid.body.pos) < MIN_BODY_ELEVATION - 3) continue;
      // How far the centre line's landing spot is from you, second by second.
      const distanceAt = (ms) => {
        const s = scene(sat, kind, ms);
        const p = s && centreLinePoint(s.sat, s.body.pos);
        return p ? len(sub(p, observer.ecef)) : Infinity;
      };
      let prev2 = Infinity, prev = distanceAt(t0);
      for (let ms = t0 + 1000; ms <= t1 + 1000; ms += 1000) {
        const cur = distanceAt(ms);
        // A local minimum at ms - 1000: refine to the millisecond.
        if (prev <= prev2 && prev <= cur && prev < maxKm * 2) {
          const best = minimise(distanceAt, ms - 2000, ms, 1);
          if (best.f <= maxKm * 1.02) {
            const t = describeTransit(sat, observer, kind, best.x);
            if (t && t.distanceKm <= maxKm && t.body.el >= MIN_BODY_ELEVATION) found.push(t);
          }
        }
        prev2 = prev; prev = cur;
      }
    }
  }
  return found.sort((a, b) => a.time - b.time);
}

function elevationFrom(observer, pointEcef) {
  return Math.asin(Math.min(1, dot(unit(sub(pointEcef, observer.ecef)), observer.up))) / DEG;
}

/**
 * Everything about one transit, centred on the moment `ms` when the centre line
 * passes closest to you.
 * @returns {{
 *   kind: 'sun'|'moon', time: Date,
 *   centre: {lat, lon},          the nearest point on the centre line
 *   distanceKm, bearing,         from you to that point (bearing: deg from north)
 *   halfWidthKm, edgesKm,        how far either side of the centre line you still see it touch the disc
 *                                (edgesKm: toward +sideEN and toward -sideEN; halfWidthKm: their average)
 *   path, sideEN,                the centre line as km east/north of you; the +side direction there
 *   lineBearing,                 the direction the strip runs (deg from north, 0-180)
 *   durationS,                   on the centre line, edge to edge
 *   body: {az, el, radiusDeg},   the Sun/Moon from the centre line
 *   satRangeKm,                  how far away the satellite is (sets how big it looks)
 *   satSizeArcsec,               the ISS's 109 m span at that range
 *   fromYou: {minSepDeg, time, inside}  how close it comes to the centre from where you are
 *   view: {...}                  tracks across the disc for drawing (transitView)
 * }}
 */
export function describeTransit(sat, observer, kind, ms) {
  const s = scene(sat, kind, ms);
  const C = s && centreLinePoint(s.sat, s.body.pos);
  if (!C) return null;
  const centre = ecefToLatLon(C);
  const there = makeObserver(centre.lat, centre.lon, 0);
  const local = (v) => ({ e: dot(v, there.east), n: dot(v, there.north), u: dot(v, there.up) });

  // The body seen from the centre line.
  const toBody = local(unit(sub(s.body.pos, C)));
  let bodyAz = Math.atan2(toBody.e, toBody.n) / DEG;
  if (bodyAz < 0) bodyAz += 360;
  const radiusDeg = angularRadius(s.body.radiusKm, len(sub(s.body.pos, C)));

  // You -> the centre line.
  const toC = sub(C, observer.ecef);
  const e = dot(toC, observer.east), n = dot(toC, observer.north);
  let bearing = Math.atan2(e, n) / DEG;
  if (bearing < 0) bearing += 360;

  // Which way the strip runs: where the landing spot is a moment before and after.
  const before = scene(sat, kind, ms - 250), after = scene(sat, kind, ms + 250);
  const pb = centreLinePoint(before.sat, before.body.pos), pa = centreLinePoint(after.sat, after.body.pos);
  const along = local(sub(pa, pb));
  const alongUnit = unit({ x: along.e, y: along.n, z: 0 });
  const lineBearing = ((Math.atan2(alongUnit.x, alongUnit.y) / DEG) + 360) % 180;
  const speedKmS = Math.hypot(along.e, along.n) / 0.5;
  // Sideways on the ground, as an Earth-fixed vector.
  const side = add(scale(there.east, alongUnit.y), scale(there.north, -alongUnit.x));

  // Seen from a point, the closest the satellite comes to the body's centre (deg) and when.
  const closest = (point, aroundMs, spanMs) => {
    const best = minimise((t) => separationFrom(point, scene(sat, kind, t)), aroundMs - spanMs, aroundMs + spanMs, 0.5);
    return { sep: best.f, ms: best.x };
  };

  // Duration on the centre line: from when it touches the edge to when it leaves.
  const sepC = (t) => separationFrom(C, scene(sat, kind, t)) - radiusDeg;
  const enter = root(sepC, ms - 10000, ms, 0.5), leave = root(sepC, ms, ms + 10000, 0.5);

  // Strip half-width: how far sideways until it only grazes the edge.
  const grazeGap = (km) => closest(add(C, scale(side, km)), ms, 6000).sep - radiusDeg;
  // The two sides differ a little (on one side you're farther from the ISS, so the disc covers more ground).
  const edgesKm = [root(grazeGap, 0, 60, 0.01), root((km) => grazeGap(-km), 0, 60, 0.01)];

  // The centre line across the ground, as km east and north of you, for a map.
  const path = [];
  const spanMs = (400 / Math.max(speedKmS, 1)) * 1000;          // ~400 km either way
  for (let t = ms - spanMs; t <= ms + spanMs; t += spanMs / 40) {
    const st = scene(sat, kind, t);
    const p = st && centreLinePoint(st.sat, st.body.pos);
    if (p) { const d = sub(p, observer.ecef); path.push({ e: dot(d, observer.east), n: dot(d, observer.north) }); }
  }
  // Which side of the line ("side" vector) you are on, so the map can put each edge right.
  const sideEN = { e: dot(side, observer.east), n: dot(side, observer.north) };

  // From where you are.
  const yours = closest(observer.ecef, ms, 20000);

  const satRangeKm = len(sub(s.sat, C));
  return {
    kind, time: new Date(ms), centre,
    distanceKm: Math.hypot(e, n), bearing, halfWidthKm: (edgesKm[0] + edgesKm[1]) / 2, edgesKm, sideEN, path,
    lineBearing, speedKmS,
    durationS: (leave - enter) / 1000,
    body: { az: bodyAz, el: Math.asin(Math.min(1, toBody.u)) / DEG, radiusDeg },
    satRangeKm,
    satSizeArcsec: (0.109 / satRangeKm) / DEG * 3600,
    fromYou: { minSepDeg: yours.sep, time: new Date(yours.ms), inside: yours.sep < radiusDeg },
    view: transitView(sat, kind, C, observer.ecef, ms, (leave - enter) / 2000, radiusDeg),
  };
}

// ---------------------------------------------------------------- the view through a telescope

/**
 * The satellite's track across the disc, in degrees from the disc's centre, as
 * seen from the centre line and from your spot. Image "up" is toward the
 * zenith, so it matches what you'd see with your eye or a camera on a tripod.
 */
// halfS: half the crossing's duration, in SECONDS.
function transitView(sat, kind, C, you, ms, halfS, radiusDeg) {
  const track = (point) => {
    const s0 = scene(sat, kind, ms);
    const w = unit(sub(s0.body.pos, point));                  // toward the body's centre
    const zenith = unit(point);                               // close enough to "up" for orientation
    const up = unit(sub(zenith, scale(w, dot(zenith, w))));
    const right = cross(w, up);
    const pts = [];
    const span = Math.max(halfS * 1.6, 1) * 1000;
    for (let t = ms - span; t <= ms + span; t += span / 40) {
      const s = scene(sat, kind, t);
      const v = unit(sub(s.sat, point));
      // The body drifts too (slowly): measure from where its centre is at this moment.
      const c = unit(sub(s.body.pos, point));
      pts.push({ x: (dot(v, right) - dot(c, right)) / DEG, y: (dot(v, up) - dot(c, up)) / DEG, t: new Date(t) });
    }
    // Which way the Sun is, in the image (for the Moon's lit side).
    const sunDir = unit(sub(scale(sunDirectionEcef(new Date(ms)), AU_KM), point));
    return { pts, sunAngle: Math.atan2(dot(sunDir, up), dot(sunDir, right)) };
  };
  const centreTrack = track(C);
  const yourTrack = track(you);
  let moon = null;
  if (kind === 'moon') {
    const date = new Date(ms), g = gmst(date);
    moon = moonPhase(eciToEcef(moonPosition(date), g), C, eciToEcef(sunDirection(date), g));
  }
  return { radiusDeg, centre: centreTrack.pts, yours: yourTrack.pts, sunAngle: centreTrack.sunAngle, moon };
}

function sunDirectionEcef(date) { return eciToEcef(sunDirection(date), gmst(date)); }

