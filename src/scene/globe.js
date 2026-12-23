// globe.js - Earth, turned by its real rotation and lit by the real Sun.
//
// Layout of the objects:
//   group          at Earth's centre, never turns (the scene is the ECI frame)
//   ├── air        the glowing atmosphere shell: lit from the Sun's side, doesn't spin
//   └── spin       the globe, turned about the north pole by GMST each frame
//       ├── night  city lights, on the dark side only
//       ├── clouds a see-through shell just above the ground
//       └── (anything glued to the ground, e.g. the "You are here" marker)
//
// Why turning "spin" by GMST lines the map up with reality: Three.js's sphere
// puts the MIDDLE of the map picture (longitude 0) on its +x axis and
// longitude 90 E on -z. That's exactly ECEF mapped to scene axes (frames.js).
// GMST is the angle from the spring equinox (ECI +x) to Greenwich, measured
// eastward, so turning the globe by GMST about +y puts Greenwich where it
// really is right now.

import * as THREE from 'three';
import { atmosphere, loadTexture, nightLights } from './looks.js';

const SUN_DISTANCE = 1000;   // scene units; far enough that sunlight arrives parallel

export class Globe {
  constructor(scene, textureBase) {
    const sphere = new THREE.SphereGeometry(1, 128, 64);

    this.group = new THREE.Group();
    this.spin = new THREE.Mesh(sphere, new THREE.MeshLambertMaterial({ color: 0x2a4a7a }));
    this.group.add(this.spin);
    scene.add(this.group);

    // Sunlight: one parallel light from the Sun's direction, plus a faint fill so
    // the night side isn't pure black (the city lights still stand out).
    this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    this.sun.target = this.group;
    scene.add(this.sun, new THREE.AmbientLight(0x4060a0, 0.08));

    this.air = new THREE.Mesh(sphere, atmosphere());
    this.air.scale.setScalar(1.03);
    this.group.add(this.air);

    // Textures arrive in the background; until then the globe is plain blue.
    // The day map first, on its own, so it isn't sharing the connection; then
    // the night lights and clouds. WebP: about a third of the size of JPEG.
    // `ready` settles when the day map is on (or failed): the moment to start
    // the big downloads (main.js).
    const url = (name) => `${textureBase}${name}`;
    const day = loadTexture(url('2k_earth_daymap.webp')).then((tex) => {
      const m = this.spin.material;
      m.map = tex; m.color.set(0xffffff); m.needsUpdate = true;
    });
    this.ready = day.catch((err) => console.error('Could not load the map of Earth:', err));
    this.ready.then(() => this.loadExtras(sphere, url));
  }

  loadExtras(sphere, url) {
    loadTexture(url('2k_earth_nightmap.webp')).then((tex) => {
      this.night = new THREE.Mesh(sphere, nightLights(tex));
      this.night.scale.setScalar(1.001);
      this.spin.add(this.night);
    });
    loadTexture(url('2k_earth_clouds.webp'), false).then((tex) => {
      // White where the picture is bright, see-through where it is dark.
      const clouds = new THREE.Mesh(sphere, new THREE.MeshLambertMaterial({
        color: 0xffffff, alphaMap: tex, transparent: true, depthWrite: false, opacity: 0.85,
      }));
      clouds.scale.setScalar(1.006);
      this.spin.add(clouds);
    });
  }

  /**
   * Turn the globe and move the Sun for one moment.
   * @param {number} gmstRad      Greenwich Mean Sidereal Time (sidereal.js)
   * @param {THREE.Vector3} sunDir unit vector toward the Sun, in SCENE axes
   */
  update(gmstRad, sunDir) {
    this.spin.rotation.y = gmstRad;
    this.sun.position.copy(sunDir).multiplyScalar(SUN_DISTANCE);
    const sunPos = this.sun.position;
    this.air.material.uniforms.sunPos.value.copy(sunPos);
    if (this.night) this.night.material.uniforms.sunPos.value.copy(sunPos);
  }

  /** Glue an object to the ground at a scene-axes ECEF position (it then turns with Earth). */
  attachToGround(object, position) {
    object.position.copy(position);
    this.spin.add(object);
  }
}
