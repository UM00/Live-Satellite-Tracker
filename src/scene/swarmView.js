// swarmView.js - thousands of satellites drawn as ONE object.
//
// 11,000 separate meshes would mean 11,000 draw calls a frame, far too many.
// Instead every satellite is one point of a single THREE.Points: one draw
// call, and the graphics card places all the dots at once. Each frame we only
// hand it a fresh array of positions (from the worker) and colours.
//
// Colour = the satellite's shell (starlink.js); brightness = whether it's in
// sunlight (bright) or in Earth's shadow (dim). Turn the time up and watch the
// dim band: that's the satellites passing through Earth's night-side shadow.

import * as THREE from 'three';

const SHADOW_DIM = 0.22;

export class SwarmView {
  /**
   * @param {THREE.Scene} scene
   * @param {object[]} records   CelesTrak records (celestrak.js)
   * @param {(record) => {color:number}} colorOf  e.g. starlink.shellOf
   * @param {{size?: number}} [options]  size: dot size in pixels
   */
  constructor(scene, records, colorOf, { size = 3 } = {}) {
    this.records = records;
    this.dim = 1;                 // 1, or less to fade the swarm behind another (setDim)
    this.count = records.length;
    this.litCount = 0;
    this.ready = false;           // true once the first positions have arrived
    this.busy = false;            // a step request is with the worker

    this.base = new Float32Array(this.count * 3);       // full-brightness colour per satellite
    const c = new THREE.Color();
    records.forEach((r, i) => c.setHex(colorOf(r).color, THREE.SRGBColorSpace).toArray(this.base, i * 3));

    const geometry = new THREE.BufferGeometry();
    this.positionAttr = new THREE.BufferAttribute(new Float32Array(this.count * 3), 3);
    this.colorAttr = new THREE.BufferAttribute(this.base.slice(), 3);
    this.positionAttr.setUsage(THREE.DynamicDrawUsage);
    this.colorAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', this.positionAttr);
    geometry.setAttribute('color', this.colorAttr);
    // The swarm fills the space around Earth; skip Three's per-frame "is it on screen" test.
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10);

    this.points = new THREE.Points(geometry, new THREE.PointsMaterial({
      size, sizeAttenuation: false, vertexColors: true, map: dotTexture(),
      transparent: true, alphaTest: 0.3, depthWrite: false,
    }));
    this.points.visible = false;
    scene.add(this.points);

    this.worker = new Worker(new URL('../orbit/swarm.worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }) => { if (data.type === 'positions') this.receive(data); };
    this.worker.onerror = (e) => console.error('Satellite worker failed:', e.message);
    this.worker.postMessage({ type: 'init', records });
  }

  /** Ask the worker for the positions at `date` (unless it's still busy with the last request). */
  update(date) {
    if (!this.worker || this.busy || !this.points.visible && this.ready) return;
    this.busy = true;
    this.worker.postMessage({ type: 'step', time: date.getTime() });
  }

  receive({ pos, lit, litCount }) {
    if (!this.worker) return;                             // disposed meanwhile
    this.busy = false;
    this.positionAttr.array.set(pos);
    this.positionAttr.needsUpdate = true;
    this.lit = lit;                                       // 1 = sunlit, per satellite (the sky chart uses it)
    this.recolor();
    this.litCount = litCount;
    if (!this.ready) { this.ready = true; this.points.visible = this.wanted ?? true; }
  }

  recolor() {
    if (!this.lit) return;
    const col = this.colorAttr.array, base = this.base, lit = this.lit;
    for (let i = 0; i < this.count; i++) {
      const k = (lit[i] ? 1 : SHADOW_DIM) * this.dim;
      col[i * 3] = base[i * 3] * k; col[i * 3 + 1] = base[i * 3 + 1] * k; col[i * 3 + 2] = base[i * 3 + 2] * k;
    }
    this.colorAttr.needsUpdate = true;
  }

  /** Fade the whole swarm (true), e.g. so another one stands out in front of it, or bring it back (false). */
  setDim(on) {
    this.dim = on ? 0.3 : 1;
    this.recolor();
  }

  /** Remove it from the scene and stop its worker. */
  dispose() {
    this.worker?.terminate();
    this.worker = null;
    this.points.removeFromParent();
    this.points.geometry.dispose();
    this.points.material.map?.dispose();
    this.points.material.dispose();
  }

  setVisible(on) {
    this.wanted = on;
    if (this.ready) this.points.visible = on;
  }

  /** The index of the satellite under the mouse (a Raycaster set from the pointer), or -1. */
  pick(raycaster, camera) {
    if (!this.points.visible) return -1;
    // How close (in scene units) the ray must pass: about 6 pixels at that distance.
    raycaster.params.Points.threshold = camera.position.length() * 0.006;
    const hits = raycaster.intersectObject(this.points);
    // Satellites at 0,0,0 (no position) and ones hidden behind Earth don't count.
    for (const h of hits) {
      if (h.point.lengthSq() < 0.5) continue;
      if (behindEarth(raycaster.ray.origin, h.point)) continue;
      return h.index;
    }
    return -1;
  }

  /** A satellite's current scene position (for labels etc.). */
  positionOf(i, out = new THREE.Vector3()) {
    return out.fromArray(this.positionAttr.array, i * 3);
  }
}

// Is Earth (radius 1) between the eye and the point?
function behindEarth(eye, point) {
  const d = point.clone().sub(eye);
  const len = d.length();
  d.divideScalar(len);
  const b = eye.dot(d), c = eye.lengthSq() - 1, disc = b * b - c;
  if (disc < 0) return false;
  const t = -b - Math.sqrt(disc);
  return t > 0 && t < len - 1e-3;
}

// A round dot (points are squares by default).
export function dotTexture() {
  const size = 32, c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}
