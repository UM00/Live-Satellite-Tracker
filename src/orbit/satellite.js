// satellite.js (ours) - one satellite: its orbit data, and where it is at any moment.
//
// SGP4 IN ONE PARAGRAPH: the Solar System Simulator moved planets by stepping
// Newton's gravity forward in small time steps. SGP4 works differently: it's
// a FORMULA. Give it the orbital elements and a time, and it returns the
// position directly, with no steps in between. The elements are "mean"
// elements: a perfect ellipse that SGP4 then bends with the main real-world
// effects for a low satellite: Earth's bulging equator (which swings the
// orbit's plane around, about 5 degrees a day for the ISS) and air drag
// (BSTAR, which makes it sink and speed up). Accuracy is about 1 km at the
// epoch, growing by a few km a day, so fresh data matters.
//
// The maths itself comes from the satellite.js library, a port of the
// reference code by Vallado et al. ("Revisiting Spacetrack Report #3", 2006).

import { eciToGeodetic, json2satrec, propagate } from 'satellite.js';

const RAD = 180 / Math.PI;

export class Satellite {
  /** @param {object} omm one record from CelesTrak's JSON (celestrak.js) */
  constructor(omm) {
    this.omm = omm;
    this.name = omm.OBJECT_NAME;
    this.id = omm.NORAD_CAT_ID;
    this.satrec = json2satrec(omm);
    // CelesTrak's EPOCH has no time zone, but it is UTC.
    this.epoch = new Date(`${omm.EPOCH}Z`);
    // satrec.no: mean motion in radians per minute -> one orbit takes 2*pi / no minutes.
    this.periodMinutes = (2 * Math.PI) / this.satrec.no;
  }

  /**
   * Position and velocity in the inertial TEME frame (km, km/s), or null if
   * SGP4 can't give one (e.g. the orbit has decayed by that date).
   */
  stateAt(date) {
    const pv = propagate(this.satrec, date);
    if (!pv || !pv.position || Number.isNaN(pv.position.x)) return null;
    return pv;
  }

  /**
   * The point on the ground straight below, and the height above it.
   * @param {Date} date
   * @param {number} gmstRad  how far Earth has turned (sidereal.js)
   * @returns {{lat:number, lon:number, altKm:number, speedKmS:number} | null}  degrees, + north / + east
   */
  subpoint(date, gmstRad) {
    const pv = this.stateAt(date);
    if (!pv) return null;
    const g = eciToGeodetic(pv.position, gmstRad);
    const v = pv.velocity;
    return {
      lat: g.latitude * RAD,
      lon: ((g.longitude * RAD + 540) % 360) - 180,
      altKm: g.height,
      speedKmS: Math.hypot(v.x, v.y, v.z),
    };
  }

  /**
   * The orbit's lowest and highest points above Earth (km), from the mean
   * elements: size a from the mean motion (Kepler's third law), then
   * perigee = a(1 - e) and apogee = a(1 + e), minus Earth's radius.
   */
  orbitShape() {
    const n = (2 * Math.PI) / (this.periodMinutes * 60);                 // rad/s
    const a = Math.cbrt(398600.4418 / (n * n));
    const e = this.omm.ECCENTRICITY;
    return { perigeeKm: a * (1 - e) - 6378.137, apogeeKm: a * (1 + e) - 6378.137, inclination: this.omm.INCLINATION };
  }

  /** How old the orbit data is at this moment, in hours (negative = data from the future). */
  dataAgeHours(date) {
    return (date - this.epoch) / 3600000;
  }
}
