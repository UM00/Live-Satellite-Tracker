// The sky chart's maths: the chart projection, the Sun's direction (vs Skyfield),
// and the fast "many satellites" sky positions (vs the one-at-a-time lookAngles).

import { describe, expect, it } from 'vitest';
import { skyColor, skyToChart } from '../src/ui/skyChart.js';
import { eciToEcef, lookAngles, makeObserver, sunLook, swarmInSky } from '../src/orbit/passes.js';
import { toSceneXYZ } from '../src/astro/frames.js';
import { gmst } from '../src/astro/sidereal.js';

const GREENWICH = makeObserver(51.4769, -0.0005, 0);

describe('skyToChart (held overhead: N up, E left)', () => {
  const R = 100;
  it('puts the zenith in the centre', () => {
    const p = skyToChart(123, 90, R);
    expect(Math.hypot(p.x, p.y)).toBeCloseTo(0, 9);
  });
  it('puts the northern horizon at the top', () => {
    const p = skyToChart(0, 0, R);
    expect(p.x).toBeCloseTo(0, 9); expect(p.y).toBeCloseTo(-R, 9);
  });
  it('puts east on the LEFT and west on the right', () => {
    expect(skyToChart(90, 0, R).x).toBeCloseTo(-R, 9);
    expect(skyToChart(270, 0, R).x).toBeCloseTo(R, 9);
  });
  it('puts 45 deg up halfway out', () => {
    const p = skyToChart(180, 45, R);
    expect(p.y).toBeCloseTo(R / 2, 9);
  });
});

describe('skyColor', () => {
  it('is darkest at night and brightest in the day', () => {
    const lum = (c) => c.match(/\d+/g).map(Number).reduce((a, b) => a + b);
    expect(lum(skyColor(30))).toBeGreaterThan(lum(skyColor(-3)));
    expect(lum(skyColor(-3))).toBeGreaterThan(lum(skyColor(-9)));
    expect(lum(skyColor(-9))).toBeGreaterThan(lum(skyColor(-30)));
  });
});

describe('sunLook vs Skyfield (Greenwich; Skyfield apparent position, no refraction)', () => {
  // Reference values from Skyfield + DE421, produced 2026-12-14.
  const cases = [
    ['2026-12-14T12:00:00Z', 181.276, 15.286],     // winter noon: low in the south
    ['2026-12-14T15:30:00Z', 227.906, 1.672],      // about to set in the south-west
    ['2026-06-21T04:00:00Z', 52.302, 1.241],       // midsummer sunrise: far round in the north-east
  ];
  for (const [when, az, el] of cases) {
    it(when, () => {
      const s = sunLook(GREENWICH, new Date(when));
      expect(Math.abs(s.az - az)).toBeLessThan(0.05);
      expect(Math.abs(s.el - el)).toBeLessThan(0.05);
    });
  }
});

describe('swarmInSky', () => {
  it('agrees with lookAngles for each satellite, and skips those below the horizon or with no position', () => {
    const date = new Date('2026-12-14T20:00:00Z');
    const g = gmst(date);
    // Three made-up positions in inertial km: one high over Europe-ish, one far below the horizon, one "decayed" (0,0,0).
    const eci = [{ x: 4200, y: -300, z: 5400 }, { x: -6800, y: 0, z: -800 }];
    const scene = new Float32Array([...toSceneXYZ(eci[0]), ...toSceneXYZ(eci[1]), 0, 0, 0]);
    const { azEl, index } = swarmInSky(scene, GREENWICH, g, -90);
    const expected = eci.map((p) => lookAngles(GREENWICH, eciToEcef(p, g)));
    expect(index).toEqual([0, 1]);                              // the (0,0,0) one is skipped
    expect(azEl[0]).toBeCloseTo(expected[0].az, 2);
    expect(azEl[1]).toBeCloseTo(expected[0].el, 2);
    expect(azEl[3]).toBeCloseTo(expected[1].el, 2);
    // With the normal horizon cut, only those above 0 deg remain.
    const above = swarmInSky(scene, GREENWICH, g, 0).index;
    expect(above).toEqual(expected.map((e, i) => (e.el >= 0 ? i : -1)).filter((i) => i >= 0));
  });
});
