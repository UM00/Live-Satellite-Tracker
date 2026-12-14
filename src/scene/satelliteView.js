// satelliteView.js - draws one satellite: a glowing dot, its name, and its orbit.
//
// Everything is placed in the scene's INERTIAL frame (frames.js), straight
// from SGP4's TEME output. That's why the orbit is drawn as a ring that stays
// still while Earth turns underneath it. (Strictly, the ring slowly swings
// around: Earth's equatorial bulge turns the ISS's orbital plane about
// 5 degrees a day. Redrawing it every simulated half-minute keeps up.)
//
// Sizes are NOT to scale: the real ISS is 109 m across, a millionth of a
// pixel at this zoom. The dot keeps a fixed size on screen instead.

import * as THREE from 'three';
import { toSceneXYZ } from '../astro/frames.js';

const ORBIT_POINTS = 256;
const ORBIT_REDRAW_MS = 30 * 1000;    // simulated time between orbit redraws

export class SatelliteView {
  /**
   * @param {THREE.Scene} scene
   * @param {import('../orbit/satellite.js').Satellite} sat
   * @param {HTMLElement} labelLayer  the <div> that holds the names
   * @param {{color?: number, label?: string}} options
   */
  constructor(scene, sat, labelLayer, { color = 0xffd166, label = sat.name, showOrbit = true } = {}) {
    this.sat = sat;
    this.position = new THREE.Vector3();
    this.visible = false;
    this.showOrbit = showOrbit;

    this.marker = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color, transparent: true, depthWrite: false, sizeAttenuation: false,
    }));
    this.marker.scale.setScalar(0.035);     // a fraction of the screen's height
    this.marker.renderOrder = 2;
    scene.add(this.marker);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ORBIT_POINTS * 3), 3));
    this.orbit = new THREE.LineLoop(geometry, new THREE.LineBasicMaterial({
      color, transparent: true, opacity: 0.45, depthWrite: false,
    }));
    scene.add(this.orbit);
    this.orbitDrawnAt = null;

    this.label = document.createElement('div');
    this.label.className = 'sat-label';
    this.label.textContent = label;
    this.label.style.color = `#${color.toString(16).padStart(6, '0')}`;
    labelLayer.appendChild(this.label);
  }

  /** Move to where the satellite is at `date`. Returns false if SGP4 has no position. */
  update(date) {
    const pv = this.sat.stateAt(date);
    this.visible = !!pv;
    this.marker.visible = this.visible;
    this.orbit.visible = this.visible && this.showOrbit;
    if (!pv) return false;
    this.position.fromArray(toSceneXYZ(pv.position));
    this.marker.position.copy(this.position);
    if (this.orbit.visible && (this.orbitDrawnAt === null || Math.abs(date - this.orbitDrawnAt) > ORBIT_REDRAW_MS)) {
      this.drawOrbit(date);
    }
    return true;
  }

  /** Draw the orbit ring or not (it is only recomputed while shown). */
  setOrbitVisible(on) {
    this.showOrbit = on;
    if (on) this.orbitDrawnAt = null;      // redraw for the current moment
  }

  /** Make the dot bigger when this satellite is the one in focus. */
  setHighlighted(on) {
    this.marker.scale.setScalar(on ? 0.045 : 0.03);
    this.label.classList.toggle('focus', on);
  }

  // One full orbit from now, as a closed loop.
  drawOrbit(date) {
    const attr = this.orbit.geometry.attributes.position;
    const stepMs = (this.sat.periodMinutes * 60000) / ORBIT_POINTS;
    for (let i = 0; i < ORBIT_POINTS; i++) {
      const pv = this.sat.stateAt(new Date(date.getTime() + i * stepMs));
      if (pv) attr.setXYZ(i, ...toSceneXYZ(pv.position));
    }
    attr.needsUpdate = true;
    this.orbit.geometry.computeBoundingSphere();
    this.orbitDrawnAt = date.getTime();
  }

  /** Take it out of the scene and free its graphics memory. */
  dispose() {
    this.marker.removeFromParent();
    this.marker.material.dispose();
    this.orbit.removeFromParent();
    this.orbit.geometry.dispose();
    this.orbit.material.dispose();
    this.label.remove();
  }

  /** Put the name next to the dot, or hide it when the dot is behind Earth or off screen. */
  placeLabel(camera, width, height) {
    let show = this.visible && !hiddenByEarth(camera.position, this.position);
    if (show) {
      tmp.copy(this.position).project(camera);
      show = tmp.z < 1 && Math.abs(tmp.x) < 1.05 && Math.abs(tmp.y) < 1.05;
      const x = ((tmp.x + 1) / 2) * width + 10, y = ((1 - tmp.y) / 2) * height - 9;
      this.label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
    this.label.style.display = show ? '' : 'none';
  }
}

const tmp = new THREE.Vector3();
const ray = new THREE.Vector3();

// Does the straight line from the eye to the point pass through Earth (radius 1)?
// Ray-sphere test: points on the line are eye + t * dir; it enters the sphere where
// |eye + t*dir| = 1, a quadratic in t. Hidden if that happens before reaching the point.
function hiddenByEarth(eye, point) {
  ray.subVectors(point, eye);
  const dist = ray.length();
  ray.divideScalar(dist);
  const b = eye.dot(ray);
  const c = eye.lengthSq() - 1;
  const disc = b * b - c;
  if (disc < 0) return false;             // the line misses Earth completely
  const tEnter = -b - Math.sqrt(disc);
  return tEnter > 0 && tEnter < dist;
}

// A soft round dot with a bright centre (drawn once, shared by every satellite).
let sharedGlow = null;
function glowTexture() {
  if (sharedGlow) return sharedGlow;
  const size = 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.18, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  sharedGlow = new THREE.CanvasTexture(c);
  sharedGlow.colorSpace = THREE.SRGBColorSpace;
  return sharedGlow;
}
