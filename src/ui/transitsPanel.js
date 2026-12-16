// transitsPanel.js - "ISS in front of the Sun or Moon": the list, and for the
// one you pick, two pictures: what you'd see through a telescope from the
// centre line, and a map of the strip with the way to get there.
//
// Everything is drawn from numbers computed in transits.js; no map tiles are
// downloaded, so your location never leaves the browser.

import { compass } from '../orbit/passes.js';

const MAX_LISTED = 8;
const DEG = Math.PI / 180;

export class TransitsPanel {
  /** @param {HTMLElement} root  the #transits element */
  constructor(root) {
    this.root = root;
    this.summary = root.querySelector('.tr-title');
    this.headline = root.querySelector('.tr-headline');
    this.list = root.querySelector('.tr-list');
    this.detail = root.querySelector('.tr-detail');
    this.text = root.querySelector('.tr-text');
    this.note = root.querySelector('.tr-note');
    this.viewCanvas = root.querySelector('.tr-view');
    this.mapCanvas = root.querySelector('.tr-map');
    this.zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    this.dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    this.timeFmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 1 });
    this.transits = [];
    this.selected = null;
  }

  setSatellite(name) {
    this.satName = name;
    this.summary.textContent = `${name} in front of the Sun or Moon`;
  }

  /** A message instead of a list (no location, not a low orbit, working...). */
  message(text) {
    this.transits = [];
    this.headline.textContent = text;
    this.list.replaceChildren();
    this.detail.hidden = true;
    this.note.textContent = '';
  }

  /**
   * @param {object[]} transits  from findTransits
   * @param {object} opts  { maxKm, days, dataAgeHours, now }
   */
  show(transits, { maxKm, days, dataAgeHours, now }) {
    this.transits = transits;
    const upcoming = transits.filter((t) => t.time > now);
    if (!upcoming.length) {
      this.headline.textContent = `No crossings of the Sun or Moon with a centre line within ${maxKm} km of you in the next ${days} days. `
        + 'They’re rare for any one place: try a bigger distance.';
    } else {
      const first = upcoming[0];
      this.headline.textContent = first.fromYou.inside
        ? `${this.dayFmt.format(first.time)} at ${this.timeFmt.format(first.time)}: ${this.satName} crosses the ${bodyName(first)}, seen from where you are!`
        : `${this.dayFmt.format(first.time)}: ${this.satName} crosses the ${bodyName(first)}. Go ${km(first.distanceKm)} ${compass(first.bearing).long} to see it.`;
    }
    this.list.replaceChildren(...upcoming.slice(0, MAX_LISTED).map((t) => this.item(t)));
    this.note.textContent =
      `Times in ${this.zone.replace(/_/g, ' ')}, for the centre line (a few km to either side, within a second). `
      + `Orbit data ${Math.abs(dataAgeHours).toFixed(0)} h ${dataAgeHours < 0 ? 'ahead' : 'old'}: the ISS fires its engines now and then, and its `
      + 'drag changes with solar activity, so a strip more than a day or two ahead can move by several km. Check again the day before, and again on the day.';
    // Keep the open detail if that transit is still listed.
    const keep = this.selected && upcoming.find((t) => t.time.getTime() === this.selected.time.getTime() && t.kind === this.selected.kind);
    if (keep) this.select(keep); else { this.selected = null; this.detail.hidden = true; }
  }

  item(t) {
    const li = document.createElement('li');
    li.transit = t;
    const where = t.fromYou.inside
      ? '<b class="here">Seen from where you are!</b>'
      : `Go <b>${km(t.distanceKm)} ${compass(t.bearing).short}</b> to the centre line`;
    li.innerHTML = `
      <button type="button">
        <span class="when"><b>${this.timeFmt.format(t.time)}</b> ${this.dayFmt.format(t.time)}</span>
        <span class="len"><span class="body ${t.kind}"></span>${bodyName(t)} · ${t.durationS.toFixed(1)} s</span>
        <span class="path">${where} · strip ${km(t.edgesKm[0] + t.edgesKm[1])} wide</span>
      </button>`;
    li.querySelector('button').addEventListener('click', () => this.select(t));
    return li;
  }

  select(t) {
    this.selected = t;
    for (const li of this.list.children) li.classList.toggle('picked', li.transit === t);
    this.detail.hidden = false;
    const body = bodyName(t);
    const disc = 2 * t.body.radiusDeg;
    const fromYou = t.fromYou.inside
      ? `From where you are it crosses too: ${(t.fromYou.minSepDeg / t.body.radiusDeg * 100).toFixed(0)}% of the way from the centre to the edge.`
      : `From where you are it misses by ${t.fromYou.minSepDeg.toFixed(1)}° (${(t.fromYou.minSepDeg / disc).toFixed(1)} ${body} widths) at ${this.timeFmt.format(t.fromYou.time)}.`;
    const safety = t.kind === 'sun'
      ? ' <b class="warn">Never look at the Sun, even for a moment, without a certified solar filter over the front of your telescope, camera or eyes.</b>'
      : '';
    this.text.innerHTML =
      `At <b>${this.timeFmt.format(t.time)}</b> on ${this.dayFmt.format(t.time)}, from the centre line `
      + `(${fmtLatLon(t.centre)}), ${this.satName} crosses the ${body} in <b>${t.durationS.toFixed(1)} s</b>. `
      + `The ${body} will be ${Math.round(t.body.el)}° up in the ${compass(t.body.az).long}. `
      + `The strip runs ${compass(t.lineBearing).long} to ${compass(t.lineBearing + 180).long}; anywhere inside it works. `
      + `${fromYou} `
      + `The ISS will be ${km(t.satRangeKm)} away, just ${t.satSizeArcsec.toFixed(0)}″ across: a telescope or a long camera lens shows its shape; use a fast shutter (1/2000 s or quicker) and shoot a burst.`
      + safety;
    this.drawView(t);
    this.drawMap(t);
  }

  // ---------------------------------------------------------------- telescope view

  drawView(t) {
    const { g, W, H } = setup(this.viewCanvas);
    const v = t.view, cx = W / 2, cy = H / 2 + 4;
    const R = Math.min(W, H) * 0.36, k = R / v.radiusDeg;              // px per degree
    const toPx = (p) => ({ x: cx + p.x * k, y: cy - p.y * k });         // image y is up

    g.fillStyle = t.kind === 'sun' ? '#050505' : '#070b16';
    g.fillRect(0, 0, W, H);
    if (t.kind === 'sun') {
      // Through a solar filter: an orange disc, darker toward the edge ("limb darkening",
      // because near the edge we see higher, cooler layers of the Sun).
      const grad = g.createRadialGradient(cx, cy, 0, cx, cy, R);
      grad.addColorStop(0, '#ffd27a'); grad.addColorStop(0.7, '#ffb347'); grad.addColorStop(1, '#d9741c');
      g.fillStyle = grad;
      g.beginPath(); g.arc(cx, cy, R, 0, 2 * Math.PI); g.fill();
    } else {
      drawPhasedMoon(g, cx, cy, R, -v.sunAngle, v.moon.phaseAngle);
    }

    // Your track first (behind), if it passes anywhere near the disc.
    const yoursNear = v.yours.some((p) => Math.hypot(p.x, p.y) < v.radiusDeg * 4);
    if (yoursNear && !t.fromYou.inside) {
      g.save(); g.setLineDash([4, 4]); g.strokeStyle = '#7ee08a'; g.lineWidth = 1.5;
      g.beginPath(); v.yours.forEach((p, i) => { const q = toPx(p); if (i) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); }); g.stroke();
      g.restore();
    }
    // The centre-line track: a faint line, and the ISS silhouette at even steps.
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1;
    g.beginPath(); v.centre.forEach((p, i) => { const q = toPx(p); if (i) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); }); g.stroke();
    const size = Math.max(2.2, (t.satSizeArcsec / 3600) * k);
    g.fillStyle = t.kind === 'sun' ? '#111' : '#000';
    // Every third sample, so each silhouette stands apart, like a burst of photos.
    for (const [i, p] of v.centre.entries()) {
      if (i % 3 || Math.hypot(p.x, p.y) > v.radiusDeg * 1.02) continue;
      const q = toPx(p);
      // A tiny ISS: the long truss with solar wings at each end.
      g.fillRect(q.x - size / 2, q.y - size * 0.12, size, size * 0.24);
      g.fillRect(q.x - size / 2, q.y - size * 0.35, size * 0.22, size * 0.7);
      g.fillRect(q.x + size / 2 - size * 0.22, q.y - size * 0.35, size * 0.22, size * 0.7);
    }
    // Where it comes in and goes out, with times.
    const edges = edgeCrossings(v.centre, v.radiusDeg);
    g.font = '600 10px system-ui, sans-serif'; g.fillStyle = '#e8edf5'; g.textBaseline = 'middle';
    edges.forEach((e, i) => {
      const q = toPx(e);
      const out = { x: e.x / v.radiusDeg, y: e.y / v.radiusDeg };            // outward from the centre
      g.textAlign = out.x >= 0 ? 'left' : 'right';
      const x = Math.min(W - 4, Math.max(4, q.x + out.x * 10)), y = Math.min(H - 8, Math.max(30, q.y - out.y * 12));
      g.textAlign = x > W - 90 ? 'right' : x < 90 ? 'left' : g.textAlign;
      g.fillText(`${i ? 'out' : 'in'} ${this.timeFmt.format(e.t)}`, x, y);
    });
    // Direction of travel.
    const a = toPx(v.centre.at(-3)), b = toPx(v.centre.at(-1));
    arrowHead(g, a, b, 'rgba(255,255,255,0.7)');

    g.font = '10px system-ui, sans-serif'; g.fillStyle = '#8794a8'; g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillText('From the centre line · up = toward overhead', 8, 6);
    if (yoursNear && !t.fromYou.inside) { g.fillStyle = '#7ee08a'; g.fillText('- - from where you are', 8, 19); }
  }

  // ---------------------------------------------------------------- map

  drawMap(t) {
    const { g, W, H } = setup(this.mapCanvas);
    g.fillStyle = '#0b1120'; g.fillRect(0, 0, W, H);
    // Centre the map between you and the centre line; fit both, with the strip.
    const C = { e: t.distanceKm * Math.sin(t.bearing * DEG), n: t.distanceKm * Math.cos(t.bearing * DEG) };
    const mid = { e: C.e / 2, n: C.n / 2 };
    const extent = Math.max(t.distanceKm * 0.65 + Math.max(...t.edgesKm) * 1.3, 12);   // km from the middle to the edge
    const k = (Math.min(W, H) / 2 - 10) / extent;                                         // px per km
    const toPx = (p) => ({ x: W / 2 + (p.e - mid.e) * k, y: H / 2 - (p.n - mid.n) * k });

    // The strip: the centre line moved sideways by each edge's width.
    const pts = t.path, left = [], right = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const d = Math.hypot(b.e - a.e, b.n - a.n) || 1;
      let nx = -(b.n - a.n) / d, ny = (b.e - a.e) / d;               // a sideways unit vector
      if (nx * t.sideEN.e + ny * t.sideEN.n < 0) { nx = -nx; ny = -ny; }
      left.push({ e: pts[i].e + nx * t.edgesKm[0], n: pts[i].n + ny * t.edgesKm[0] });
      right.push({ e: pts[i].e - nx * t.edgesKm[1], n: pts[i].n - ny * t.edgesKm[1] });
    }
    g.beginPath();
    [...left, ...right.reverse()].forEach((p, i) => { const q = toPx(p); if (i) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); });
    g.closePath();
    g.fillStyle = t.kind === 'sun' ? 'rgba(255,179,71,0.2)' : 'rgba(200,212,235,0.18)'; g.fill();
    g.strokeStyle = t.kind === 'sun' ? 'rgba(255,179,71,0.5)' : 'rgba(200,212,235,0.45)'; g.lineWidth = 1; g.stroke();
    g.setLineDash([5, 4]); g.beginPath();
    pts.forEach((p, i) => { const q = toPx(p); if (i) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); });
    g.stroke(); g.setLineDash([]);

    // You, the nearest point on the centre line, and the way there.
    const you = toPx({ e: 0, n: 0 }), there = toPx(C);
    if (!t.fromYou.inside) {
      g.strokeStyle = '#7ee08a'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(you.x, you.y); g.lineTo(there.x, there.y); g.stroke();
      arrowHead(g, you, there, '#7ee08a');
      g.font = '600 11px system-ui, sans-serif'; g.fillStyle = '#7ee08a'; g.textBaseline = 'middle';
      const len = Math.hypot(there.x - you.x, there.y - you.y) || 1;
      let px = -(there.y - you.y) / len, py = (there.x - you.x) / len;   // sideways from the arrow
      if (px < 0) { px = -px; py = -py; }                                   // ...to the right
      g.textAlign = 'left';
      g.fillText(`${km(t.distanceKm)} ${compass(t.bearing).short}`, (you.x + there.x) / 2 + px * 8, (you.y + there.y) / 2 + py * 8);
    }
    g.beginPath(); g.arc(you.x, you.y, 4.5, 0, 2 * Math.PI); g.fillStyle = '#7ee08a'; g.fill();
    g.font = '600 11px system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText('You', you.x + 8, you.y);

    // North arrow and a scale bar.
    g.fillStyle = '#c9d3e2'; g.font = '600 11px system-ui, sans-serif'; g.textAlign = 'center';
    g.fillText('N', W - 16, 14); arrowHead(g, { x: W - 16, y: 40 }, { x: W - 16, y: 22 }, '#c9d3e2');
    const bar = niceKm(extent / 2.5), barPx = bar * k;
    g.strokeStyle = '#c9d3e2'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(10, H - 12); g.lineTo(10 + barPx, H - 12);
    g.moveTo(10, H - 16); g.lineTo(10, H - 8); g.moveTo(10 + barPx, H - 16); g.lineTo(10 + barPx, H - 8); g.stroke();
    g.font = '10px system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'bottom';
    g.fillText(`${bar} km`, 14 + barPx, H - 6);
    g.fillStyle = '#8794a8'; g.textBaseline = 'top';
    g.fillText(`Shaded: where you see it cross the ${bodyName(t)}`, 8, 6);
  }
}

// ---------------------------------------------------------------- helpers

const bodyName = (t) => (t.kind === 'sun' ? 'Sun' : 'Moon');
const km = (x) => (x < 10 ? `${x.toFixed(1)} km` : `${Math.round(x)} km`);
const fmtLatLon = ({ lat, lon }) => `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(4)}° ${lon >= 0 ? 'E' : 'W'}`;
const niceKm = (x) => [1, 2, 5, 10, 20, 50, 100, 200].reduce((best, n) => (n <= x ? n : best), 1);

// A canvas sized for the screen's pixel density; returns its context and CSS size.
function setup(canvas) {
  const W = canvas.clientWidth || 320, H = canvas.clientHeight || 200;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, W, H };
}

function arrowHead(g, a, b, colour) {
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  g.fillStyle = colour;
  g.beginPath();
  g.moveTo(b.x, b.y);
  g.lineTo(b.x - 8 * Math.cos(ang - 0.45), b.y - 8 * Math.sin(ang - 0.45));
  g.lineTo(b.x - 8 * Math.cos(ang + 0.45), b.y - 8 * Math.sin(ang + 0.45));
  g.fill();
}

// Where a track (points with x, y in deg and t) crosses a circle of radius r: in, then out.
function edgeCrossings(track, r) {
  const out = [];
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1], b = track[i];
    const ra = Math.hypot(a.x, a.y) - r, rb = Math.hypot(b.x, b.y) - r;
    if ((ra < 0) !== (rb < 0)) {
      const f = ra / (ra - rb);
      out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, t: new Date(a.t.getTime() + (b.t - a.t) * f) });
    }
  }
  return out.slice(0, 2);
}

// The Moon with its lit side toward the Sun (same idea as the sky chart's Moon, bigger).
function drawPhasedMoon(g, cx, cy, R, towardSun, phaseAngleDeg) {
  const k = Math.cos(phaseAngleDeg * DEG);
  g.save();
  g.translate(cx, cy); g.rotate(towardSun);
  g.beginPath(); g.arc(0, 0, R, 0, 2 * Math.PI); g.fillStyle = '#2c313c'; g.fill();   // the dark part, lit faintly by Earth
  g.beginPath();
  g.arc(0, 0, R, -Math.PI / 2, Math.PI / 2, false);
  g.ellipse(0, 0, Math.abs(k) * R, R, 0, Math.PI / 2, -Math.PI / 2, k < 0);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, R);
  grad.addColorStop(0, '#f2f0e8'); grad.addColorStop(1, '#cfccc2');
  g.fillStyle = grad; g.fill();
  g.restore();
}

