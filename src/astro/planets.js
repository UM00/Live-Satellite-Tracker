// planets.js - the five planets you can see without a telescope.
//
// Each planet follows a Kepler ellipse around the Sun, described by six
// "orbital elements" that drift slowly. These are JPL's fitted values
// (E. M. Standish, "Keplerian Elements for Approximate Positions of the Major
// Planets", table 1, valid 1800-2050): value at 2000 + rate per century.
// Good to an arcminute or so for the inner planets, a few for Saturn: far
// below what a sky chart can show.
//
// The steps, the same as in the Solar System Simulator but for one moment:
//   1. elements at this date  2. solve Kepler's equation for where it is on
//   the ellipse  3. turn the ellipse into place in space  4. subtract
//   Earth's position: the planet as seen from Earth.

import { daysSinceJ2000 } from './sidereal.js';
import { applyMatrix, precessionMatrix } from './precession.js';

const DEG = Math.PI / 180;
const OBLIQUITY_J2000 = 23.43928 * DEG;
const LIGHT_DAYS_PER_AU = 0.0057755;   // light takes 8.3 min to cross 1 AU

//            a (AU)                 e                      I (deg)                   L (deg)                     long. perihelion (deg)     node (deg)
const ELEMENTS = {
  Mercury: [[0.38709927, 0.00000037], [0.20563593, 0.00001906], [7.00497902, -0.00594749], [252.25032350, 149472.67411175], [77.45779628, 0.16047689], [48.33076593, -0.12534081]],
  Venus: [[0.72333566, 0.00000390], [0.00677672, -0.00004107], [3.39467605, -0.00078890], [181.97909950, 58517.81538729], [131.60246718, 0.00268329], [76.67984255, -0.27769418]],
  Earth: [[1.00000261, 0.00000562], [0.01671123, -0.00004392], [-0.00001531, -0.01294668], [100.46457166, 35999.37244981], [102.93768193, 0.32327364], [0.0, 0.0]],
  Mars: [[1.52371034, 0.00001847], [0.09339410, 0.00007882], [1.84969142, -0.00813131], [-4.55343205, 19140.30268499], [-23.94362959, 0.44441088], [49.55953891, -0.29257343]],
  Jupiter: [[5.20288700, -0.00011607], [0.04838624, -0.00013253], [1.30439695, -0.00183714], [34.39644051, 3034.74612775], [14.72847983, 0.21252668], [100.47390909, 0.20469106]],
  Saturn: [[9.53667594, -0.00125060], [0.05386179, -0.00050991], [2.48599187, 0.00193609], [49.95424423, 1222.49362201], [92.59887831, -0.41897216], [113.66242448, -0.28867794]],
};

// Brightness at 1 AU from both Sun and Earth, fully lit (H), plus how it dims as
// we see less of the lit side (phase angle a, degrees). Explanatory Supplement (1992).
// Saturn's rings add up to ~1 mag when wide open; they're nearly edge-on in 2025-26.
const MAGNITUDE = {
  Mercury: (a) => -0.42 + 0.0380 * a - 0.000273 * a * a + 0.000002 * a ** 3,
  Venus: (a) => -4.40 + 0.0009 * a + 0.000239 * a * a - 0.00000065 * a ** 3,
  Mars: (a) => -1.52 + 0.016 * a,
  Jupiter: (a) => -9.40 + 0.005 * a,
  Saturn: () => -8.88,
};

export const PLANETS = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'];

/** Heliocentric position (AU, ecliptic and equinox of J2000) `days` after J2000. */
function heliocentric(name, days) {
  const T = days / 36525;
  const [a, e, I, L, peri, node] = ELEMENTS[name].map(([v, rate]) => v + rate * T);
  const w = (peri - node) * DEG, W = node * DEG, i = I * DEG;
  let M = ((L - peri) % 360 + 540) % 360 - 180;       // mean anomaly, -180..180
  M *= DEG;
  // Kepler's equation M = E - e sin E, by Newton's method.
  let E = M + e * Math.sin(M);
  for (let k = 0; k < 8; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const xp = a * (Math.cos(E) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(E);   // in the orbit's plane
  const cw = Math.cos(w), sw = Math.sin(w), cW = Math.cos(W), sW = Math.sin(W), ci = Math.cos(i), si = Math.sin(i);
  return {
    x: (cw * cW - sw * sW * ci) * xp + (-sw * cW - cw * sW * ci) * yp,
    y: (cw * sW + sw * cW * ci) * xp + (-sw * sW + cw * cW * ci) * yp,
    z: sw * si * xp + cw * si * yp,
  };
}

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const len = (v) => Math.hypot(v.x, v.y, v.z);

/**
 * Every naked-eye planet as seen from Earth's centre at `date`.
 * @returns {{name, dir:{x,y,z}, distanceAu, magnitude, phaseAngle}[]}
 *          dir: unit vector, equatorial frame of date (like sunDirection)
 */
export function planetPositions(date) {
  const days = daysSinceJ2000(date);
  const earth = heliocentric('Earth', days);
  const P = precessionMatrix(date);
  return PLANETS.map((name) => {
    // We see the planet where it WAS when the light left it: Jupiter by ~40 minutes.
    let planet = heliocentric(name, days);
    const lightDays = len(sub(planet, earth)) * LIGHT_DAYS_PER_AU;
    planet = heliocentric(name, days - lightDays);
    const geo = sub(planet, earth);
    const distanceAu = len(geo), r = len(planet);
    // Phase angle: Sun-planet-Earth.
    const cosPhase = (planet.x * geo.x + planet.y * geo.y + planet.z * geo.z) / (r * distanceAu);
    const phaseAngle = Math.acos(Math.min(1, Math.max(-1, cosPhase))) / DEG;
    // Ecliptic -> equatorial (J2000), then precess to today's equator.
    const c = Math.cos(OBLIQUITY_J2000), s = Math.sin(OBLIQUITY_J2000);
    const eq = { x: geo.x / distanceAu, y: (c * geo.y - s * geo.z) / distanceAu, z: (s * geo.y + c * geo.z) / distanceAu };
    return {
      name, dir: applyMatrix(P, eq), distanceAu, phaseAngle,
      magnitude: MAGNITUDE[name](phaseAngle) + 5 * Math.log10(r * distanceAu),
    };
  });
}
