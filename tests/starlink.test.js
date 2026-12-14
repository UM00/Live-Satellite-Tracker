import { describe, expect, it } from 'vitest';
import { meanAltitudeKm, shellOf } from '../src/orbit/starlink.js';

describe('meanAltitudeKm (Kepler\'s third law)', () => {
  it('gives the ISS ~418 km from 15.4986 orbits a day', () => {
    expect(meanAltitudeKm({ MEAN_MOTION: 15.49864811 })).toBeCloseTo(418, -1);
  });
  it('gives geostationary height (35,786 km) for 1.0027 orbits a day (one turn per sidereal day)', () => {
    expect(meanAltitudeKm({ MEAN_MOTION: 1.00273791 })).toBeCloseTo(35786, -1);
  });
});

describe('shellOf', () => {
  const at = (inc, km) => {
    // MEAN_MOTION for a given height: n = sqrt(GM / a^3), in orbits per day
    const a = 6378.137 + km;
    return { INCLINATION: inc, MEAN_MOTION: Math.sqrt(398600.4418 / a ** 3) * 86400 / (2 * Math.PI) };
  };
  it('sorts by tilt', () => {
    expect([at(53.05, 550), at(43, 560), at(70, 570), at(97.6, 560), at(36, 525)].map((r) => shellOf(r).key))
      .toEqual(['53', '43', '70', 'polar', 'other']);
  });
  it('puts anything below 350 km in "climbing or re-entering", whatever its tilt', () => {
    expect(shellOf(at(53, 300)).key).toBe('moving');
  });
});
