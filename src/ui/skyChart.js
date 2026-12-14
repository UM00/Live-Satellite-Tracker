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

const DEG = Math.PI / 180;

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
   * @param {string} [sky.message]   shown instead (e.g. no location yet)
   */
  draw(sky) {
    const g = this.ctx, S = this.size, c = S / 2, R = S / 2 - 18;
    g.clearRect(0, 0, S, S);
    g.save();
    g.translate(c, c);

    // The sky disc, coloured by the Sun's height.
    g.beginPath(); g.arc(0, 0, R, 0, 2 * Math.PI);
    g.fillStyle = sky.message ? '#0b1120' : skyColor(sky.sun.el);
    g.fill();
    g.strokeStyle = 'rgba(160,185,220,0.55)'; g.lineWidth = 1.2; g.stroke();
    if (sky.message) { this.centreText(sky.message, R); g.restore(); return; }

    // Rings at 30 and 60 deg, the dashed "too low" ring at 10 deg, and N-S / E-W lines.
    g.strokeStyle = 'rgba(160,185,220,0.18)'; g.lineWidth = 1;
    for (const el of [30, 60]) { g.beginPath(); g.arc(0, 0, (R * (90 - el)) / 90, 0, 2 * Math.PI); g.stroke(); }
    g.beginPath(); g.moveTo(-R, 0); g.lineTo(R, 0); g.moveTo(0, -R); g.lineTo(0, R); g.stroke();
    g.setLineDash([3, 4]); g.strokeStyle = 'rgba(160,185,220,0.3)';
    g.beginPath(); g.arc(0, 0, (R * 80) / 90, 0, 2 * Math.PI); g.stroke();
    g.setLineDash([]);
    g.fillStyle = 'rgba(200,215,235,0.45)'; g.font = '9px system-ui, sans-serif'; g.textAlign = 'left';
    g.fillText('30°', 3, (-R * 60) / 90 - 2); g.fillText('60°', 3, (-R * 30) / 90 - 2);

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
    }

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
    }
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
