// stars.js - the real stars behind the globe.
//
// The scene is in the inertial frame (ECI): its axes are fixed against the
// stars, and only Earth turns. So the star background never has to move:
// each star sits at its catalogue direction for good, and the satellites
// cross in front of the right constellations. (5,080 stars to magnitude 6,
// from the Yale Bright Star Catalogue; see nightSky.js.)

import * as THREE from 'three';
import { STARS } from '../astro/nightSky.js';
import { applyMatrix, precessionMatrix } from '../astro/precession.js';
import { starColor } from '../ui/skyChart.js';
import { dotTexture } from './swarmView.js';

/**
 * Two point clouds, because a Three.js point cloud has one size for all its
 * points: the bright stars (to magnitude 2.5) bigger, the rest small.
 * Brightness within each is carried by the colour.
 */
export function starfield(date, radius = 900) {
  const P = precessionMatrix(date);           // year-2000 positions -> today's equator, like the satellites
  const group = new THREE.Group();
  for (const [lo, hi, size] of [[-2, 2.5, 3.2], [2.5, 7, 1.7]]) {
    const stars = STARS.filter((s) => s.mag > lo && s.mag <= hi);
    const positions = new Float32Array(stars.length * 3);
    const colours = new Float32Array(stars.length * 3);
    stars.forEach((s, i) => {
      const d = applyMatrix(P, s.j2000);
      positions.set([d.x * radius, d.z * radius, -d.y * radius], i * 3);     // ECI -> scene axes (frames.js)
      // Each magnitude is 2.5x dimmer; squeeze that into what a screen pixel can show.
      const level = Math.min(1, Math.max(0.12, 1 - (s.mag - lo) * 0.16));
      const [r, g, b] = starColor(s.bv);
      colours.set([(r / 255) * level, (g / 255) * level, (b / 255) * level], i * 3);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    // The bright ones are big enough to look square: give them a round, soft dot.
    const round = size > 2 ? { map: dotTexture(), transparent: true, alphaTest: 0.05 } : {};
    group.add(new THREE.Points(geometry, new THREE.PointsMaterial({
      size, sizeAttenuation: false, vertexColors: true, depthWrite: false, ...round,
    })));
  }
  return group;
}
