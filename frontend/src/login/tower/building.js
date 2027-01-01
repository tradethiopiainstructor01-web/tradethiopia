// Trade Ethiopia Tower, modelled from the architects' drawings: 30 floors with white wave
// edges, the ribbed back wall, the podium with its big screen and roof garden, and the plaza.
import * as THREE from 'three';
import { Kit, letters, lid, mix, roundedPath, seeded, smooth, sweep, wall } from './kit';
import * as tex from './textures';
import { mirrorsSky } from './sky';

const WHITE = '#e6e3dc'; const NAVY = '#0b2545'; const GOLD = '#d9a025';
const FLOOR = 3.2; const BASE = 9; const FLOORS = 29;
export const TOP = BASE + FLOORS * FLOOR; // the roof, about 102 m
export const TOWER = roundedPath(16, 0, 34, 30, { fl: 11, fr: 11, br: 3, bl: 3 });
export const PODIUM = roundedPath(-26, 4, 42, 40, { fl: 9, fr: 6, br: 1, bl: 4 });
const PODIUM_TOP = 27;

/** Glass you can look into: every window shows its own room, with lights on at night. */
function glassMaterial(shared, { room = [4.2, FLOOR, 5], lit = 0.5, warm = 1, tint = '#2c4562', people = null } = {}) {
  return mirrorsSky(new THREE.MeshLambertMaterial({ color: tint }), shared.sky, 0.42, (s) => {
    Object.assign(s.uniforms, { uNight: shared.night, uRoom: { value: new THREE.Vector3(...room) }, uLit: { value: lit }, uWarm: { value: warm } });
    // The tower itself: windows light up floor by floor, and the golden ones are colleagues online.
    if (people) { Object.assign(s.uniforms, { uWake: shared.wake, uTime: shared.time, uWho: { value: people }, uKnown: shared.known }); s.defines = { ...s.defines, PEOPLE: 1 }; }
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 tangentDir; varying vec2 vWall; varying vec3 vRay;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWall = uv; vec3 toWall = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;
        vRay = vec3(dot(toWall, tangentDir), toWall.y, -dot(toWall, normal));`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vWall; varying vec3 vRay; uniform float uNight, uLit, uWarm; uniform vec3 uRoom;
      #ifdef PEOPLE
      uniform sampler2D uWho; uniform float uWake, uKnown, uTime;
      #endif
      float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 cell = vWall / uRoom.xy; vec2 id = floor(cell); vec2 f = fract(cell);
        vec2 w = fwidth(cell);
        float bar = 1.0 - smoothstep(0.018, 0.018 + w.x, min(fract(cell.x * 2.0), 1.0 - fract(cell.x * 2.0)) * 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.06, 0.08), bar * 0.85);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 ray = normalize(vRay); ray.z = max(ray.z, 0.05);
        vec3 p0 = vec3(f * uRoom.xy, 0.0);
        vec3 far = vec3(ray.x > 0.0 ? uRoom.x : 0.0, ray.y > 0.0 ? uRoom.y : 0.0, uRoom.z);
        vec3 t3 = (far - p0) / (abs(ray) + 1e-4) * sign(ray + 1e-6);
        float t = min(t3.x, min(t3.y, t3.z));
        vec3 hit = p0 + ray * t; vec3 q = hit / uRoom;
        float r1 = h21(id); float r2 = h21(id + 17.3);
        vec3 wallCol = mix(vec3(1.0, 0.71, 0.4), vec3(0.62, 0.74, 0.92), step(0.78, r2) * (1.0 - uWarm * 0.6));
        vec3 rc;
        if (t == t3.y) rc = ray.y > 0.0 ? wallCol * 0.75 + vec3(1.0, 0.9, 0.7) * smoothstep(0.16, 0.1, abs(fract(q.z * 2.0) - 0.5)) * smoothstep(0.34, 0.3, abs(q.x - 0.5)) * 1.6 : vec3(0.36, 0.25, 0.16);
        else if (t == t3.z) { rc = wallCol * (0.55 + 0.4 * q.y); rc *= 1.0 - 0.6 * step(q.y, 0.34) * step(0.18, fract(q.x * 3.0 + r1)); rc = mix(rc, vec3(0.05, 0.14, 0.27), step(0.45, q.y) * step(q.y, 0.78) * step(abs(q.x - 0.3 - r2 * 0.4), 0.13)); }
        else rc = wallCol * (0.42 + 0.25 * q.y);
        rc *= 1.0 - 0.45 * q.z;
        float on = step(1.0 - uLit, r1) * (0.65 + 0.5 * r2);
        float seen = 1.0 - pow(1.0 - clamp(ray.z, 0.0, 1.0), 2.0);
        float glow = mix(0.1 + 0.1 * uWarm, on * 1.5 + 0.02, uNight);
        #ifdef PEOPLE
          float who = texture2D(uWho, (id + 0.5) / 32.0).r;
          glow = mix(0.1 + 0.1 * uWarm, on * mix(1.5, 0.5, uKnown) + 0.02, uNight);
          if (who > 0.5) {
            rc = vec3(1.0, 0.66, 0.24) * (0.75 + 0.35 * q.y) * (t == t3.z ? 1.0 : 0.8);
            // Somebody at their desk, moving a little
            vec2 b = vec2((q.x - 0.5 - 0.02 * sin(uTime * 0.6 + r1 * 40.0)) * uRoom.x, q.y * uRoom.y);
            float body = max(smoothstep(0.27, 0.24, length(b - vec2(0.0, 1.62))), smoothstep(0.52, 0.48, length((b - vec2(0.0, 0.78)) * vec2(1.0, 0.72))));
            if (t == t3.z) rc *= 1.0 - 0.86 * max(body, step(b.y, 0.72) * step(abs(b.x), 1.2));
            glow = mix(0.85, 2.3, uNight);
          }
          glow *= mix(1.0, step(vWall.y, uWake * 100.0), uNight);
        #endif
        totalEmissiveRadiance += rc * seen * (1.0 - bar) * glow;`);
  }, people ? 'tower' : 'glass');
}

export async function createBuilding(scene, shared, logo) {
  const white = new Kit(); const matte = new Kit(); const gold = new Kit(); const shine = new Kit(); const lamps = new Kit(); const edges = new Kit();
  const add = (o) => { scene.add(o); return o; };
  const glassMesh = (geos, options) => { const k = geos; k.material = glassMaterial(shared, options); k.receiveShadow = true; return add(k); };

  // --- The tower ---------------------------------------------------------------
  // Which windows belong to colleagues online: rooms on the front, clear of the lattice.
  const who = new THREE.DataTexture(new Uint8Array(32 * 32 * 4), 32, 32); who.magFilter = who.minFilter = THREE.NearestFilter; who.needsUpdate = true;
  const rooms = []; for (let f = 2; f < 28; f += 1) if (f !== 4 && (f < 14 || f > 21)) for (let k = Math.ceil((TOWER.front - 26) / 4.2); k < Math.floor((TOWER.front + 26) / 4.2); k += 1) rooms.push(f * 32 + k);
  const pick = seeded(12); for (let k = rooms.length - 1; k > 0; k -= 1) { const j = Math.floor(pick() * (k + 1)); [rooms[k], rooms[j]] = [rooms[j], rooms[k]]; }
  const g1 = glassMesh(new THREE.Mesh(wall(TOWER, BASE, TOP + 7, { metres: true })), { lit: 0.5, warm: 0.6, people: who });
  g1.castShadow = true;
  const frontRight = TOWER.front + 12;
  for (let f = 0; f <= FLOORS; f += 1) {
    const y = BASE + f * FLOOR; const last = f === FLOORS;
    const wave = 0.5 + 0.5 * Math.sin(f * 0.62);
    white.add(sweep(TOWER, (p) => {
      const o = 1.15 + 1.25 * wave * Math.exp(-(((p.s - frontRight) / 13) ** 2)) + 0.5 * (1 - wave) * Math.exp(-(((p.s - TOWER.front + 15) / 12) ** 2));
      const h = last ? 1.5 : 0.95;
      return [[-0.4, y - 0.15], [o - 0.5, y - 0.15], [o, y + 0.12], [o + 0.04, y + h * 0.5], [o - 0.12, y + h], [-0.4, y + h + 0.08]];
    }), WHITE);
  }
  // Warm light lines under every floor edge, switched on at dusk
  for (let f = 0; f <= FLOORS; f += 1) edges.add(sweep(TOWER, [[1.02, BASE + f * FLOOR - 0.2], [0.35, BASE + f * FLOOR - 0.17]]), '#ffc27a');
  const towerLines = edges.i.length; // floor after floor, so they can be switched on one by one
  [8.55, 14.15, 19.15, 23.55].forEach((y) => edges.add(sweep(PODIUM, [[1.2, y], [0.3, y + 0.03]]), '#ffc27a'));
  await shared.breathe();
  // Lattice on the lower floors
  const latticeMat = new THREE.MeshLambertMaterial({ map: tex.latticeTexture(6), alphaTest: 0.5, side: THREE.DoubleSide, color: WHITE });
  const lattice = (path, y, h, out, s0, s1, reps) => {
    const mat = latticeMat.clone(); mat.map = latticeMat.map.clone(); mat.map.repeat.set(reps, 1);
    [0, 0.35].forEach((d) => { const m = new THREE.Mesh(wall(path, y, y + h, { out: out - d, s0, s1 }), mat); m.castShadow = !d; add(m); });
  };
  const a0 = TOWER.front - 24; const a1 = TOWER.front + 27;
  lattice(TOWER, BASE + FLOOR + 0.9, FLOOR - 0.95, 1.2, a0, a1, 4);
  lattice(TOWER, BASE + 4 * FLOOR + 0.9, FLOOR - 0.95, 1.2, a0, a1, 4);

  // Crown, helipad and roof fin
  matte.add(lid(TOWER, TOP + 1.4, -0.3), '#8d9095');
  white.add(sweep(TOWER, [[-0.3, TOP + 6.6], [0.35, TOP + 6.6], [0.45, TOP + 7.3], [-0.3, TOP + 7.4]]), WHITE);
  matte.cyl(18, TOP + 1.4, 3, 8.4, 4.4, '#7c8087', 8.4);
  const pad = add(new THREE.Mesh(new THREE.CircleGeometry(8.6, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex.helipadTexture() })));
  pad.position.set(18, TOP + 5.86, 3);
  gold.add(new THREE.TorusGeometry(8.7, 0.22, 6, 48).rotateX(Math.PI / 2), GOLD, { x: 18, y: TOP + 5.8, z: 3 });
  for (let k = 0; k < 12; k += 1) { const a = (k / 12) * 6.283; lamps.add(new THREE.SphereGeometry(0.24, 6, 5), '#ffd98a', { x: 18 + Math.cos(a) * 8.7, y: TOP + 6.1, z: 3 + Math.sin(a) * 8.7 }); }

  // Ribbed back wall
  const wallTop = TOP + 12;
  white.box(16, 0, -14.6, 38, wallTop, 7, '#d6cfc2');
  for (let k = 0; k < 40; k += 1) white.box(-2.6 + k * 0.955, BASE, -18.3, 0.34, wallTop - BASE + 0.6, 0.7, '#ece7dc');
  for (let k = 0; k < 8; k += 1) [-3.2, 35.2].forEach((x) => white.box(x, BASE, -17.6 + k * 0.92, 0.6, wallTop - BASE + 0.6, 0.34, '#ece7dc'));
  const sign = add(new THREE.Mesh(new THREE.PlaneGeometry(7, 10.5), new THREE.MeshLambertMaterial({ map: tex.signTexture(logo), emissive: '#ffffff', emissiveMap: null, emissiveIntensity: 0 })));
  sign.position.set(-3.62, wallTop - 9, -14.4); sign.rotation.y = -Math.PI / 2;
  sign.material.emissiveMap = sign.material.map;

  letters(lamps, 'TRADE ETHIOPIA', 3.2, '#ffffff', (o) => {
    const p = TOWER.at(TOWER.front + o * 1.12 - 5); const out = 1.05;
    return { x: p.x + p.nx * out, z: p.z + p.nz * out, y: TOP + 2.5, ry: Math.atan2(p.nx, p.nz) };
  });

  await shared.breathe();
  // --- Ground floor lobby --------------------------------------------------------
  const lobbyGlass = add(new THREE.Mesh(wall(TOWER, 0.2, BASE, { out: -0.6, s0: TOWER.front - 26, s1: TOWER.front + 26 }), mirrorsSky(new THREE.MeshLambertMaterial({ color: '#a9c4da', transparent: true, opacity: 0.22, depthWrite: false }), shared.sky, 0.3)));
  lobbyGlass.renderOrder = 20;
  const inside = new Kit(); // painted with its own light, so it is always bright and warm
  inside.add(lid(TOWER, 0.24, -0.7), '#cfc3ad');
  inside.add(lid(TOWER, BASE - 0.4, -0.7), '#dcc7a2');
  inside.box(16, 0.2, -8.6, 32, BASE - 0.6, 0.3, '#7a5836');
  for (let k = 0; k < 12; k += 1) inside.box(3.4 + k * 0.62, 0.3, -8.3, 0.24, BASE - 0.8, 0.3, k % 2 ? '#8f6a41' : '#6b4b2c');
  for (let k = 0; k < 12; k += 1) inside.box(21.8 + k * 0.62, 0.3, -8.3, 0.24, BASE - 0.8, 0.3, k % 2 ? '#8f6a41' : '#6b4b2c');
  inside.box(16, 0.26, 2.4, 8.4, 0.03, 9, '#16355f');
  inside.box(16, 0.3, -4.2, 9, 1.25, 1.5, '#0d2a50'); inside.box(16, 1.55, -4.2, 9.5, 0.12, 1.9, '#e9b84a'); inside.box(16, 0.3, -3.42, 9.1, 0.1, 0.06, '#ffd98a');
  for (const x of [-0, 32]) for (let k = 0; k < 3; k += 1) inside.cyl(x === 0 ? 3.2 : 28.8, 0.2, -4 + k * 6.4, 0.55, BASE - 0.6, '#e7dccb');
  for (const [x, z] of [[9, -7], [23, -7], [6, 5], [26, 5]]) {
    inside.cyl(x, 0.25, z, 0.6, 0.9, '#efe6d6', 0.7);
    for (let k = 0; k < 9; k += 1) inside.add(new THREE.ConeGeometry(0.2, 2.2, 4), k % 2 ? '#4e7a3a' : '#3b6330', { x: x + Math.sin(k * 0.7) * 0.4, y: 2.1, z: z + Math.cos(k * 0.7) * 0.4, rx: Math.cos(k * 0.7) * 0.5, rz: -Math.sin(k * 0.7) * 0.5 });
  }
  for (const [x, z] of [[7.5, 1], [24.5, 1]]) { inside.box(x, 0.3, z, 3.4, 0.5, 1.2, '#18406f'); inside.box(x, 0.8, z - 0.5, 3.4, 0.6, 0.25, '#1d4a80'); inside.box(x, 0.3, z + 2, 1.5, 0.45, 0.9, '#d9a84a'); }
  [[16, 0, 3.4, 6.6], [14.6, 0.6, 2.2, 5.9], [17.8, -0.5, 1.6, 5.3]].forEach(([x, z, r, y]) => {
    inside.add(new THREE.TorusGeometry(r, 0.1, 6, 44).rotateX(Math.PI / 2), '#fff1c9', { x, y, z: z + 1 });
    for (let k = 0; k < 3; k += 1) { const a = k * 2.09; inside.box(x + Math.cos(a) * r, y, z + 1 + Math.sin(a) * r, 0.02, BASE - 0.5 - y, 0.02, '#c9a25a'); }
  });
  for (let k = 0; k < 5; k += 1) for (let j = 0; j < 3; j += 1) inside.box(6 + k * 5, BASE - 0.46, -4 + j * 6, 2.6, 0.03, 0.25, '#fff6dc');
  const insideMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  add(inside.mesh(insideMat));
  const flatImage = (map, w, h, x, y, z) => { const m = add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map }))); m.position.set(x, y, z); return m; };
  const interior = [flatImage(tex.marbleTexture(logo), 11, 7.4, 16, 4.3, -8.1)];
  const banner = tex.bannerTexture(logo);
  interior.push(flatImage(banner, 2, 5, 9, 4, -7.9), flatImage(banner, 2, 5, 23, 4, -7.9));

  await shared.breathe();
  // --- The podium -----------------------------------------------------------------
  glassMesh(new THREE.Mesh(wall(PODIUM, 0.2, 9, { out: -2.2, metres: true })), { room: [5, 4.4, 8], lit: 0.92, warm: 1, tint: '#2f3944' });
  const g2 = glassMesh(new THREE.Mesh(wall(PODIUM, 9, 25, { metres: true })), { room: [4.6, 5, 6], lit: 0.7, warm: 1 }); g2.castShadow = true;
  for (let s = 6; s < PODIUM.length; s += 9.5) { const p = PODIUM.at(s); matte.cyl(p.x - p.nx * 0.6, 0, p.z - p.nz * 0.6, 0.5, 9, '#23262b'); }
  const band = (y, h, o) => white.add(sweep(PODIUM, [[-2.4, y], [o - 0.6, y], [o, y + 0.35], [o + 0.05, y + h * 0.6], [o - 0.2, y + h], [-0.3, y + h + 0.05]]), WHITE);
  band(8.6, 1.3, 1.6); band(19.2, 1.2, 1.7); band(23.6, 3.2, 1.5); band(14.2, 0.8, 1.1);
  lattice(PODIUM, 20.3, 3.4, 1.35, 0.5, PODIUM.length - 0.5, 9);
  matte.add(lid(PODIUM, PODIUM_TOP - 1, -0.2), '#d8d5cd');
  // The big screen wraps the front corner
  const screenCanvas = document.createElement('canvas'); screenCanvas.width = 1024; screenCanvas.height = 256;
  const screenMap = tex.toTexture(screenCanvas, { aniso: 8 });
  const screenMat = new THREE.MeshBasicMaterial({ map: screenMap });
  const s0 = PODIUM.front - 20.5; const s1 = PODIUM.front + 17.5;
  add(new THREE.Mesh(wall(PODIUM, 9.9, 19.3, { out: 2, s0, s1 }), screenMat));
  matte.add(sweep(PODIUM, [[0, 9.6], [2.1, 9.6], [2.15, 9.9], [1.9, 9.9]], { s0, s1 }), '#15171c');
  matte.add(sweep(PODIUM, [[1.9, 19.25], [2.15, 19.25], [2.1, 19.6], [0, 19.6]], { s0, s1 }), '#15171c');

  // Link between podium and tower
  for (let k = 0; k < 4; k += 1) { matte.box(-3, 9 + k * 4.2, -1, 10, 3.6, 12, '#6d8298'); white.box(-3, 12.6 + k * 4.2, -1, 10, 0.7, 14, WHITE); }

  // Roof garden: solar panels, pool, terrace, planters
  const deck = PODIUM_TOP - 1;
  for (let r = 0; r < 6; r += 1) for (let q = 0; q < 2; q += 1) {
    shine.add(new THREE.BoxGeometry(7.4, 0.12, 2.6), '#1b3a78', { x: -39 + q * 8.2, y: deck + 0.9, z: -9 + r * 4.2, rx: 0.3 });
    matte.box(-39 + q * 8.2, deck, -9.8 + r * 4.2, 0.2, 0.9, 0.2, '#888'); 
  }
  matte.box(-15.5, deck, 3, 17, 0.3, 28, '#a77f56');
  white.box(-15.5, deck, 5, 10.4, 0.55, 18.4, '#fbfaf5');
  const water = new Kit(); water.flat(-15.5, deck + 0.6, 5, 9.4, 17.4, '#2aa3cf');
  matte.box(-26, deck, 21.3, 26, 0.9, 1.8, '#e9e5da'); matte.box(-26, deck + 0.7, 21.3, 25.4, 0.5, 1.4, '#587d3c');
  matte.box(-45, deck, 4, 1.8, 0.9, 26, '#e9e5da'); matte.box(-45, deck + 0.7, 4, 1.4, 0.5, 25.4, '#587d3c');
  for (const [x, z] of [[-22.4, 1], [-22.4, 9], [-8.2, 1], [-8.2, 9]]) {
    matte.cyl(x, deck, z, 0.07, 2.7, '#cfcfcf'); matte.add(new THREE.ConeGeometry(1.9, 0.8, 8), '#fbf7ec', { x, y: deck + 2.9, z });
    matte.box(x, deck + 0.3, z + 2.2, 0.8, 0.35, 2, '#f7f3e8');
  }

  await shared.breathe();
  // --- Canopy with its curved legs -----------------------------------------------
  const roof = new THREE.Shape();
  roof.moveTo(-17, 9.9); roof.lineTo(36.5, 9.9); roof.quadraticCurveTo(39, 9.8, 38.6, 8.4);
  roof.lineTo(38.2, 0); roof.lineTo(34.6, 0); roof.bezierCurveTo(33.5, 4.4, 29, 7.4, 22, 7.6);
  roof.lineTo(4, 7.6); roof.bezierCurveTo(-3, 7.3, -5.4, 4.2, -8.8, 0); roof.lineTo(-13, 0);
  roof.bezierCurveTo(-9.4, 4.4, -9.4, 7.6, -17, 7.8); roof.closePath();
  white.add(new THREE.ExtrudeGeometry(roof, { depth: 3.2, bevelEnabled: true, bevelSize: 0.25, bevelThickness: 0.25, bevelSegments: 2, curveSegments: 14 }), WHITE, { z: 24.6 });
  white.box(10.5, 8.2, 20.4, 52, 1.5, 9.5, WHITE);

  // --- Plaza ---------------------------------------------------------------------
  const plazaMat = new THREE.MeshLambertMaterial({ map: tex.pavingTexture() }); plazaMat.map.repeat.set(1 / 7, 1 / 7);
  const plaza = add(new THREE.Mesh(lid(roundedPath(0, -3, 134, 112, { fl: 14, fr: 14, br: 6, bl: 6 }), 0.2), plazaMat)); plaza.receiveShadow = true;
  white.add(sweep(roundedPath(0, -3, 134, 112, { fl: 14, fr: 14, br: 6, bl: 6 }), [[0.35, 0], [0.35, 0.22], [0, 0.23]]), '#cfcac0');
  const pool = (x, z, w, d) => { white.box(x, 0.2, z, w + 1, 0.55, d + 1, '#e2ddd2'); water.flat(x, 0.78, z, w, d, '#2c9cc6'); };
  pool(16, 33, 30, 4.4); pool(22, 45.4, 40, 3.2);
  letters(lamps, 'TRADE ETHIOPIA TOWER', 2.3, '#ffffff', (o) => ({ x: 22 + o, y: 0.9, z: 42.6 }));
  white.box(22, 0.2, 42.9, 41, 0.7, 1, '#e2ddd2');
  const bed = (x, z, w, d, r = 1.6) => { const p = roundedPath(x, z, w, d, { fl: r, fr: r, br: r, bl: r }); white.add(sweep(p, [[0.3, 0.2], [0.3, 0.7], [0, 0.72]]), '#dcd6ca'); matte.add(lid(p, 0.66), '#5d8a3d'); };
  [[-44, 38, 26, 9], [-14, 41, 16, 7], [52, 34, 13, 18], [52, 4, 11, 22], [-57, 6, 9, 36], [52, -30, 12, 26], [-56, -34, 12, 26]].forEach((b) => bed(...b));
  const rnd = seeded(77);
  for (let k = 0; k < 90; k += 1) { // flower beds and shrubs
    const [x, z, w, d] = [[-44, 38, 24, 7], [-14, 41, 14, 5], [52, 34, 11, 16], [-57, 6, 7, 34]][k % 4]; const s = 0.4 + rnd() * 0.5;
    matte.add(SHRUB, ['#46743a', '#5b8b3f', '#7d9b46', '#a8485a', '#d3963a'][Math.floor(rnd() * 5)], { x: x + (rnd() - 0.5) * w, y: 0.8 + s * 0.3, z: z + (rnd() - 0.5) * d, sx: s, sy: s * 0.8, sz: s });
  }

  await shared.breathe();
  const whiteMesh = white.mesh(new THREE.MeshLambertMaterial({ vertexColors: true }), { cast: true, receive: true });
  const matteMesh = matte.mesh(new THREE.MeshLambertMaterial({ vertexColors: true }), { cast: true, receive: true });
  const goldMesh = gold.mesh(mirrorsSky(new THREE.MeshLambertMaterial({ vertexColors: true }), shared.sky, 0.25));
  const solar = shine.mesh(mirrorsSky(new THREE.MeshLambertMaterial({ vertexColors: true }), shared.sky, 0.3), { cast: true });
  const signs = lamps.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#ffeccb', emissiveIntensity: 0 }), { cast: true });
  const waterMesh = water.mesh(mirrorsSky(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#0f6f95', emissiveIntensity: 0 }), shared.sky, 0.28));
  whiteMesh.renderOrder = -6; g1.renderOrder = -5; g2.renderOrder = -5; matteMesh.renderOrder = -4; // near things first, so what they hide is never painted
  scene.add(whiteMesh, matteMesh, goldMesh, solar, signs, waterMesh);

  const edgeMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const edgeMesh = edges.mesh(edgeMat); scene.add(edgeMesh);

  // Fountains: one cloud of points moved entirely by the graphics card.
  const jets = []; const seeds = [];
  for (let j = 0; j < 7; j += 1) for (let k = 0; k < 46; k += 1) { jets.push(4 + j * 4, 0.8, 33); seeds.push(rnd()); }
  const fg = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(jets, 3)).setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
  const spray = new THREE.Points(fg, new THREE.ShaderMaterial({
    uniforms: { uTime: shared.time, uNight: shared.night, uScale: shared.pixels }, transparent: true, depthWrite: false,
    vertexShader: 'attribute float seed; uniform float uTime, uScale; varying float vA; void main(){ float t = fract(uTime * 0.72 + seed); float a = seed * 91.0; float v = 0.86 + 0.14 * sin(position.x + uTime * 0.5); vec3 p = position + vec3(cos(a) * t * 0.6, (t * 4.0 - t * t * 4.0) * 3.4 * v, sin(a) * t * 0.6); vA = 1.0 - t * 0.6; vec4 m = modelViewMatrix * vec4(p, 1.0); gl_PointSize = uScale * 0.3 / -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: 'uniform float uNight; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(mix(vec3(1.0), vec3(1.0, 0.86, 0.6), uNight), vA * 0.5 * (1.0 - d * 2.0)); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }',
  }));
  scene.add(spray);

  const dots = []; for (let k = 0; k < 320; k += 1) dots.push([rnd(), rnd()]);
  // The gold line around the floor under the pointer
  const ring = add(new THREE.Mesh(sweep(TOWER, [[2.55, -0.25], [2.55, 1.15], [2.4, 1.2]]), new THREE.MeshBasicMaterial({ color: '#ffc648', transparent: true, opacity: 0.9, side: THREE.DoubleSide }))); ring.visible = false; ring.frustumCulled = false;
  return {
    walls: g1,
    /** Marks a floor, or none. */
    mark(level) { ring.visible = level !== null; if (level !== null) ring.position.y = BASE + level * FLOOR; },
    /** One golden window for every colleague online; null when the number is not known. */
    setOnline(n) { who.image.data.fill(0); rooms.slice(0, n || 0).forEach((id) => { who.image.data[id * 4] = 255; }); who.needsUpdate = true; shared.known.value = n === null ? 0 : 1; },
    wake(k) { edgeMesh.geometry.setDrawRange(0, k < 1 ? Math.round((towerLines * k) / 6) * 6 : Infinity); },
    screen: (what, clock, party) => { tex.drawScreen(screenCanvas, logo, { scene: what, clock, party, dots: shared.mapDots || dots }); screenMap.needsUpdate = true; },
    setNight(n) {
      edgeMesh.visible = n > 0.15; edgeMat.color.setScalar(n * 1.25);
      signs.material.emissiveIntensity = mix(0.12, 0.95, n); sign.material.emissiveIntensity = n * 0.5;
      waterMesh.material.emissiveIntensity = n * 0.75; screenMat.color.setScalar(mix(1, 0.92, n));
      insideMat.color.setScalar(mix(0.95, 0.85, n)); interior.forEach((m) => m.material.color.setScalar(mix(0.95, 0.85, n)));
      latticeMat.color.set(WHITE); pad.material.color.setScalar(1 + smooth(0, 1, n));
    },
  };
}
const SHRUB = new THREE.IcosahedronGeometry(1, 0);
export { NAVY };
