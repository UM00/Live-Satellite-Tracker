// stars.js - a backdrop of faint stars.
//
// Decoration only: random directions, not a real star catalogue. (A real one
// could come later; the scene is already in the right frame for it, since ECI
// axes are fixed against the stars.)

import * as THREE from 'three';

export function starfield(count = 4000, radius = 900) {
  const positions = new Float32Array(count * 3);
  const colours = new Float32Array(count * 3);
  // A fixed pseudo-random sequence, so the sky looks the same on every visit.
  let seed = 12345;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < count; i++) {
    // Uniform over the sphere: z uniform in [-1, 1], angle uniform around.
    const z = 2 * rand() - 1, a = 2 * Math.PI * rand(), r = Math.sqrt(1 - z * z);
    positions.set([radius * r * Math.cos(a), radius * z, radius * r * Math.sin(a)], i * 3);
    const b = 0.35 + 0.65 * rand() ** 3;            // mostly faint, a few bright
    colours.set([b, b, b * (0.9 + 0.2 * rand())], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({
    size: 1.6, sizeAttenuation: false, vertexColors: true, depthWrite: false,
  }));
}
