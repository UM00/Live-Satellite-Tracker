// frames.js - the coordinate frames, and how to get from one to another.
//
// Three frames matter in this project:
//
//   ECI / TEME  "Earth-centred inertial". Axes fixed against the stars:
//               x -> spring equinox, z -> north pole. SGP4 gives satellite
//               positions here. Earth turns INSIDE this frame.
//   ECEF        "Earth-centred, Earth-fixed". Axes glued to the ground:
//               x -> latitude 0, longitude 0 (off the coast of Africa),
//               y -> latitude 0, longitude 90 E (Indian Ocean),
//               z -> north pole. Your house is at a fixed point here.
//   Scene       Three.js's axes: y is UP. We map  (x, y, z) -> (x, z, -y),
//               a proper rotation (not a mirror), so east stays east.
//
// ECI and ECEF share the z axis and differ by one turn about it: the
// sidereal angle (sidereal.js). The scene is drawn in ECI, and the Earth mesh
// is turned by GMST, so everything glued to the mesh is in ECEF for free.
//
// Units: kilometres in the physics, Earth radii in the scene.

/** WGS84 equatorial radius (km): 1 scene unit. */
export const EARTH_RADIUS_KM = 6378.137;
/** WGS84 flattening: Earth is squashed, the poles are 21 km closer to the centre. */
export const EARTH_FLATTENING = 1 / 298.257223563;

/** Astronomy axes (z up, km) -> scene axes (y up, Earth radii). Works for ECI and ECEF alike. */
export function toSceneXYZ(v) {
  return [v.x / EARTH_RADIUS_KM, v.z / EARTH_RADIUS_KM, -v.y / EARTH_RADIUS_KM];
}

/**
 * A place on the ground -> its position in ECEF (km).
 *
 * @param {number} latDeg     latitude in degrees, + north (what a GPS or the browser reports)
 * @param {number} lonDeg     longitude in degrees, + east
 * @param {number} heightKm   height above sea level in km (0 is fine)
 * @returns {{x:number, y:number, z:number} | null}  null = not written yet
 *
 * Used to put the "You are here" marker on the globe, and later to work out
 * where in YOUR sky a satellite is (the vector from you to it).
 */
export function latLonToEcef(latDeg, lonDeg, heightKm = 0) {
  // WGS84, the ellipsoid GPS uses, so the latitude the browser reports means exactly this.
  // e2 (eccentricity squared): how far from a circle a slice through the poles is.
  // N (prime vertical radius): distance from the ground to the polar axis, measured
  // along the local "straight up". It grows toward the poles, where Earth is flatter.
  const lat = latDeg * Math.PI / 180, lon = lonDeg * Math.PI / 180;
  const e2 = EARTH_FLATTENING * (2 - EARTH_FLATTENING);
  const sinLat = Math.sin(lat), cosLat = Math.cos(lat);
  const N = EARTH_RADIUS_KM / Math.sqrt(1 - e2 * sinLat * sinLat);
  return {
    x: (N + heightKm) * cosLat * Math.cos(lon),
    y: (N + heightKm) * cosLat * Math.sin(lon),
    z: (N * (1 - e2) + heightKm) * sinLat,   // (1 - e2): the poles sit 21 km closer to the centre
  };
}
