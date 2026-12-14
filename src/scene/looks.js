// looks.js - Earth's night lights and its glowing air.
//
// Taken from the Solar System Simulator (web/looks.js), unchanged apart from
// dropping the parts this project doesn't need (Saturn's rings, the Sun's glow).
//
// SHADERS IN ONE PARAGRAPH: a shader is a tiny program the graphics card runs
// for every corner (vertex shader) and every pixel (fragment shader) of a
// shape, all in parallel. Three.js writes them for ordinary materials; these
// two effects need our own, written in GLSL (the graphics card's language).

import * as THREE from 'three';

const loader = new THREE.TextureLoader();

/** Load a picture as a texture. colour = true for pictures of colours (as opposed to masks). */
export function loadTexture(url, colour = true, anisotropy = 8) {
  return new Promise((resolve, reject) => {
    loader.load(url, (tex) => {
      if (colour) tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = anisotropy;   // keeps the map sharp when seen at a slant, near the globe's edge
      resolve(tex);
    }, undefined, reject);
  });
}

// City lights only on the NIGHT side. For each pixel: how much is it facing
// the Sun (dot product of the surface direction and the Sun's direction)?
// Facing away -> show the lights; facing the Sun -> hide them, with a soft
// band at dusk (smoothstep). Added on top of the planet (additive blending),
// so black parts of the picture change nothing.
export function nightLights(texture) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: texture }, sunPos: { value: new THREE.Vector3() } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vNormal; varying vec3 vWorld;
      void main() {
        vUv = uv;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform vec3 sunPos;
      varying vec2 vUv; varying vec3 vNormal; varying vec3 vWorld;
      void main() {
        float day = dot(normalize(vNormal), normalize(sunPos - vWorld));
        float night = smoothstep(0.08, -0.12, day);          // 1 on the night side, 0 in daylight
        vec3 lights = texture2D(map, vUv).rgb;
        gl_FragColor = vec4(lights * night * 1.4, 1.0);
        #include <colorspace_fragment>
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

// Seen from space, Earth's atmosphere is a thin blue glow, brightest at the
// EDGE of the disc, where we look through the most air (a long slanting
// path). That edge-brightening is the "Fresnel" trick: the more a surface
// faces sideways to us, the brighter. Only the sunlit side glows.
export function atmosphere(color = new THREE.Color(0.35, 0.6, 1.0)) {
  return new THREE.ShaderMaterial({
    uniforms: { sunPos: { value: new THREE.Vector3() }, glow: { value: color } },
    vertexShader: /* glsl */ `
      varying vec3 vNormal; varying vec3 vWorld;
      void main() {
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 sunPos; uniform vec3 glow;
      varying vec3 vNormal; varying vec3 vWorld;
      void main() {
        vec3 n = normalize(vNormal);
        vec3 toEye = normalize(cameraPosition - vWorld);
        float edge = pow(1.0 - max(dot(n, toEye), 0.0), 3.0);    // 0 facing us, 1 at the rim
        float lit = smoothstep(-0.25, 0.35, dot(n, normalize(sunPos - vWorld)));
        gl_FragColor = vec4(glow * edge * lit * 1.3, 1.0);
        #include <colorspace_fragment>
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}
