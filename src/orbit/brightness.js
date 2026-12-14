// brightness.js - how bright a satellite looks from where you stand.
//
// MAGNITUDES run backwards and in steps: LOWER is BRIGHTER, and each whole
// step is 2.5x in brightness (5 steps = exactly 100x). For a sense of scale:
//   Venus -4, Jupiter -2, Sirius (brightest star) -1.5, Vega 0, Polaris +2,
//   faintest stars you can see from a city about +3, from a dark field +6.
//
// THE ESTIMATE. Each satellite has a "standard magnitude" m0: how bright it
// looks from 1000 km away when half of its sunlit side faces you. From there:
//   distance: brightness falls with distance squared:   + 5 log10(d / 1000 km)
//   phase:    how much of its lit side faces you, from the "phase angle"
//             (the angle Sun - satellite - you). 0 deg: the Sun is behind you
//             and you see it fully lit, like a full moon; 180 deg: you see
//             only its dark side. Lit fraction f = (1 + cos(phase)) / 2:
//                                                       - 2.5 log10(f / 0.5)
// At 1000 km and half lit (phase 90 deg) both corrections are 0: m = m0.
//
// Real satellites are not smooth balls: solar panels catch the Sun and flash,
// and they turn. So treat the result as good to about +-1 magnitude.

/**
 * @param {number} stdMag   the satellite's standard magnitude (famous.js)
 * @param {number} rangeKm  distance from you
 * @param {number} phaseRad phase angle (Sun - satellite - you), radians
 * @returns {number} estimated magnitude (lower = brighter)
 */
export function magnitude(stdMag, rangeKm, phaseRad) {
  const lit = Math.max((1 + Math.cos(phaseRad)) / 2, 1e-4);   // never log(0): a sliver still reflects a little
  return stdMag + 5 * Math.log10(rangeKm / 1000) - 2.5 * Math.log10(lit / 0.5);
}

/**
 * The phase angle from three positions in the same Earth-fixed frame (km):
 * the angle at the satellite between the direction to the Sun and the
 * direction to you. sunDir is a unit vector (the Sun is so far away that its
 * direction is the same from the satellite as from Earth).
 */
export function phaseAngle(satPos, observerPos, sunDir) {
  const tx = observerPos.x - satPos.x, ty = observerPos.y - satPos.y, tz = observerPos.z - satPos.z;
  const c = (tx * sunDir.x + ty * sunDir.y + tz * sunDir.z) / Math.hypot(tx, ty, tz);
  return Math.acos(Math.min(1, Math.max(-1, c)));
}

/** Words for a magnitude, compared with things people know. */
export function describeMagnitude(m) {
  if (m <= -3.5) return 'as bright as Venus';
  if (m <= -1.8) return 'brighter than any star';
  if (m <= -0.5) return 'like the brightest stars';
  if (m <= 1) return 'like a bright star';
  if (m <= 2.5) return 'like Polaris: easy away from streetlights';
  if (m <= 4) return 'faint: needs a dark sky';
  return 'too faint for the naked eye';
}

/** Below this (brighter), a pass is worth going out for, even from a town. */
export const NOTICEABLE_MAGNITUDE = 3.5;

/** A magnitude for display: "−3.4" with a real minus sign. */
export function fmtMag(m) {
  return `${m < 0 ? '−' : '+'}${Math.abs(m).toFixed(1)}`;
}
