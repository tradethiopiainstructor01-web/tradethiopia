// Far mountains, drifting mist and birds: shared by the 3D login designs.
import * as THREE from 'three';
import { mix, seeded, smooth } from './kit';

const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

/** A wall of far mountains: steep cliffs with flat tops, as in the Simien. `place` gives x, y, z. */
export function farRange({ sky, radius, height, seed, strength, from = -Math.PI - 0.5, to = 0.5, steps = 420 }) {
  const rnd = seeded(seed); const pos = []; const up = []; const idx = [];
  // Flat-topped blocks of different heights, with narrow towers of rock between them.
  const blocks = []; let a = from; while (a < to) { const w = 0.05 + rnd() * 0.2; blocks.push([a, a + w, 0.42 + rnd() * 0.58]); a += w; }
  const top = (x) => {
    const k = Math.max(0, blocks.findIndex((b) => x < b[1])); const [b0, b1, h] = blocks[k]; const next = blocks[k + 1]?.[2] ?? h;
    const edge = smooth(0.72, 0.98, (x - b0) / (b1 - b0));
    return mix(h, next, edge) + Math.abs(Math.sin(x * 41 + seed)) * 0.05 + Math.abs(Math.sin(x * 113)) * 0.028 + (Math.sin(x * 23 + seed * 2) > 0.93 ? 0.09 : 0) - Math.abs(Math.sin(x * 9)) * 0.06;
  };
  for (let k = 0; k <= steps; k += 1) {
    const x = mix(from, to, k / steps); const h = top(x) * height * smooth(0, 0.3, k / steps) * smooth(1, 0.7, k / steps);
    [-60, h].forEach((y, j) => { pos.push(Math.cos(x) * radius, y, Math.sin(x) * radius); up.push(j ? h / height : 0); });
    if (k) { const q = (k - 1) * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('up', new THREE.Float32BufferAttribute(up, 1)); g.setIndex(idx);
  const { uTop, uLow, uSun, uNight } = sky.uniforms;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { uTop, uLow, uSun, uNight, uStrength: { value: strength } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'attribute float up; varying float vUp; varying vec3 vP; void main(){ vUp = up; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying float vUp; varying vec3 vP; uniform vec3 uTop, uLow, uSun; uniform float uNight, uStrength;
      void main(){
        float layer = 0.5 + 0.5 * sin(vP.y * 0.052 + sin(vP.x * 0.006) * 2.0); // rock in level bands
        vec3 rock = mix(uLow, uTop, 0.5 + 0.22 * vUp + 0.05 * layer) * mix(0.86, 0.72, uNight);
        rock += vec3(0.16, 0.08, 0.02) * max(dot(normalize(vec3(-vP.x, 300.0, -vP.z)), uSun), 0.0) * vUp * (1.0 - uNight);
        gl_FragColor = vec4(rock, uStrength * smoothstep(0.04, 0.5, vUp) * mix(1.0, 0.75, uNight));${OUT} }`,
  }));
  m.frustumCulled = false; m.renderOrder = 11.5; m.matrixAutoUpdate = false;
  return m;
}

/** Drifting mist: soft curtains standing between the hills. */
export function mistBand(shared, radius, height, { lift = 0, y = -4, from = Math.PI * 0.95, length = Math.PI * 1.1 } = {}) {
  const g = new THREE.CylinderGeometry(radius, radius * 1.05, height, 72, 1, true, from - Math.PI / 2, length).translate(0, y + height / 2, 0);
  const { uLow, uGlow, uSun, uNight, uClouds } = shared.sky.uniforms; const uMist = { value: 0 };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { uLow, uGlow, uSun, uNight, uClouds, uTime: shared.time, uMist, uLift: { value: lift } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; varying vec3 vP; uniform sampler2D uClouds; uniform vec3 uLow, uGlow, uSun; uniform float uNight, uTime, uMist, uLift;
      void main(){
        float n = texture2D(uClouds, vec2(vUv.x * 2.4 + uTime * 0.0016 + uLift, vUv.y * 0.35 + uLift)).r * 0.6 + texture2D(uClouds, vec2(vUv.x * 6.0 - uTime * 0.0024, vUv.y * 0.8 + uLift * 3.0)).r * 0.4;
        float a = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.12, vUv.y + (n - 0.5) * 0.9) * smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
        vec3 c = mix(uLow, vec3(1.0), 0.55 * (1.0 - uNight)) + uGlow * pow(max(dot(normalize(vP), uSun), 0.0), 3.0) * 0.3;
        gl_FragColor = vec4(c, a * uMist);${OUT} }`,
  }));
  m.frustumCulled = false; m.renderOrder = 13; m.matrixAutoUpdate = false; m.userData.mist = uMist;
  return m;
}

/** Birds: every one is flown by the graphics card. */
export function flock(shared, birds) {
  const pos = []; const home = []; const how = []; const size = []; const idx = [];
  birds.forEach(([x, y, z, radius, speed, phase, span, flap], k) => {
    [[0, 0.42], [0, -0.5], [-0.5, -0.06], [-1, -0.34], [0.5, -0.06], [1, -0.34]].forEach(([w, l]) => { pos.push(w, 0, l); home.push(x, y, z, radius); how.push(speed, phase, span, flap); size.push(k); });
    const b = k * 6; idx.push(b, b + 2, b + 1, b + 2, b + 3, b + 1, b, b + 1, b + 4, b + 4, b + 1, b + 5);
  });
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('home', new THREE.Float32BufferAttribute(home, 4)).setAttribute('how', new THREE.Float32BufferAttribute(how, 4)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { uTime: shared.time, uLow: shared.sky.uniforms.uLow }, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 home; attribute vec4 how; uniform float uTime;
      void main(){
        float a = uTime * how.x + how.y; float drift = sin(uTime * 0.13 + how.y * 3.0);
        vec3 c = home.xyz + vec3(cos(a) * home.w, sin(a * 1.7 + how.y) * 5.0 + drift * 4.0, sin(a) * home.w * 0.8);
        vec3 ahead = normalize(vec3(-sin(a), 0.0, cos(a) * 0.8)) * sign(how.x); vec3 side = vec3(ahead.z, 0.0, -ahead.x);
        float glide = smoothstep(-0.2, 0.5, sin(uTime * 0.7 + how.y * 5.0)); // flap a little, glide a little
        float beat = sin(uTime * how.w + how.y * 7.0 - abs(position.x) * 0.9) * mix(0.16, 1.0, glide);
        float w = abs(position.x); vec3 p = side * position.x * how.z * 0.5 * (1.0 - 0.18 * abs(beat) * w) + ahead * position.z * how.z * 0.5 + vec3(0.0, beat * w * w * how.z * 0.24 + w * how.z * 0.05, 0.0);
        p += vec3(0.0, position.x * how.z * 0.16 * sign(how.x), 0.0); // leaning into the turn
        gl_Position = projectionMatrix * viewMatrix * vec4(c + p, 1.0);
      }`,
    fragmentShader: `uniform vec3 uLow; void main(){ gl_FragColor = vec4(mix(vec3(0.05, 0.05, 0.055), uLow, 0.14), 1.0);${OUT} }`,
  }));
  m.frustumCulled = false;
  return m;
}
