// swarm.worker.js - SGP4 for thousands of satellites, on a background thread.
//
// A Web Worker is a second JavaScript thread. It can't touch the page or the
// 3D view, but it can do sums while the main thread keeps drawing smoothly.
// Propagating all ~11,000 Starlinks takes ~6 ms: on the main thread that would
// eat 40% of every frame; here it costs the drawing nothing.
//
// Conversation with the main thread (swarmView.js):
//   main -> worker  { type: 'init', records }       the orbit data (once)
//   main -> worker  { type: 'step', time }          "where is everyone at this moment?"
//   worker -> main  { type: 'positions', time, pos, lit, litCount }
// pos: x,y,z per satellite in SCENE axes and Earth radii (frames.js), ready to
// draw; a satellite SGP4 can't place (e.g. decayed) is put at 0,0,0, inside
// Earth, where it can't be seen. lit: 1 = in sunlight, 0 = in Earth's shadow.
// The arrays are "transferred", not copied: ownership moves to the main thread.

import { json2satrec, propagate } from 'satellite.js';
import { sunDirection } from '../astro/sun.js';
import { inEarthShadow } from './passes.js';
import { EARTH_RADIUS_KM } from '../astro/frames.js';

let satrecs = [];

self.onmessage = ({ data: msg }) => {
  if (msg.type === 'init') {
    satrecs = msg.records.map((r) => { try { return json2satrec(r); } catch { return null; } });
    self.postMessage({ type: 'ready', count: satrecs.length });
  } else if (msg.type === 'step') {
    step(new Date(msg.time));
  }
};

function step(date) {
  const n = satrecs.length;
  const pos = new Float32Array(n * 3);
  const lit = new Uint8Array(n);
  const sun = sunDirection(date);
  let litCount = 0;
  for (let i = 0; i < n; i++) {
    let p = null;
    try { p = satrecs[i] && propagate(satrecs[i], date)?.position; } catch { p = null; }
    if (!p || Number.isNaN(p.x)) continue;
    // TEME km -> scene axes (x, z, -y) in Earth radii: the same mapping as frames.toSceneXYZ.
    pos[i * 3] = p.x / EARTH_RADIUS_KM;
    pos[i * 3 + 1] = p.z / EARTH_RADIUS_KM;
    pos[i * 3 + 2] = -p.y / EARTH_RADIUS_KM;
    if (!inEarthShadow(p, sun)) { lit[i] = 1; litCount++; }
  }
  self.postMessage({ type: 'positions', time: date.getTime(), pos, lit, litCount }, [pos.buffer, lit.buffer]);
}
