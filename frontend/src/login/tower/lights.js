// The light net on the tower's front (Tibeb patterns and the greeting) and the fireworks.
import * as THREE from 'three';
import { seeded, wall } from './kit';
import { TOP, TOWER } from './building';
import { greetingTexture, tibebTexture } from './textures';

const LED = 0.36; const LOW = 10; const TILE = LED * 24;

/** Small lights on a fine net in front of the glass, as on real towers. */
export function createLightNet(scene, shared) {
  const s0 = TOWER.front - 27; const s1 = TOWER.front + 27;
  const words = greetingTexture();
  const uniforms = {
    uTime: shared.time, uNight: shared.night, uWake: shared.wake, uTibeb: { value: tibebTexture() }, uWords: { value: words.texture }, uMid: { value: TOWER.front - 6 }, uHigh: { value: TOP - LOW }, uTile: { value: TILE }, uParty: { value: 0 },
  };
  const net = new THREE.Mesh(wall(TOWER, LOW, TOP - 0.4, { out: 2.75, s0, s1, metres: true }), new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vWall; void main(){ vWall = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vWall; uniform sampler2D uTibeb, uWords; uniform float uTime, uNight, uWake, uMid, uHigh, uTile, uParty;
      void main(){
        vec2 cell = vWall / ${LED}; vec2 w = fwidth(cell); vec2 led = (floor(cell) + 0.5) * ${LED};
        float x = led.x - uMid; float y = led.y;
        // Each light is a dot from near by; from far away they melt together.
        float dot_ = mix(smoothstep(0.46, 0.3, length(fract(cell) - 0.5)) * 1.25, 0.72, smoothstep(0.22, 0.55, max(w.x, w.y)));
        float turn = mod(uTime, 36.0);
        // Amharic, then English, then the whole front becomes cloth (only after dark).
        float cloth = uNight * smoothstep(24.0, 25.0, turn) * smoothstep(36.0, 35.0, turn); cloth = max(cloth, uParty * smoothstep(0.0, 0.4, uNight) * step(mod(uTime, 24.0), 9.0));
        float loom = (turn - 24.0) / 3.2 * uHigh; // woven from the bottom to the top
        float words = 1.0 - cloth; float second = smoothstep(11.6, 12.4, turn) * smoothstep(36.0, 35.4, turn);
        vec2 t = vec2(x / 34.0 + 0.5, (y - (uHigh - 47.0)) / 22.7);
        vec3 c = vec3(0.0); float a = 0.0;
        if (t.x > 0.0 && t.x < 1.0 && t.y > 0.0 && t.y < 1.0) {
          vec2 am = texture2D(uWords, vec2(t.x, 0.5 + t.y * 0.5)).rg; vec2 en = texture2D(uWords, vec2(t.x, t.y * 0.5)).rg; vec2 m = mix(am, en, second) * words;
          float swap = abs(second - 0.5) * 2.0; m *= mix(0.35, 1.0, swap);
          float shine = 1.0 + 0.5 * smoothstep(3.0, 0.0, abs(x + y * 0.4 - (mod(uTime, 6.0) * 26.0 - 50.0)));
          c = mix(vec3(0.02, 0.06, 0.14), mix(vec3(1.0, 0.86, 0.5), vec3(1.0, 0.72, 0.3), uNight) * shine * 1.15, m.r); a = max(m.r, m.g * mix(0.9, 0.6, uNight)); a /= max(dot_, 0.72);
        }
        float edgeX = abs(led.x - uMid - 6.0) - (26.9 - uTile); float side = step(0.0, edgeX); // a woven border down both edges
        float border = side * uNight * smoothstep(0.0, 0.02, uNight - 0.3); float whole = cloth * step(y, loom);
        float show = max(border, whole);
        if (show > 0.01) {
          vec2 p = vec2(edgeX / uTile, (y - uTime * 1.1) / uTile);
          vec3 thread = texture2D(uTibeb, p).rgb; float lit = max(thread.r, max(thread.g, thread.b));
          float wave = 0.78 + 0.22 * sin(y * 0.16 - uTime * 1.3 + x * 0.05); float edge = whole * smoothstep(3.5, 0.0, loom - y) * step(turn, 28.0);
          float k = max(lit * wave, 0.34) * show; c = mix(c, thread * 1.35 + vec3(1.0, 0.8, 0.45) * edge, clamp(k + edge, 0.0, 1.0)); a = max(a, max(k, edge * 0.8));
        }
        a *= dot_ * step(y, uWake * uHigh);
        if (a < 0.01) discard;
        gl_FragColor = vec4(c, min(a, 1.0));
        #include <colorspace_fragment>
      }`,
  }));
  net.renderOrder = 17; net.matrixAutoUpdate = false; scene.add(net);
  return { greet: (g) => words.write(g), setParty: (on) => { uniforms.uParty.value = on ? 1 : 0; } };
}

// 65 stars in every shell, each with six sparks trailing behind it
const SHELLS = 11; const SPARKS = 455;
/** Fireworks behind and around the tower, worked out by the graphics card from the time alone. */
export function createFireworks(scene, shared) {
  const rnd = seeded(8); const dir = []; const info = [];
  for (let s = 0; s < SHELLS; s += 1) for (let k = 0; k < SPARKS; k += 1) {
    const q = k % 65; const y = 1 - (2 * (q + 0.5)) / 65; const a = q * 2.39996; const r = Math.sqrt(1 - y * y); const v = 0.9 + ((q * 7) % 10) * 0.018;
    dir.push(Math.cos(a) * r * v, y * v, Math.sin(a) * r * v); info.push(s, rnd(), Math.floor(k / 65));
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(dir, 3)).setAttribute('info', new THREE.Float32BufferAttribute(info, 3));
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { uTime: shared.time, uNight: shared.night, uScale: shared.pixels }, transparent: true, depthWrite: false, premultipliedAlpha: true,
    vertexShader: `attribute vec3 info; uniform float uTime, uScale, uNight; varying vec4 vC;
      float h(float n){ return fract(sin(n * 91.345 + 4.7) * 47453.5453); }
      void main(){
        float every = 5.2 + h(info.x) * 2.4; float clock = uTime / every + h(info.x + 20.0); float id = info.x * 17.0 + floor(clock); float t = fract(clock) * every;
        float kind = h(id + 3.0);
        vec3 c = vec3(mix(-190.0, 250.0, h(id)), mix(112.0, 205.0, h(id + 1.0)), mix(-210.0, -45.0, h(id + 2.0)));
        vec3 colour = kind < 0.24 ? vec3(1.0, 0.7, 0.2) : kind < 0.44 ? vec3(0.25, 1.0, 0.42) : kind < 0.62 ? vec3(1.0, 0.25, 0.2) : kind < 0.8 ? vec3(1.0, 0.9, 0.68) : vec3(0.35, 0.62, 1.0);
        float rise = 1.15; vec3 p; float a; float big = 1.0;
        if (t < rise) { // the rocket going up, with its trail
          float q = max(0.0, t - info.y * 0.3) / rise; p = vec3(c.x + sin(q * 9.0 + id) * 1.2, c.y * (1.0 - (1.0 - q) * (1.0 - q)), c.z); a = (1.0 - info.y) * 0.5 * step(info.y * 0.3, t); colour = vec3(1.0, 0.72, 0.38); big = 0.7;
        } else {
          float s = max(0.0, t - rise - info.z * 0.05); float size = mix(38.0, 62.0, h(id + 5.0)); float spread = 1.0 - exp(-s * 2.3);
          vec3 d = position; if (kind > 0.62 && kind < 0.8) d = normalize(d) * vec3(1.0, 0.45, 1.0) * (mod(floor(position.y * 50.0), 2.0) > 0.5 ? 1.0 : 0.6); // a flatter double ring
          p = c + d * size * spread; p.y -= s * s * (kind < 0.24 ? 5.4 : 3.2);
          float life = kind < 0.24 ? 3.6 : 2.6; a = smoothstep(life, life * 0.35, s) * (0.72 + 0.28 * sin(uTime * 31.0 + info.y * 90.0) * step(0.8, s));
          colour = mix(vec3(1.0, 0.97, 0.9), colour, smoothstep(0.0, 0.45, s)); big = (1.0 + 2.2 * exp(-s * 7.0)) * (1.0 - 0.1 * info.z); a *= (1.0 - 0.14 * info.z) * mix(0.06, 1.0, smoothstep(0.0, 0.3, s));
        }
        vec4 m = modelViewMatrix * vec4(p, 1.0); gl_PointSize = clamp(uScale * 2.7 * big / -m.z, 2.0, 30.0); gl_Position = projectionMatrix * m; vC = vec4(colour, a);
      }`,
    fragmentShader: `varying vec4 vC; uniform float uNight;
      void main(){
        float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0 || vC.a < 0.01) discard;
        float core = smoothstep(0.5, 0.0, d); float a = vC.a * (core + 0.4 * (1.0 - d) * (1.0 - d));
        gl_FragColor = vec4((vC.rgb * vC.rgb * 1.2 + core * 0.16) * a * 1.7, a * mix(0.9, 0.05, uNight)); // solid sparks by day, pure light at night
        #include <colorspace_fragment>
      }`,
  }));
  points.frustumCulled = false; points.visible = false; points.renderOrder = 14; scene.add(points);
  return points;
}
