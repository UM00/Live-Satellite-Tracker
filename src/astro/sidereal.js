// sidereal.js - how far Earth has turned.
//
// Ported from the Solar System Simulator (web_view.sidereal_angle).
//
// Greenwich Mean Sidereal Time (GMST) as an angle: the angle from the
// spring-equinox direction (the x axis of the space frame that SGP4 uses) to
// the Greenwich meridian, measured eastward around Earth's axis. The standard
// formula (Meeus, Astronomical Algorithms, eq. 12.4):
//
//     GMST = 280.46061837 deg + 360.98564736629 deg x (days since 2000-01-01 12:00 UT)
//
// 360.9856 deg a day, not 360: in one day Earth also moves about 1 deg along its
// orbit, so it turns 360.9856 deg relative to the STARS for every 360 deg
// relative to the Sun. A sidereal day is 23 h 56 min 4 s.
//
// Strictly the formula wants UT1 (time by Earth's actual rotation). We pass
// UTC, which is kept within 0.9 s of UT1, so the error is at most 0.004 deg:
// about 400 m at the equator. That's too small to see on the globe.

const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);   // 2000-01-01 12:00 UT, the "J2000" epoch
const MS_PER_DAY = 86400000;
const DEG = Math.PI / 180;

/** Days (with fraction) since the J2000 epoch. */
export function daysSinceJ2000(date) {
  return (date.getTime() - J2000_MS) / MS_PER_DAY;
}

/** Greenwich Mean Sidereal Time in radians, 0 to 2*pi. */
export function gmst(date) {
  const deg = (280.46061837 + 360.98564736629 * daysSinceJ2000(date)) % 360;
  return (deg < 0 ? deg + 360 : deg) * DEG;
}
