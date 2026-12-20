// conjunctionsPanel.js - "COSMOS 2251 DEB passes 180 m from IRIDIUM 33 at 14:02".
//
// The list of close approaches from SOCRATES (socrates.js), with live
// countdowns; pick one to see it worked out again here (conjunction.js) from
// the same orbit data and from the newest data, and a picture of the miss.
// Names come from CelesTrak, so they are set as text, never as HTML.

import { ellipseOf, encounterPlane, fmtDistance, fmtOdds, impactEnergy } from '../orbit/conjunction.js';

const MAX_LISTED = 20;
const KEEP_PASSED_MS = 10 * 60 * 1000;      // a just-passed approach stays listed for 10 min

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}

/** "in 1 d 02:14:33", "in 4:05", "in 12 s", "12 s ago" */
export function fmtCountdown(ms) {
  const past = ms < 0;
  let s = Math.floor(Math.abs(ms) / 1000);
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  const pad = (n) => String(n).padStart(2, '0');
  const text = d ? `${d} d ${pad(h)}:${pad(m)}:${pad(s)}` : h ? `${h}:${pad(m)}:${pad(s)}` : m ? `${m}:${pad(s)}` : `${s} s`;
  return past ? `${text} ago` : `in ${text}`;
}

// Which one "passes" which: the working satellite is the one being passed.
function passerFirst(c) {
  return c.a.status === '+' && c.b.status !== '+' ? [c.b, c.a] : [c.a, c.b];
}

export class ConjunctionsPanel {
  /**
   * @param {HTMLElement} root  the <details> element
   * @param {{onPick: Function, onWatch: Function, onTrack: Function, onMode: Function}} handlers
   */
  constructor(root, handlers) {
    this.root = root;
    this.h = handlers;
    this.mode = root.querySelector('.cj-mode');
    this.focusOption = this.mode.querySelector('option[value="FOCUS"]');
    this.run = root.querySelector('.cj-run');
    this.list = root.querySelector('.cj-list');
    this.detail = root.querySelector('.cj-detail');
    this.headline = root.querySelector('.cj-headline');
    this.countdown = root.querySelector('.cj-countdown');
    this.plane = root.querySelector('.cj-plane');
    this.text = root.querySelector('.cj-text');
    this.buttons = root.querySelector('.cj-buttons');
    this.note = root.querySelector('.cj-note');
    this.items = [];
    this.picked = null;
    this.timeFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    this.mode.addEventListener('change', () => this.h.onMode(this.mode.value));
  }

  setFocusLabel(label) {
    this.focusOption.textContent = `Involving ${label}, soonest first`;
  }

  message(text) {
    this.list.replaceChildren();
    this.items = [];
    this.run.textContent = text;
    this.clearDetail();
  }

  clearDetail() {
    this.picked = null;
    this.detail.hidden = true;
    for (const { li } of this.items) li.classList.remove('picked');
  }

  /**
   * @param {object[]} records  from fetchConjunctions (with .run)
   */
  show(records, { now, stale, focusLabel }) {
    const { run } = records;
    const t = now.getTime();
    const shown = records.filter((c) => c.tca.getTime() > t - KEEP_PASSED_MS).slice(0, MAX_LISTED);
    const day = (d) => d?.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) ?? '?';
    this.run.textContent = focusLabel != null
      ? `${shown.length ? '' : `No approaches closer than ${run.thresholdKm ?? 5} km for ${focusLabel} in this week's run. `}`
        + `SOCRATES run of ${day(run.asOf)}: ${run.total?.toLocaleString() ?? '?'} approaches under ${run.thresholdKm ?? 5} km, ${day(run.start)} to ${day(run.stop)}.`
      : `SOCRATES run of ${day(run.asOf)} checked ${run.primaries?.toLocaleString() ?? '?'} working satellites against `
        + `${run.secondaries?.toLocaleString() ?? '?'} other objects: ${run.total?.toLocaleString() ?? '?'} approaches under ${run.thresholdKm ?? 5} km, ${day(run.start)} to ${day(run.stop)}.`
        + (stale ? ' (Saved copy: CelesTrak could not be reached.)' : '');
    if (records.leftOut) this.run.textContent += ' Pairs that travel together (docked craft, formations) are left out.';
    this.items = shown.map((c) => this.item(c));
    this.list.replaceChildren(...this.items.map((i) => i.li));
    if (this.picked && !shown.some((c) => same(c, this.picked))) this.clearDetail();
    this.note.textContent = 'Times in your time zone. Distances are predictions from orbit data a day or more old: '
      + 'most of these "near misses" grow to kilometres when newer data arrives. Pick one to see.';
    this.tick(now);
  }

  item(c) {
    const li = el('li');
    const b = el('button');
    b.type = 'button';
    const [p, q] = passerFirst(c);
    const names = el('span', 'who');
    names.append(el('b', '', p.name), el('span', 'and', ' and '), el('b', '', q.name));
    const when = el('span', 'when');
    const facts = el('span', 'facts', `${fmtDistance(c.rangeKm)} apart · ${c.speedKmS.toFixed(1)} km/s · `
      + `chance at most ${fmtOdds(c.maxProb)}`);
    if (c.rangeKm < 0.1) facts.classList.add('close');
    const time = el('span', 'at', this.timeFmt.format(c.tca));
    b.append(names, when, facts, time);
    b.addEventListener('click', () => this.select(c));
    li.append(b);
    if (this.picked && same(c, this.picked)) li.classList.add('picked');
    return { li, c, when };
  }

  /** Called a few times a second: the countdowns. */
  tick(now) {
    const t = now.getTime();
    for (const { c, when, li } of this.items) {
      when.textContent = fmtCountdown(c.tca.getTime() - t);
      li.classList.toggle('passed', c.tca.getTime() < t);
    }
    if (this.picked) {
      const ms = this.picked.tca.getTime() - t;
      this.countdown.textContent = Math.abs(ms) < 1000 ? 'Now!' : fmtCountdown(ms);
      if (this.live) {
        const d = this.live(now);
        if (d) this.countdown.textContent += ` · now ${fmtDistance(d.rangeKm)} apart, ${d.closing ? 'closing' : 'separating'} at ${d.rateKmS.toFixed(1)} km/s`;
      }
    }
  }

  select(c) {
    this.picked = c;
    for (const i of this.items) i.li.classList.toggle('picked', same(i.c, c));
    this.detail.hidden = false;
    const [p, q] = passerFirst(c);
    this.headline.textContent = `${p.name} passes ${fmtDistance(c.rangeKm)} from ${q.name} on ${this.timeFmt.format(c.tca)}`;
    this.text.textContent = 'Downloading the orbit data SOCRATES used, and the newest…';
    this.buttons.replaceChildren();
    this.live = null;
    const g = this.plane.getContext('2d');
    g.clearRect(0, 0, this.plane.width, this.plane.height);
    this.h.onPick(c);
  }

  /**
   * The approach worked out again.
   * @param {object} c  the SOCRATES record
   * @param {{old: object|null, latest: object|null, oldEpochs: Date[], newEpochs: Date[]|null, live: Function}} r
   */
  analysis(c, r) {
    if (!this.picked || !same(c, this.picked)) return;
    this.live = r.live;
    const best = r.latest ?? r.old;
    const parts = [];
    const ageAt = (epoch) => ((c.tca - epoch) / 86400000).toFixed(1);
    const line = (...xs) => { const pEl = el('p'); pEl.append(...xs); parts.push(pEl); return pEl; };

    // How close: the published number, our check of it, and the newest data.
    line(el('b', '', 'How close. '), `SOCRATES: ${fmtDistance(c.rangeKm)}, from orbit data ${c.a.dse.toFixed(1)} and ${c.b.dse.toFixed(1)} days old by then.`
      + (r.old ? ` Worked out again here from the same data: ${fmtDistance(r.old.rangeKm)}, ${Math.abs(r.old.ms - c.tca.getTime()).toFixed(0)} ms from its time.` : ''));
    if (r.latest && r.old) {
      const moved = Math.abs(r.latest.rangeKm - r.old.rangeKm);
      const newer = r.newEpochs.map(ageAt);
      const p2 = line(`With the newest orbit data (${newer[0]} and ${newer[1]} days old by then): `,
        el('b', moved > 1 ? 'warn' : '', fmtDistance(r.latest.rangeKm)), `, ${((r.latest.ms - c.tca.getTime()) / 1000).toFixed(2)} s from SOCRATES's time. `);
      p2.append(moved > Math.max(1, 2 * r.old.rangeKm)
        ? 'A big change: newer measurements moved the prediction. A miss of metres predicted days ahead really means "somewhere within a few km", which is why operators wait for fresh, precise tracking before deciding to dodge.'
        : 'Close to the first prediction: the two orbits are well measured, or the data has not been updated much.');
    } else if (!r.latest) {
      line('No newer orbit data could be downloaded to compare with.');
    }

    if (best) {
      const m = best.miss;
      const dir = (x, plus, minus) => `${fmtDistance(Math.abs(x))} ${x >= 0 ? plus : minus}`;
      line(el('b', '', 'Which way. '), `${r.latest ? 'With the newest data, ' : ''}${c.b.name} passes ${dir(m.radial, 'above', 'below')}, ${dir(m.along, 'ahead of', 'behind')} and `
        + `${dir(m.cross, 'to the left of', 'to the right of')} ${c.a.name} (looking the way it is going). `
        + 'Orbit data is least sure along the track: a small error in the drag adds up to km ahead or behind after a few days.');
      const head = best.crossingDeg > 150 ? 'almost head-on' : best.crossingDeg < 30 ? 'one slowly overtaking the other' : 'crossing paths';
      line(el('b', '', 'How fast. '), `${best.speedKmS.toFixed(1)} km/s, ${head} (their paths ${best.crossingDeg.toFixed(0)}° apart), `
        + `${Math.round(best.altKm)} km up, over ${Math.abs(best.lat).toFixed(1)}°${best.lat >= 0 ? 'N' : 'S'}, ${Math.abs(best.lon).toFixed(1)}°${best.lon >= 0 ? 'E' : 'W'}. `
        + 'Two objects in the same orbit height going 7.6 km/s each pass at up to 15 km/s; satellites in formation pass at almost 0.');
      const e = impactEnergy(best.speedKmS);
      line(el('b', '', 'If they hit. '), `${Math.round(e.mjPerKg)} MJ per kg of the lighter one, the energy of ${e.tntKgPerKg.toFixed(0)} kg of TNT for each kg. `
        + 'A 1 cm fragment can disable a satellite. A full collision makes thousands of new fragments, each a new risk: the chain reaction called the Kessler cascade. '
        + 'In 2009 Iridium 33 and Cosmos 2251 collided at 11.7 km/s and left more than 2,000 pieces large enough to track.');
    }
    line(el('b', '', 'Chance. '), `At most ${fmtOdds(c.maxProb)}. SOCRATES assumes each object's position is uncertain by 100 m up/down and sideways and 300 m along the track `
      + `(the ellipse in the picture), and gives the highest chance any size of uncertainty could give. Real decisions use the operators' own, better tracking.`);
    this.text.replaceChildren(...parts);

    this.buttons.replaceChildren();
    const button = (label, title, fn) => { const b = el('button', '', label); b.type = 'button'; b.title = title; b.addEventListener('click', fn); this.buttons.append(b); };
    if (best) button('Watch it happen', 'Jump to 90 s before, and look at the place', () => this.h.onWatch(c, best));
    for (const o of [c.a, c.b]) button(`Track ${o.name.length > 18 ? `${o.name.slice(0, 17)}…` : o.name}`, `Add ${o.name} to your picks (catalogue number ${o.id})`, () => this.h.onTrack(o.id));

    this.drawPlane(r.old ?? r.latest, r.latest && r.old ? r.latest : null, c.a.name);
  }

  /**
   * The encounter plane: looking along the line one object travels past the
   * other. The first object is at the centre; the dot is where the other
   * passes, with the uncertainty ellipse SOCRATES assumes (1 and 3 sigma).
   */
  drawPlane(ca, newer, nameA) {
    const canvas = this.plane;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 320, h = canvas.clientHeight || 200;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#05080e'; g.fillRect(0, 0, w, h);
    if (!ca) return;
    const plane = encounterPlane(ca);
    const ell = ellipseOf(plane.cov);
    const newMiss = newer ? encounterPlane(newer).miss : null;
    // Scaled to SOCRATES's prediction and its ellipse; the newest result may be far outside (shown at the edge).
    const extent = Math.max(3.2 * ell.major, Math.hypot(...plane.miss)) * 1.25;
    const scale = (Math.min(w, h) / 2 - 14) / extent;          // px per km
    const cx = w / 2, cy = h / 2;
    const X = (x) => cx + x * scale, Y = (y) => cy - y * scale;

    // Axes through the first object.
    g.strokeStyle = 'rgba(140,170,210,0.25)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(8, cy); g.lineTo(w - 8, cy); g.moveTo(cx, 8); g.lineTo(cx, h - 8); g.stroke();
    g.fillStyle = '#6f7c90'; g.font = '10px system-ui, sans-serif';
    g.textAlign = 'center'; g.fillText('up (away from Earth)', cx, 12);
    g.textAlign = 'left'; g.fillText('sideways', 10, cy - 4);

    // The uncertainty ellipses, around where the other one passes.
    const [mx, my] = plane.miss;
    for (const [k, alpha] of [[3, 0.12], [1, 0.3]]) {
      g.beginPath();
      g.ellipse(X(mx), Y(my), Math.max(1, ell.major * k * scale), Math.max(1, ell.minor * k * scale), -ell.angle, 0, 2 * Math.PI);
      g.fillStyle = `rgba(255,179,71,${alpha})`; g.fill();
    }
    // The first object, and the other's passing point(s).
    const dot = (x, y, color, r) => { g.beginPath(); g.arc(X(x), Y(y), r, 0, 2 * Math.PI); g.fillStyle = color; g.fill(); };
    dot(0, 0, '#ff6b6b', 4);
    g.fillStyle = '#ff9b9b'; g.textAlign = 'right'; g.fillText(nameA, cx - 7, cy + 13);
    dot(mx, my, '#4dabf7', 3.5);
    g.fillStyle = '#9bd0ff'; g.textAlign = 'left'; g.fillText('SOCRATES data', Math.min(X(mx) + 7, w - 80), Math.max(Y(my) - 7, 24));
    if (newMiss) {
      const [nx, ny] = newMiss;
      const r = Math.hypot(nx, ny);
      // km from the centre to the picture's edge in that direction (a rectangle, less a margin)
      const edge = Math.min((w / 2 - 18) / Math.max(Math.abs(nx / r), 1e-9), (h / 2 - 18) / Math.max(Math.abs(ny / r), 1e-9)) / scale;
      g.fillStyle = '#7ee08a';
      if (r <= edge) {
        dot(nx, ny, '#7ee08a', 3.5);
        g.textAlign = 'left'; g.fillText('newest data', Math.min(X(nx) + 7, w - 70), Math.min(Y(ny) + 14, h - 22));
      } else {
        // Off the picture: an arrow at the edge pointing to it, with the distance.
        const ux = nx / r, uy = ny / r, ex = X(ux * edge), ey = Y(uy * edge);
        g.strokeStyle = '#7ee08a'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(X(ux * edge * 0.75), Y(uy * edge * 0.75)); g.lineTo(ex, ey); g.stroke();
        const ang = Math.atan2(-uy, ux);
        g.beginPath(); g.moveTo(ex, ey);
        g.lineTo(ex - 8 * Math.cos(ang - 0.45), ey - 8 * Math.sin(ang - 0.45));
        g.lineTo(ex - 8 * Math.cos(ang + 0.45), ey - 8 * Math.sin(ang + 0.45)); g.closePath(); g.fill();
        const label = `newest data: ${fmtDistance(r)} this way`;
        g.textAlign = ux >= 0 ? 'right' : 'left';
        g.fillText(label, ux >= 0 ? Math.min(ex, w - 6) : Math.max(ex, 6), Math.min(Math.max(ey + 18, 24), h - 20));
      }
    }
    // Scale bar: a round number of metres or km about a quarter of the width.
    const target = (w / 4) / scale;
    const p10 = 10 ** Math.floor(Math.log10(target));
    const bar = [1, 2, 5, 10].map((k) => k * p10).filter((v) => v <= target).pop();
    g.strokeStyle = '#a9b5c7'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(10, h - 10); g.lineTo(10 + bar * scale, h - 10); g.stroke();
    g.fillStyle = '#a9b5c7'; g.textAlign = 'left'; g.fillText(fmtDistance(bar), 14 + bar * scale, h - 6);
  }
}

const same = (x, y) => x.a.id === y.a.id && x.b.id === y.b.id && x.tca.getTime() === y.tca.getTime();
