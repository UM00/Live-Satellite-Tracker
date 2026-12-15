// skyChart.js - your sky as a round chart: where to look, right now.
//
// HOW TO READ IT: imagine lying on your back holding the chart above your
// face. The CENTRE is straight overhead (the zenith), the EDGE is the horizon
// all around you. North is at the top, and because you're looking UP, east is
// on the LEFT and west on the right (the opposite of a map of the ground).
// Rings mark 30 and 60 deg above the horizon; the dashed ring is 10 deg, below
// which buildings, trees and haze usually hide things.
//
// The projection: distance from the centre grows evenly as a thing sinks
// from overhead (90 deg) to the horizon (0 deg), and the direction from the
// centre is its compass bearing (azimuth).

import { STARS, starLabel } from '../astro/nightSky.js';
import { CONSTELLATION_NAMES, FIGURE_LABELS } from '../astro/constellations.js';

const DEG = Math.PI / 180;
const capitalise = (s) => s[0].toUpperCase() + s.slice(1);

/** Sky (azimuth, elevation in degrees) -> chart position relative to the centre, for a chart of this radius. */
export function skyToChart(az, el, radius) {
  const r = (radius * (90 - el)) / 90;
  return { x: -r * Math.sin(az * DEG), y: -r * Math.cos(az * DEG) };   // N up, E left
}

// The sky's colour from the Sun's height: day, then civil (to -6 deg),
// nautical (-12) and astronomical (-18) twilight, then full night.
const SKY = [[10, [62, 110, 170]], [0, [44, 82, 140]], [-6, [27, 48, 92]], [-12, [15, 27, 56]], [-18, [7, 12, 28]]];
export function skyColor(sunEl) {
  if (sunEl >= SKY[0][0]) return `rgb(${SKY[0][1]})`;
  for (let i = 1; i < SKY.length; i++) {
    const [e1, c1] = SKY[i - 1], [e2, c2] = SKY[i];
    if (sunEl >= e2) {
      const t = (sunEl - e2) / (e1 - e2);
      return `rgb(${c2.map((v, k) => Math.round(v + (c1[k] - v) * t))})`;
    }
  }
  return `rgb(${SKY.at(-1)[1]})`;
}

const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;

// The faintest star you can see, by how far the Sun is below the horizon.
// Roughly: Venus alone just after sunset, the brightest stars by the end of
// civil twilight (-6), most of the figures by -12, and the full count by
// -18. We stop at 5, a suburban sky; a really dark site reaches 6.5.
const LIMIT = [[0, -4], [-3, -0.5], [-6, 1.5], [-9, 3], [-12, 4.2], [-18, 5]];
export function limitingMagnitude(sunEl) {
  if (sunEl >= LIMIT[0][0]) return LIMIT[0][1];
  for (let i = 1; i < LIMIT.length; i++) {
    const [e1, m1] = LIMIT[i - 1], [e2, m2] = LIMIT[i];
    if (sunEl >= e2) return m2 + ((m1 - m2) * (sunEl - e2)) / (e1 - e2);
  }
  return LIMIT.at(-1)[1];
}

// A star's colour from B-V (how much fainter it is in blue light than in
// yellow): hot blue-white stars ~-0.2, the Sun 0.65, cool red-orange 1.6.
const STAR_COLOURS = [[-0.3, [165, 190, 255]], [0, [215, 225, 255]], [0.6, [255, 246, 228]], [1.0, [255, 222, 175]], [1.6, [255, 185, 130]]];
export function starColor(bv) {
  if (bv <= STAR_COLOURS[0][0]) return STAR_COLOURS[0][1];
  for (let i = 1; i < STAR_COLOURS.length; i++) {
    const [b1, c1] = STAR_COLOURS[i - 1], [b2, c2] = STAR_COLOURS[i];
    if (bv <= b2) return c1.map((v, k) => Math.round(v + ((c2[k] - v) * (bv - b1)) / (b2 - b1)));
  }
  return STAR_COLOURS.at(-1)[1];
}

/** Dot radius in px for a magnitude: Sirius ~3.3, a magnitude-5 star 0.5. */
export const dotRadius = (mag) => Math.max(0.5, 2.6 - 0.45 * mag);

const PLANET_COLOURS = { Mercury: '#d8d2c8', Venus: '#fff6d8', Mars: '#ff9c70', Jupiter: '#ffe6bd', Saturn: '#efd9a0' };
const signed = (m) => (m < 0 ? `−${(-m).toFixed(1)}` : `+${m.toFixed(1)}`);

export class SkyChart {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.size = canvas.clientWidth || 300;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = canvas.height = Math.round(this.size * dpr);
    this.ctx.scale(dpr, dpr);
    this.timeFmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
  }

  /**
   * @param {object} sky
   * @param {{az:number, el:number}} sky.sun
   * @param {{points: {az,el,visible}[], color: number, startTime?: Date}} [sky.path]  the focused satellite's pass
   * @param {{label,color,az,el,focus}[]} sky.sats   satellites above the horizon now
   * @param {{azEl: number[], lit: boolean[]}} [sky.starlinks]
   * @param {object} [sky.night]   stars, figure lines, Moon and planets (nightSky.js)
   * @param {string} [sky.message]   shown instead (e.g. no location yet)
   */
  draw(sky) {
    const g = this.ctx, S = this.size, c = S / 2, R = S / 2 - 18;
    this.hits = [];                                 // what's drawn where, for hover (hitTest)
    this.centre = c;
    g.clearRect(0, 0, S, S);
    g.save();
    g.translate(c, c);

    // The sky disc, coloured by the Sun's height.
    g.beginPath(); g.arc(0, 0, R, 0, 2 * Math.PI);
    g.fillStyle = sky.message ? '#0b1120' : skyColor(sky.sun.el);
    g.fill();
    g.strokeStyle = 'rgba(160,185,220,0.55)'; g.lineWidth = 1.2; g.stroke();
    if (sky.message) { this.centreText(sky.message, R); g.restore(); return; }

    // Stars and figures first, so everything else draws on top of them.
    if (sky.night) this.drawStars(sky.night, sky.sun.el, R);

    // Rings at 30 and 60 deg, the dashed "too low" ring at 10 deg, and N-S / E-W lines.
    g.strokeStyle = 'rgba(160,185,220,0.18)'; g.lineWidth = 1;
    for (const el of [30, 60]) { g.beginPath(); g.arc(0, 0, (R * (90 - el)) / 90, 0, 2 * Math.PI); g.stroke(); }
    g.beginPath(); g.moveTo(-R, 0); g.lineTo(R, 0); g.moveTo(0, -R); g.lineTo(0, R); g.stroke();
    g.setLineDash([3, 4]); g.strokeStyle = 'rgba(160,185,220,0.3)';
    g.beginPath(); g.arc(0, 0, (R * 80) / 90, 0, 2 * Math.PI); g.stroke();
    g.setLineDash([]);
    // Ring labels only by day: at night they'd collide with the star and figure names.
    if (!sky.night || limitingMagnitude(sky.sun.el) < -1.5) {
      g.fillStyle = 'rgba(200,215,235,0.45)'; g.font = '9px system-ui, sans-serif'; g.textAlign = 'left';
      g.fillText('30°', 3, (-R * 60) / 90 - 2); g.fillText('60°', 3, (-R * 30) / 90 - 2);
    }

    // Compass letters just outside the horizon (E on the left: we're looking up).
    g.fillStyle = '#c9d3e2'; g.font = '600 11px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [label, az] of [['N', 0], ['E', 90], ['S', 180], ['W', 270]]) {
      const p = skyToChart(az, 0, R + 10);           // just outside the horizon ring
      g.fillText(label, p.x, p.y);
    }

    // Starlinks overhead: faint dots, brighter when sunlit.
    if (sky.starlinks) {
      const { azEl, lit } = sky.starlinks;
      for (let i = 0; i < azEl.length / 2; i++) {
        const p = skyToChart(azEl[i * 2], azEl[i * 2 + 1], R);
        g.fillStyle = lit[i] ? 'rgba(170,205,255,0.85)' : 'rgba(120,140,170,0.3)';
        g.fillRect(p.x - 0.75, p.y - 0.75, 1.5, 1.5);
      }
    }

    // The Sun, when it's up.
    if (sky.sun.el > -0.8) {
      const p = skyToChart(sky.sun.az, Math.max(sky.sun.el, 0), R);
      g.beginPath(); g.arc(p.x, p.y, 7, 0, 2 * Math.PI);
      g.fillStyle = '#ffe066'; g.shadowColor = '#ffd43b'; g.shadowBlur = 14; g.fill(); g.shadowBlur = 0;
      this.hit(p, 8, 'The Sun');
    }

    // The Moon and planets: in front of the stars, behind the satellites.
    if (sky.night) this.drawMoonAndPlanets(sky.night, sky.sun.el, R);

    // The focused satellite's pass: solid where you could see it, dashed where
    // it's above you but in Earth's shadow or in a bright sky.
    if (sky.path?.points.length > 1) this.drawPath(sky.path, R);

    // Satellites above the horizon now.
    for (const s of sky.sats) {
      const p = skyToChart(s.az, s.el, R);
      g.beginPath(); g.arc(p.x, p.y, s.focus ? 5 : 3.5, 0, 2 * Math.PI);
      g.fillStyle = hex(s.color); g.fill();
      if (s.focus) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); }
      g.font = `${s.focus ? '600 ' : ''}11px system-ui, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillStyle = hex(s.color);
      g.fillText(s.label, p.x + 8, p.y);
      const how = s.mag != null && s.sunEl <= -6 ? `magnitude ${signed(s.mag)}` : s.sunlit ? 'sunlit' : 'in Earth’s shadow';
      this.hit(p, 7, `${s.label}: ${how}, ${Math.round(s.el)}° up`, 2);
    }
    g.restore();
  }

  // Remember something drawn, for hover. priority: satellites over planets over stars.
  hit(p, r, text, priority = 0) { this.hits.push({ x: p.x + this.centre, y: p.y + this.centre, r, text, priority }); }

  /** What's under a point (CSS px from the canvas's top-left corner), as words; null if nothing. */
  hitTest(x, y) {
    let best = null;
    for (const h of this.hits ?? []) {
      const d = Math.hypot(h.x - x, h.y - y);
      if (d > h.r + 3) continue;
      if (!best || h.priority > best.priority || (h.priority === best.priority && d < best.d)) best = { ...h, d };
    }
    return best?.text ?? null;
  }

  drawStars(night, sunEl, R) {
    const g = this.ctx, limit = limitingMagnitude(sunEl);
    if (limit < -1.5) return;                               // daylight: no stars
    g.save();
    g.beginPath(); g.arc(0, 0, R, 0, 2 * Math.PI); g.clip();  // figure lines stop at the horizon

    // Figure lines fade in through nautical twilight, once their stars show.
    const lineAlpha = Math.min(0.32, Math.max(0, (limit - 2) / 2.2) * 0.32);
    if (lineAlpha > 0) {
      g.strokeStyle = `rgba(120,165,230,${lineAlpha})`; g.lineWidth = 1;
      g.beginPath();
      for (const l of night.lines) {
        const a = skyToChart(l.a.az, l.a.el, R), b = skyToChart(l.b.az, l.b.el, R);
        g.moveTo(a.x, a.y); g.lineTo(b.x, b.y);
      }
      g.stroke();
      // Each figure's name, at the middle of its stars that are up.
      g.font = '9px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = `rgba(140,175,230,${lineAlpha * 1.8})`;
      const byCon = new Map();
      for (const l of night.lines) for (const p of [l.a, l.b]) if (p.el > 12) (byCon.get(l.con) ?? byCon.set(l.con, []).get(l.con)).push(p);
      for (const [con, pts] of byCon) {
        const xy = pts.map((p) => skyToChart(p.az, p.el, R));
        const x = xy.reduce((s, p) => s + p.x, 0) / xy.length, y = xy.reduce((s, p) => s + p.y, 0) / xy.length;
        g.fillText(FIGURE_LABELS[con] ?? CONSTELLATION_NAMES[con], x, y + 9);
      }
    }

    // The stars: size by brightness, colour by temperature, fading in at the limit.
    for (const s of night.stars) {
      const star = STARS[s.i];
      if (star.mag > limit) continue;
      const p = skyToChart(s.az, s.el, R);
      const [r, gr, b] = starColor(star.bv);
      const alpha = Math.min(1, 0.35 + (limit - star.mag) * 0.45);
      g.fillStyle = `rgba(${r},${gr},${b},${alpha})`;
      g.beginPath(); g.arc(p.x, p.y, dotRadius(star.mag), 0, 2 * Math.PI); g.fill();
      if (star.mag <= 3.5) this.hit(p, dotRadius(star.mag), `${capitalise(starLabel(star))} · magnitude ${signed(star.mag)}`);
      // The brightest few get their names.
      if (star.mag <= 1.0 && star.name) {
        g.font = '9px system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
        g.fillStyle = `rgba(200,212,232,${alpha * 0.7})`;
        g.fillText(star.name.replace(/ \(.*\)$/, ''), p.x + 4, p.y + 1);
      }
    }
    g.restore();
  }

  drawMoonAndPlanets(night, sunEl, R) {
    const g = this.ctx, limit = limitingMagnitude(sunEl);
    for (const pl of night.planets) {
      if (pl.el <= 0 || pl.magnitude > limit + 0.5) continue;
      const p = skyToChart(pl.az, pl.el, R);
      g.beginPath(); g.arc(p.x, p.y, Math.max(1.6, dotRadius(pl.magnitude)), 0, 2 * Math.PI);
      g.fillStyle = PLANET_COLOURS[pl.name]; g.fill();
      g.font = '600 9.5px system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillStyle = PLANET_COLOURS[pl.name];
      g.fillText(pl.name, p.x + 5, p.y + 1);
      this.hit(p, 5, `${pl.name} (a planet) · magnitude ${signed(pl.magnitude)}`, 1);
    }
    const m = night.moon;
    if (m.el > -0.3) {
      const p = skyToChart(m.az, Math.max(m.el, 0), R);
      const sun = skyToChart(m.toSun.az, m.toSun.el, R);    // a point just off the Moon, toward the Sun
      this.drawMoon(p, Math.atan2(sun.y - p.y, sun.x - p.x), m.phaseAngle, 6.5);
      this.hit(p, 8, `The Moon: ${m.phase}, ${Math.round(m.lit * 100)}% lit`, 1);
    }
  }

  // The Moon with its lit part facing the Sun. Turn so the Sun is along +x;
  // then the lit shape is the right half-disc, plus or minus a half-ellipse:
  // the terminator, which is a half-circle seen at an angle, so an ellipse
  // whose width is cos(phase angle) of the radius.
  drawMoon(p, towardSun, phaseAngleDeg, r) {
    const g = this.ctx, k = Math.cos(phaseAngleDeg * DEG);
    g.save();
    g.translate(p.x, p.y); g.rotate(towardSun);
    g.beginPath(); g.arc(0, 0, r, 0, 2 * Math.PI);
    g.fillStyle = 'rgba(70,78,95,0.9)'; g.fill();               // the dark part, faintly
    g.beginPath();
    g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);           // sunward half: top -> right -> bottom
    // Back to the top along the terminator: through the far side if more than half is lit
    // (gibbous), through the near side if less (crescent).
    g.ellipse(0, 0, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k < 0);
    g.fillStyle = '#f1efe6'; g.shadowColor = 'rgba(240,238,225,0.6)'; g.shadowBlur = 6; g.fill();
    g.restore();
  }

  drawPath(path, R) {
    const g = this.ctx, pts = path.points, color = hex(path.color);
    g.lineCap = 'round';
    for (let i = 1; i < pts.length; i++) {
      const a = skyToChart(pts[i - 1].az, Math.max(pts[i - 1].el, 0), R);
      const b = skyToChart(pts[i].az, Math.max(pts[i].el, 0), R);
      const seen = pts[i - 1].visible && pts[i].visible;
      g.setLineDash(seen ? [] : [2, 4]);
      g.strokeStyle = seen ? color : 'rgba(200,210,230,0.45)';
      g.lineWidth = seen ? 2.5 : 1.3;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    g.setLineDash([]);
    // An arrowhead at the end shows which way it moves.
    const a = pts.at(-2), b = pts.at(-1);
    const pa = skyToChart(a.az, Math.max(a.el, 0), R), pb = skyToChart(b.az, Math.max(b.el, 0), R);
    const ang = Math.atan2(pb.y - pa.y, pb.x - pa.x);
    g.fillStyle = 'rgba(220,228,240,0.8)';
    g.beginPath();
    g.moveTo(pb.x + 7 * Math.cos(ang), pb.y + 7 * Math.sin(ang));
    g.lineTo(pb.x + 6 * Math.cos(ang + 2.5), pb.y + 6 * Math.sin(ang + 2.5));
    g.lineTo(pb.x + 6 * Math.cos(ang - 2.5), pb.y + 6 * Math.sin(ang - 2.5));
    g.fill();
    // When it appears, next to where it appears.
    const first = pts.find((p) => p.visible);
    if (first && path.startTime) {
      const p = skyToChart(first.az, first.el, R);
      g.font = '600 10.5px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom';
      g.fillStyle = color;
      g.fillText(this.timeFmt.format(path.startTime), p.x, p.y - 6);
      g.beginPath(); g.arc(p.x, p.y, 2.5, 0, 2 * Math.PI); g.fill();
    }
  }

  centreText(text, R) {
    const g = this.ctx;
    g.fillStyle = '#a9b5c7'; g.font = '12px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    // Wrap to the disc's width.
    const words = text.split(' '), lines = [];
    let line = '';
    for (const w of words) {
      if (g.measureText(`${line} ${w}`).width > R * 1.5 && line) { lines.push(line); line = w; } else line = line ? `${line} ${w}` : w;
    }
    lines.push(line);
    lines.forEach((l, i) => g.fillText(l, 0, (i - (lines.length - 1) / 2) * 16));
  }
}
