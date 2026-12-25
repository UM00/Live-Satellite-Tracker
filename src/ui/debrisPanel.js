// debrisPanel.js - "Debris from past collisions": pick a break-up, see what became of it.
//
// The words and two charts; the cloud itself is drawn on the globe by main.js
// (a SwarmView, like Starlink). The sums are in orbit/debris.js.
// Names come from CelesTrak, so they are set as text, never as HTML.

import { fates, nodalDriftDegPerDay, orbitHeights, planeSpreadDeg, quartiles } from '../orbit/debris.js';
import { partOf } from '../data/debris.js';

const nf = new Intl.NumberFormat('en');
const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}

/** A canvas sized to its box and the screen's pixel density, ready to draw in CSS pixels. */
function prepare(canvas) {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || 320, h = canvas.clientHeight || 160;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#05080e'; g.fillRect(0, 0, w, h);
  g.font = '10px system-ui, sans-serif';
  return { g, w, h };
}

/** Round numbers for an axis from lo to hi: about `n` of them. */
function ticks(lo, hi, n = 4) {
  const raw = (hi - lo) / n;
  const p10 = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * p10).find((s) => s >= raw);
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

export class DebrisPanel {
  /**
   * @param {HTMLElement} root   the <details> element
   * @param {object[]} events    data/debris.js EVENTS
   * @param {{onPick: (event) => void}} handlers
   */
  constructor(root, events, handlers) {
    this.root = root;
    this.events = events;
    this.h = handlers;
    this.buttons = new Map();
    const box = root.querySelector('.db-events');
    for (const event of events) {
      const b = el('button');
      b.type = 'button';
      const dot = el('span', 'dot');
      dot.style.background = event.parts.length > 1
        ? `linear-gradient(90deg, ${hex(event.parts[0].color)} 50%, ${hex(event.parts[1].color)} 50%)` : hex(event.parts[0].color);
      b.append(dot, el('span', 'name', event.name), el('span', 'year', event.date.slice(0, 4)));
      b.addEventListener('click', () => this.h.onPick(event));
      box.append(b);
      this.buttons.set(event.key, b);
    }
    this.headline = root.querySelector('.db-headline');
    this.text = root.querySelector('.db-text');
    this.detail = root.querySelector('.db-detail');
    this.years = root.querySelector('.db-years');
    this.yearsCaption = root.querySelector('.db-years-caption');
    this.gabbard = root.querySelector('.db-gabbard');
    this.gabbardCaption = root.querySelector('.db-gabbard-caption');
    this.note = root.querySelector('.db-note');
    this.clear();
  }

  /** Nothing chosen. */
  clear() {
    for (const b of this.buttons.values()) b.classList.remove('on');
    this.headline.textContent = '';
    this.text.replaceChildren(el('p', '', 'Choose a break-up to see its pieces around Earth today, how many have fallen back, and how the cloud has spread.'));
    this.detail.hidden = true;
    this.note.textContent = '';
  }

  loading(event) {
    for (const [key, b] of this.buttons) b.classList.toggle('on', key === event.key);
    this.headline.textContent = event.title;
    this.text.replaceChildren(el('p', '', 'Downloading the pieces…'));
    this.detail.hidden = true;
    this.note.textContent = '';
  }

  message(text) {
    this.text.replaceChildren(el('p', 'bad', text));
    this.detail.hidden = true;
  }

  /** What a clicked piece is (or '' to go back to the hint). */
  say(text) {
    this.note.textContent = text || 'Point at a piece on the globe to name it; click it to show its orbit. Speed time up to watch the cloud go round.';
  }

  /**
   * @param {object} event
   * @param {{records: object[], catalogue: object[], stale: boolean, now: Date}} d
   */
  show(event, { records, catalogue, stale, now }) {
    const of = (name) => partOf(event, name);
    const f = fates(catalogue, of, event.date, now);
    const pieces = records.filter((r) => !of(r.OBJECT_NAME)?.isParent);
    const day = new Date(`${event.date}T12:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    this.headline.textContent = `${event.title}, ${day}`;

    const parts = [];
    const line = (...xs) => { const p = el('p'); p.append(...xs); parts.push(p); return p; };
    line(event.story);

    const share = f.pieces ? (100 * f.up) / f.pieces : 0;
    const pct = share > 0 && share < 1 ? 'less than 1%' : `${Math.round(share)}%`;
    const byPart = f.parts.length > 1 ? ` (${f.parts.map((p) => `${p.part.label}: ${nf.format(p.up)} of ${nf.format(p.pieces)}`).join('; ')})` : '';
    line(el('b', '', 'Still up. '), `${nf.format(f.up)} of the ${nf.format(f.pieces)} pieces tracked are still in orbit (${pct})${byPart}. `
      + `The other ${nf.format(f.fallen)} have fallen back and burned up. `
      + `On the globe: the ${nf.format(pieces.length)} with current orbit data.`);

    if (pieces.length) {
      const [lo, mid, hi] = quartiles(pieces.map((r) => orbitHeights(r).perigeeKm));
      line(el('b', '', 'How high. '), pieces.length >= 4
        ? `Half of what's left has its lowest point between ${nf.format(Math.round(lo))} and ${nf.format(Math.round(hi))} km up (typically ${nf.format(Math.round(mid))} km). `
          + 'The lowest point of an orbit decides how long a piece lasts: that is where it meets the most air.'
        : `What's left comes down to ${pieces.map((r) => `${nf.format(Math.round(orbitHeights(r).perigeeKm))} km`).join(' and ')} at its lowest.`);
    }

    if (pieces.length >= 2) {
      const spread = planeSpreadDeg(pieces);
      const rates = pieces.map(nodalDriftDegPerDay);
      const fast = Math.min(...rates), slow = Math.max(...rates);
      const parents = event.parts.map((p) => p.label).join('\'s and ');
      line(el('b', '', 'Spread round Earth. '), `In ${event.date.slice(0, 4)} every piece was in ${parents}'s orbit plane. `
        + `Now their planes are spread over ${Math.round(spread)}° of the 360° round Earth${spread > 300 ? ': the cloud has wrapped itself all the way round' : ''}. `
        + `Earth's bulging equator slowly turns each orbit's plane, at a rate set by its height and tilt: here from ${Math.abs(fast).toFixed(2)}° to ${Math.abs(slow).toFixed(2)}° a day `
        + `${Math.sign(fast) === Math.sign(slow) ? (fast < 0 ? 'westward' : 'eastward') : 'west and east'}. `
        + ((slow - fast) * 365 > 360
          ? `The fastest-turning plane gains a full circle on the slowest every ${Math.round(360 / (slow - fast) / 30.44)} months.`
          : `Planes turning at different rates drift apart by up to ${Math.round((slow - fast) * 365)}° a year.`));
    }
    if (stale) line(el('i', '', 'Saved copy: CelesTrak could not be reached just now.'));
    this.text.replaceChildren(...parts);

    this.detail.hidden = false;
    // Within 2 years of the event: most of a low cloud is already gone.
    const early = f.perYear.slice(0, 3).reduce((s, y) => s + y.count, 0);
    this.yearsCaption.textContent = 'Pieces falling back each year. '
      + (f.pieces && early / f.pieces > 0.6
        ? `At ${event.heightKm} km the air is thick enough that ${Math.round((100 * early) / f.pieces)}% had come down by the end of ${f.perYear[Math.min(2, f.perYear.length - 1)].year}.`
        : 'The peaks near 2012–2014 and 2022–2025 are the Sun\'s 11-year cycle: an active Sun heats the upper air, it swells, '
          + 'and the extra drag brings more pieces down.');
    this.gabbardCaption.textContent = 'Each piece twice: its highest point (bright) and its lowest (faint), against the time it takes to go round. '
      + 'The X crosses near the height of the break-up: pieces thrown forward climbed into bigger, slower orbits (right); '
      + 'pieces thrown backward dropped into smaller, faster ones (left). Rings: what is left of the satellite itself.';
    this.drawYears(f.perYear, event.parts[0].color);
    this.drawGabbard(event, records);
    this.say('');
  }

  /** Bars: pieces that fell back each year. */
  drawYears(perYear, color) {
    const { g, w, h } = prepare(this.years);
    const L = 30, R = 8, T = 10, B = 18;
    const max = Math.max(1, ...perYear.map((y) => y.count));
    const bw = (w - L - R) / perYear.length;
    const Y = (v) => h - B - (v / max) * (h - T - B);
    g.strokeStyle = 'rgba(140,170,210,0.18)'; g.fillStyle = '#6f7c90'; g.textAlign = 'right';
    for (const v of ticks(0, max, 3)) {
      g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(w - R, Y(v)); g.stroke();
      g.fillText(nf.format(v), L - 4, Y(v) + 3);
    }
    g.fillStyle = hex(color);
    perYear.forEach((y, i) => { if (y.count) g.fillRect(L + i * bw + 1, Y(y.count), Math.max(1, bw - 2), h - B - Y(y.count)); });
    g.fillStyle = '#6f7c90'; g.textAlign = 'center';
    const every = Math.ceil(perYear.length / 6);
    perYear.forEach((y, i) => { if (i % every === 0 || i === perYear.length - 1) g.fillText(String(y.year), L + (i + 0.5) * bw, h - 5); });
  }

  /** The Gabbard diagram: apogee and perigee against period. */
  drawGabbard(event, records) {
    const { g, w, h } = prepare(this.gabbard);
    const L = 36, R = 8, T = 10, B = 22;
    const pts = records.map((r) => ({ r, ...orbitHeights(r), of: partOf(event, r.OBJECT_NAME) }))
      .filter((p) => p.of && p.perigeeKm > 0 && p.apogeeKm < 5000);
    if (!pts.length) return;
    const pMin = Math.min(...pts.map((p) => p.periodMin)), pMax = Math.max(...pts.map((p) => p.periodMin));
    const padP = Math.max(1, (pMax - pMin) * 0.06);
    const x0 = pMin - padP, x1 = pMax + padP;
    const y0 = Math.max(0, Math.min(event.heightKm, ...pts.map((p) => p.perigeeKm)) - 50);
    const y1 = Math.max(event.heightKm, ...pts.map((p) => p.apogeeKm)) + 50;
    const X = (v) => L + ((v - x0) / (x1 - x0)) * (w - L - R);
    const Y = (v) => h - B - ((v - y0) / (y1 - y0)) * (h - T - B);

    g.strokeStyle = 'rgba(140,170,210,0.14)'; g.fillStyle = '#6f7c90';
    g.textAlign = 'right';
    for (const v of ticks(y0, y1, 4)) { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(w - R, Y(v)); g.stroke(); g.fillText(nf.format(v), L - 4, Y(v) + 3); }
    g.textAlign = 'center';
    for (const v of ticks(x0, x1, 4)) { g.beginPath(); g.moveTo(X(v), T); g.lineTo(X(v), h - B); g.stroke(); g.fillText(String(v), X(v), h - 10); }
    g.fillText('minutes to go round', (L + w - R) / 2, h - 1);
    g.save(); g.translate(9, (T + h - B) / 2); g.rotate(-Math.PI / 2); g.fillText('km up', 0, 0); g.restore();

    // The height of the break-up.
    if (event.heightKm > y0 && event.heightKm < y1) {
      g.setLineDash([4, 4]); g.strokeStyle = 'rgba(255,209,102,0.45)';
      g.beginPath(); g.moveTo(L, Y(event.heightKm)); g.lineTo(w - R, Y(event.heightKm)); g.stroke(); g.setLineDash([]);
      g.fillStyle = 'rgba(255,209,102,0.8)'; g.textAlign = 'left'; g.fillText('break-up', L + 4, Y(event.heightKm) - 3);
    }
    const dot = (x, y, color, alpha, r = 1.6) => { g.globalAlpha = alpha; g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.fill(); };
    // The part with more pieces first, so the smaller cloud stays visible on top.
    const size = new Map(event.parts.map((part) => [part, pts.filter((q) => q.of.part === part).length]));
    pts.sort((a, b) => size.get(b.of.part) - size.get(a.of.part));
    for (const p of pts) {
      if (p.of.isParent) continue;
      const c = hex(p.of.part.color);
      dot(X(p.periodMin), Y(p.perigeeKm), c, 0.4);
      dot(X(p.periodMin), Y(p.apogeeKm), c, 0.95);
    }
    g.globalAlpha = 1;
    // The parents: rings, with names stacked above so two close together don't overlap.
    pts.filter((q) => q.of.isParent).sort((a, b) => a.apogeeKm - b.apogeeKm).forEach((p, k) => {
      g.strokeStyle = '#fff'; g.lineWidth = 1.5;
      for (const y of [p.apogeeKm, p.perigeeKm]) { g.beginPath(); g.arc(X(p.periodMin), Y(y), 4.5, 0, 2 * Math.PI); g.stroke(); }
      g.fillStyle = hex(p.of.part.color); g.textAlign = X(p.periodMin) > w * 0.7 ? 'right' : 'left';
      g.fillText(p.of.part.label, X(p.periodMin) + (g.textAlign === 'left' ? 8 : -8), Y(p.apogeeKm) - 6 - k * 12);
    });
  }
}
