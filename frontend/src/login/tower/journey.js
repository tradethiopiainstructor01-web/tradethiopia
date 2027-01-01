// The coffee journey: one bean from a farm in Yirgacheffe to a cup abroad. Five small film
// sets share one scene; only the one being shown is drawn. Loaded when someone opens it.
import * as THREE from 'three';
import { Kit, clamp, mix, seeded, smooth } from './kit';
import { createSky, mirrorsSky } from './sky';
import { farRange, flock, mistBand } from './ethiopia';
import { truckKit } from './life';
import { roadTexture } from './textures';
import * as art from './journeyArt';
import { STEPS } from './journeySteps';

const V = (a) => new THREE.Vector3(...a);
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const spot = new THREE.Object3D(); const ink = new THREE.Color();
/** Draws one shape many times. `list`: [x, y, z, size, turn, tint] */
const many = (geo, mat, list, place) => {
  const m = new THREE.InstancedMesh(geo, mat, list.length); m.frustumCulled = false;
  list.forEach((q, k) => { spot.position.set(q[0], q[1], q[2]); spot.rotation.set(0, q[4] || 0, 0); spot.scale.setScalar(q[3] ?? 1); place?.(spot, q, k); spot.updateMatrix(); m.setMatrixAt(k, spot.matrix); if (q[5]) m.setColorAt(k, ink.set(q[5])); });
  return m;
};
const lambert = (o = {}) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o });
const ridge = (x, z) => Math.sin(x * 0.021 + Math.sin(z * 0.017) * 1.4) * 0.5 + Math.sin(z * 0.034 + x * 0.013) * 0.3 + Math.sin(x * 0.083 + z * 0.061) * 0.12 + Math.sin(x * 0.21 - z * 0.17) * 0.05;

export async function createJourney({ renderer, shared: main, logo, breathe, ready, isStopped }) {
  const scene = new THREE.Scene(); const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 4200);
  const sky = createSky(scene, renderer); const shared = { ...main, sky };
  const lamp = new THREE.PointLight('#ffb35c', 0, 9, 1.6); lamp.position.set(0.5, 2.15, 0.5); scene.add(lamp);
  const ground = art.groundTexture(); const bush = art.bushTexture(); const puff = art.puffTexture(); const foliage = art.bushTexture(false);
  const gloss = (amount, o) => mirrorsSky(lambert(o), sky, amount);
  const sets = {};
  const open = (id, o) => { const group = new THREE.Group(); group.visible = false; scene.add(group); sets[id] = { group, ...o }; return group; };
  const leafMat = (map, o = {}) => lambert({ map, alphaTest: 0.42, side: THREE.DoubleSide, ...o });
  const treeGeo = art.crownGeometry(30, 3.4, 2.6, 3, 3); const trunkGeo = new THREE.CylinderGeometry(0.13, 0.26, 4.4, 6).translate(0, 1.9, 0);
  const woods = (list, tone = '#cfe3a8') => [many(treeGeo, leafMat(foliage, { color: tone }), list.map(([x, y, z, s, t]) => [x, y + 3.6 * s, z, s, t])), many(trunkGeo, new THREE.MeshLambertMaterial({ color: '#6b5843' }), list)].map((m) => { m.castShadow = true; return m; });

  // ---------------------------------------------------------------- 1. The farm
  {
    const g = open('farm', { hour: 7.35, fog: 0.0042, reach: 26, lens: 40, path: [[0, [0.3, 1.33, 0.62], [0.05, 1.395, 0]], [0.36, [0.62, 1.66, 1.12], [0.08, 1.08, 0.02]], [0.62, [-0.3, 2.9, 3.4], [2.2, 1.0, -3]], [1, [-2.6, 6.3, 7.2], [9, 0.6, -13]]] });
    const rnd = seeded(401);
    const h = (x, z) => -0.05 * x - 0.035 * (x * x + z * z) ** 0.5 * smooth(6, 60, Math.hypot(x, z)) * 2.2 + ridge(x * 1.6, z * 1.6) * 7 * smooth(14, 90, Math.hypot(x, z)) + (ridge(x * 0.5, z * 0.5) + 0.7) * 42 * smooth(70, 260, Math.hypot(x, z));
    const soil = new THREE.Color('#9a7d5e'); const grass = new THREE.Color('#8f9f6c'); const deep = new THREE.Color('#6f8d5c');
    g.add(art.land(700, 700, 90, 90, h, (x, z) => ink.copy(soil).lerp(grass, clamp(0.35 + ridge(x * 9, z * 9) * 0.5 + smooth(10, 40, Math.hypot(x, z)))).lerp(deep, smooth(60, 160, Math.hypot(x, z))), { map: ground, scale: 3 }));
    await breathe();
    // Rows of coffee, following the hill
    const rows = []; for (let r = -9; r < 26; r += 1) for (let k = -20; k < 30; k += 1) {
      const x = k * 2 + (r % 2) + (rnd() - 0.5) * 0.5; const z = -2.6 - r * 2.9 + Math.sin(k * 0.24) * 1.6; if (Math.hypot(x, z) < 2.1 || (x > -5.5 && x < 1.8 && z > -7.5 && z < 1) || (z > -1.6 && x > -6.5 && x < 3) || (Math.abs(x - 12) < 9 && Math.abs(z + 15.5) < 9) || (Math.abs(x - 27) < 6 && Math.abs(z + 27) < 6)) continue;
      rows.push([x, h(x, z), z, 0.85 + rnd() * 0.3, rnd() * 6, ['#ffffff', '#e6f2d2', '#d6ecc4'][k % 3 < 0 ? 0 : k % 3]]);
    }
    const coffee = many(art.crownGeometry(20, 0.78, 1.55, 0.95, 9).translate(0, 0.25, 0), leafMat(bush), rows); coffee.castShadow = true; g.add(coffee);
    const weeds = []; for (let k = 0; k < 1500; k += 1) { const a = rnd() * 6.28; const d = 0.8 + rnd() ** 1.4 * 34; const x = Math.cos(a) * d; const z = Math.sin(a) * d; if (Math.abs(x - 13) > 6 || Math.abs(z + 16) > 5.5) weeds.push([x, h(x, z) - 0.03, z, (0.16 + rnd() * 0.24) * smooth(-1, 7, d), rnd() * 6, ['#f0f2c0', '#cfe0a0', '#e9dfa4'][k % 3]]); } g.add(many(art.crownGeometry(7, 0.7, 0.7, 1, 15, 0.2), leafMat(foliage), weeds));
    const shade = []; for (let k = 0; k < 90; k += 1) { const a = rnd() * 6.28; const d = 24 + rnd() ** 1.5 * 190; const x = Math.cos(a) * d; const z = Math.sin(a) * d; if (Math.hypot(x - 13, z + 17) > 9) shade.push([x, h(x, z), z, 1 + rnd() * 0.9, rnd() * 6]); } g.add(...woods(shade));
    await breathe();
    // The branch we stand in front of
    const branch = new THREE.CatmullRomCurve3([[-0.62, 1.16, -0.16], [-0.3, 1.36, -0.05], [0, 1.44, 0], [0.34, 1.43, 0.03], [0.68, 1.3, 0]].map(V)); const bark = new Kit(); bark.add(new THREE.TubeGeometry(branch, 24, 0.0095, 7), '#7d6a4c');
    const leaf = new THREE.PlaneGeometry(0.125, 0.29, 4, 10).translate(0, 0.145, 0); const lp = leaf.attributes.position; for (let k = 0; k < lp.count; k += 1) { const y = lp.getY(k); lp.setXYZ(k, lp.getX(k), y, -2.1 * y * y + Math.abs(lp.getX(k)) * 0.34 + Math.sin(y * 42) * 0.005); } leaf.computeVertexNormals();
    const leaves = new Kit(); const fruit = []; const reds = ['#a8121a', '#c01b1c', '#8c0e18', '#cf3022', '#b3161b', '#7f9148', '#d27a34'];
    for (let n = 0; n < 9; n += 1) {
      const p = branch.getPoint(0.06 + n * 0.108); [1, -1].forEach((side) => leaves.add(leaf, side > 0 ? '#ffffff' : '#dcebcf', { x: p.x, y: p.y, z: p.z, rx: side * (1.28 + rnd() * 0.4), ry: 0.3 + (rnd() - 0.5) * 1.1, rz: (rnd() - 0.5) * 1.5, sx: 0.85 + rnd() * 0.3, sy: 0.75 + rnd() * 0.4 }));
      if (n) for (let k = 0; k < 9 + (n % 3); k += 1) { const a = (k / 9) * 6.28 + n; fruit.push([p.x + (rnd() - 0.5) * 0.045, p.y - 0.018 + Math.sin(a) * 0.027, p.z + Math.cos(a) * 0.03, 0.9 + rnd() * 0.22, rnd() * 6, reds[Math.floor(rnd() * 7)]]); }
    }
    const cherry = new THREE.SphereGeometry(0.0185, 18, 14).scale(1, 1.12, 1); cherry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: cherry.attributes.position.count }, (_, k) => (cherry.attributes.position.getY(k) < -0.0196 ? 0.25 : 1)).flatMap((b) => [b, b, b]), 3));
    const skin = gloss(0.07); const berries = many(cherry, skin, fruit, (s, q, k) => s.rotation.set(Math.sin(k) * 0.7, q[4], Math.cos(k * 1.7) * 0.7)); berries.castShadow = true;
    const leafMesh = leaves.mesh(mirrorsSky(leafMat(art.coffeeLeaf()), sky, 0.05)); leafMesh.castShadow = true; g.add(bark.mesh(lambert()), leafMesh, berries);
    const hero = new THREE.Mesh(cherry, mirrorsSky(lambert({ color: '#c91a1b' }), sky, 0.08)); g.add(hero);
    // The basket under it, full of cherries
    const bx = 0.12; const bz = 0.05; const by = h(bx, bz) + 0.42; const weave = new Kit();
    for (let k = 0; k < 13; k += 1) weave.add(new THREE.TorusGeometry(0.2 + k * 0.0105, 0.0135, 6, 36).rotateX(Math.PI / 2), ['#d9b778', '#c79f5c', '#a8362a', '#d9b778', '#2f7d4b'][k % 5], { x: bx, y: by + k * 0.021, z: bz });
    weave.cyl(bx, by - 0.02, bz, 0.2, 0.05, '#8d6c3c'); weave.cyl(bx, by - 0.46, bz, 0.17, 0.44, '#6d4f31', 0.15); const basket = weave.mesh(lambert(), { cast: true, receive: true });
    const pile = []; for (let k = 0; k < 420; k += 1) { const r = Math.sqrt(k / 420) * 0.3; const a = k * 2.4; pile.push([bx + Math.cos(a) * r, by + 0.245 + 0.07 * (1 - (r / 0.3) ** 2) + rnd() * 0.012, bz + Math.sin(a) * r, 0.95 + rnd() * 0.15, rnd() * 6, reds[Math.floor(rnd() * 5)]]); } g.add(basket, many(cherry, skin, pile, (s, q, k) => s.rotation.set(k, k * 2, k * 3)));
    await breathe();
    // Drying beds, a family house and people at work
    const farm = new Kit(); const beds = []; const person = (x, z, shirt, ry, arms = 0.9) => { const y = h(x, z); farm.add(new THREE.CylinderGeometry(0.15, 0.27, 0.95, 9), shirt, { x, y: y + 0.52, z }); farm.add(new THREE.CapsuleGeometry(0.17, 0.36, 3, 9), '#f3efe4', { x, y: y + 1.16, z }); farm.add(new THREE.SphereGeometry(0.115, 10, 8), '#5c3b27', { x: x + Math.cos(ry) * 0.03, y: y + 1.6, z: z - Math.sin(ry) * 0.03 }); farm.add(new THREE.SphereGeometry(0.128, 10, 6, 0, 6.3, 0, 1.7), ['#f6f2e8', '#d9a025', '#a8362a'][Math.abs(Math.round(x)) % 3], { x, y: y + 1.62, z }); [-1, 1].forEach((s) => farm.add(new THREE.CapsuleGeometry(0.042, 0.46, 2, 6), '#5c3b27', { x: x + Math.cos(ry) * 0.2 + Math.sin(ry) * s * 0.17, y: y + 1.14, z: z - Math.sin(ry) * 0.2 + Math.cos(ry) * s * 0.17, rz: -arms * Math.cos(ry), rx: -arms * Math.sin(ry) })); };
    for (let b = 0; b < 3; b += 1) { const z = -13 - b * 3.1; const y = h(13, z) + 0.85; farm.box(13, y, z, 11, 0.09, 1.5, '#b99a67'); for (let k = -2; k <= 2; k += 1) [-0.6, 0.6].forEach((o) => farm.box(13 + k * 2.5, y - 1, z + o, 0.07, 1, 0.07, '#7b6040')); for (let k = 0; k < 900; k += 1) beds.push([13 + (rnd() - 0.5) * 10.7, y + 0.1 + rnd() * 0.03, z + (rnd() - 0.5) * 1.3, 2.1 + rnd() * 0.6, rnd() * 6, b === 1 ? ['#d8bd84', '#c9a869', '#e3cd9b'][k % 3] : reds[k % 4]]); }
    person(10.4, -11.3, '#a8362a', -1.57); person(14.6, -11.2, '#2f5d8a', -1.57); person(12, -14.7, '#2f7d4b', 1.57); person(16.6, -17.6, '#8a5a2a', 1.57); person(4.4, -5.1, '#3c6b9a', 2.6);
    const hut = (x, z, s) => { const y = h(x, z) - 0.2; farm.add(new THREE.CylinderGeometry(2.5 * s, 2.55 * s, 2.3 * s, 26), '#c8a678', { x, y: y + 1.15 * s, z }); for (let k = 0; k < 26; k += 1) { const a = (k / 26) * 6.283; farm.box(x + Math.cos(a) * 2.54 * s, y, z + Math.sin(a) * 2.54 * s, 0.07, 2.3 * s, 0.07, '#8f6f48', -a); } for (let k = 0; k < 7; k += 1) farm.add(new THREE.ConeGeometry((3.6 - k * 0.45) * s, 0.95 * s, 26, 1, true), k % 2 ? '#8d7448' : '#a38857', { x, y: y + (2.5 + k * 0.42) * s, z }); farm.box(x - 2.45 * s, y, z + 0.9 * s, 0.5, 1.75 * s, 0.95 * s, '#3b2a1c', 0.35); };
    hut(27, -27, 1.25); hut(34, -21, 1); hut(-16, -22, 1.1);
    const dry = new THREE.SphereGeometry(0.02, 5, 4); dry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(dry.attributes.position.count * 3).fill(1), 3)); g.add(farm.mesh(lambert({ side: THREE.DoubleSide }), { cast: true, receive: true }), many(dry, lambert(), beds));
    const air = [mistBand(shared, 62, 11, { lift: 0.2, y: -7, from: 0, length: 6.283 }), mistBand(shared, 130, 26, { lift: 0.5, y: -6, from: 0, length: 6.283 }), mistBand(shared, 240, 52, { lift: 0.8, y: 0, from: 0, length: 6.283 })]; air.forEach((m, k) => { m.userData.mist.value = [0.5, 0.75, 0.9][k]; }); g.add(...air, farRange({ sky, radius: 1900, height: 330, seed: 21, strength: 0.7, from: -3.9, to: 2.3 }));
    const from = V([0.075, 1.385, 0.052]); const to = by + 0.33;
    sets.farm.tick = (t) => { const f = clamp((t - 1.15) / 0.42); hero.visible = t < 2.6; hero.position.set(mix(from.x, bx, f), mix(from.y, to, f * f), mix(from.z, bz + 0.05, f)); hero.rotation.x = f * 5; leafMesh.rotation.z = Math.sin(t * 1.3) * 0.006; leafMesh.updateMatrix(); };
  }
  await breathe(); if (isStopped()) return null;

  // ---------------------------------------------------------------- 2. The road
  {
    const g = open('road', { hour: 9.2, fog: 0.0019, reach: 90, lens: 42, near: 0.5, follow: true, path: [] });
    const rnd = seeded(402); const R = (z) => 26 * Math.sin(z / 58) + 8 * Math.sin(z / 25 + 1); const Y = (z) => 40 + 7 * Math.sin(z / 90) - z * 0.03;
    const h = (x, z) => { const d = x - R(z); const y = Y(z); const o = Math.max(0, Math.abs(d) - 11); const near = -0.22 * smooth(7, 4.6, Math.abs(d)); if (!o) return y + near; return d > 0 ? y - 64 * (1 - Math.exp(-o * 0.016)) * (0.8 + 0.4 * ridge(x, z)) - Math.min(o, 3) * 0.24 : y + (o * 0.66 + ridge(x * 1.7, z * 1.7) * 13 * smooth(4, 50, o)) * (1 - 0.55 * smooth(50, 240, o)); };
    const grass = new THREE.Color('#a3aa78'); const rock = new THREE.Color('#9c8b78'); const soil = new THREE.Color('#ad967a');
    g.add(art.land(760, 760, 150, 150, h, (x, z, y, slope) => ink.copy(grass).lerp(rock, smooth(0.9, 1.7, slope)).lerp(soil, smooth(10, 5, Math.abs(x - R(z)))).multiplyScalar(0.88 + 0.2 * (ridge(x * 5, z * 5) + 0.5)), { map: ground, scale: 7 }));
    await breathe();
    const pos = []; const uv = []; const idx = []; for (let k = 0; k <= 260; k += 1) { const z = -300 + (k * 600) / 260; const s = (R(z + 1) - R(z - 1)) / 2; const l = Math.hypot(1, s); [-1, 1].forEach((side, j) => { pos.push(R(z) + (side * 4.2) / l, Y(z) + 0.07, z - (side * 4.2 * s) / l); uv.push(j, (z * 1.06) / 24); }); if (k) { const b = (k - 1) * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); } }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); rg.setIndex(idx); rg.computeVertexNormals(); const road = new THREE.Mesh(rg, new THREE.MeshLambertMaterial({ map: roadTexture(2), polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide })); road.receiveShadow = true; g.add(road);
    const stones = new Kit(); for (let z = -250; z < 250; z += 6) { const x = R(z) + 5.4; stones.box(x, h(x, z) - 0.2, z, 0.34, 0.95, 0.42, Math.round((z + 250) / 6) % 2 ? '#f2eee4' : '#c33a2c'); } g.add(stones.mesh(lambert(), { cast: true }));
    const trees = []; const shrubs = []; for (let k = 0; k < 1500; k += 1) { const z = (rnd() - 0.5) * 560; const x = R(z) + (rnd() > 0.45 ? -1 : 1) * (9 + rnd() ** 1.7 * 170); const q = [x, h(x, z) - 0.2, z, 0.7 + rnd() * 0.9, rnd() * 6]; if (k < 420) { if (x < R(z) || x > R(z) + 26) trees.push(q); } else shrubs.push([...q.slice(0, 3), 0.5 + rnd() * 0.9, q[4], ['#f3ecb4', '#d9e3a0', '#e8d99a'][k % 3]]); } g.add(...woods(trees, '#d6e0a0'), many(art.crownGeometry(9, 0.7, 0.75, 1, 14, 0.25), leafMat(foliage), shrubs));
    await breathe();
    const truck = new THREE.Group(); const body = truckKit(); [-1, 1].forEach((s) => { body.box(6.02, 1, s * 0.78, 0.1, 0.24, 0.42, '#fff4d8'); body.box(5.7, 2.1, s * 1.34, 0.1, 0.6, 0.2, '#1b2026'); }); body.box(6.02, 1.35, 0, 0.08, 0.42, 1.5, '#22272d'); body.box(5.99, 0.62, 0, 0.16, 0.34, 2.3, '#3c4249'); body.box(-6.66, 1.1, 0, 0.06, 2.6, 2.4, '#dfe2e4'); body.box(-6.71, 1.1, 0, 0.05, 2.6, 0.05, '#5b6168'); [-0.75, -0.35, 0.35, 0.75].forEach((o) => body.box(-6.72, 1.15, o, 0.05, 2.45, 0.06, '#8c9299')); body.box(-6.75, 0.7, 0, 0.1, 0.22, 2.4, '#c33a2c');
    const bm = body.mesh(gloss(0.12), { cast: true }); truck.add(bm); const panel = new THREE.MeshLambertMaterial({ map: art.brandPanel(logo, '#ffffff', '#0f2f5c') }); [-1, 1].forEach((s) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(9.7, 2.5), panel); p.position.set(-1.7, 2.4, s * 1.3); p.rotation.y = s > 0 ? 0 : Math.PI; truck.add(p); }); g.add(truck);
    const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 70 * 3 }, () => rnd()), 3)), new THREE.ShaderMaterial({ uniforms: { uTime: shared.time, uMap: { value: puff }, uScale: shared.pixels }, transparent: true, depthWrite: false, vertexShader: 'uniform float uTime, uScale; varying float vA; void main(){ float t = fract(uTime * 0.5 + position.x); vec3 p = vec3(-6.5 - t * 13.0, 0.3 + t * 1.5, (position.y - 0.5) * (2.2 + t * 2.0)); vA = (1.0 - t) * smoothstep(0.0, 0.08, t) * 0.22; vec4 m = modelViewMatrix * vec4(p, 1.0); gl_PointSize = uScale * (0.9 + t * 3.4) / -m.z; gl_Position = projectionMatrix * m; }', fragmentShader: `uniform sampler2D uMap; varying float vA; void main(){ gl_FragColor = vec4(0.83, 0.72, 0.56, texture2D(uMap, gl_PointCoord).a * vA);${OUT} }` })); dust.frustumCulled = false; truck.add(dust);
    const mists = [mistBand(shared, 330, 66, { lift: 0.4, y: -42, from: 0, length: 6.283 })]; mists[0].userData.mist.value = 0.7; g.add(...mists, farRange({ sky, radius: 2300, height: 560, seed: 31, strength: 0.72, from: -4.2, to: 2.1 }), farRange({ sky, radius: 1700, height: 300, seed: 35, strength: 0.75, from: -4.2, to: 2.1 }));
    const START = 66; const SPEED = 17; const STAND = START - 2.15 * SPEED; // the camera stands by the road and the truck drives past it
    sets.road.tick = (t) => { const z = START - t * SPEED; const s = R(z - 1) - R(z + 1); truck.position.set(R(z), Y(z) + 0.1 + Math.sin(t * 17) * 0.012, z); truck.rotation.set(0, Math.atan2(2, s), 0); };
    sets.road.view = (k, cam, at) => { const z = START - k * STEPS[1].time * SPEED; const q = smooth(0.1, 1, k); cam.set(R(STAND) + mix(6.4, 9.5, q), Y(STAND) + mix(1.5, 8.5, q), STAND + mix(0, 7, q)); at.set(R(z) + mix(0, 3, q), Y(z) + mix(2.1, 2.6, q), z); };
    sets.road.sun = () => truck.position;
  }
  await breathe(); if (isStopped()) return null;

  // ---------------------------------------------------------------- 3. The sky
  {
    const g = open('sky', { hour: 17.35, fog: 0.00012, reach: 60, lens: 44, near: 0.5, path: [[0, [31, 9.5, 21], [0, 0, 0]], [0.5, [8, 5.5, 31], [-3, 0.6, 0]], [1, [-29, 2.2, 25], [-5, 1.6, 0]]] });
    const k = new Kit(); const rnd = seeded(403); const WHITE = '#f4f5f6'; const NAVY = '#0f2f5c'; const GOLD = '#d9a025';
    const shape = [[0, -19.4], [0.32, -19.3], [0.8, -17.6], [1.5, -13.5], [1.98, -8.5], [2.05, -3], [2.05, 12], [1.95, 14.6], [1.62, 16.8], [1.1, 18.2], [0.5, 18.9], [0, 19.05]].map(([r, y]) => new THREE.Vector2(Math.max(r, 0.001), y)); const tube = new THREE.LatheGeometry(new THREE.SplineCurve(shape).getPoints(46), 30); const tp = tube.attributes.position; for (let q = 0; q < tp.count; q += 1) { const y = tp.getY(q); if (y < -7) tp.setX(q, tp.getX(q) - ((y + 7) / 12.4) ** 2 * 1.15); } tube.computeVertexNormals(); tube.rotateZ(-Math.PI / 2); // nose to +x, tail swept up
    const tn = tube.attributes.normal; if (tn.getX(tn.count - 2) < 0 && tp.getX(tp.count - 2) > 15) { const ix = tube.index.array; for (let q = 0; q < ix.length; q += 3) { const s = ix[q]; ix[q] = ix[q + 1]; ix[q + 1] = s; } tube.computeVertexNormals(); }
    k.add(tube, WHITE);
    // A wing with thickness, thinner and swept back towards its tip
    const wing = (root, tip, span, sweep, lift, thick) => { const p = []; const ix = []; [[root, 0, 0, thick], [root * 0.66, span * 0.34, sweep * 0.36, thick * 0.7], [tip, span, sweep, thick * 0.3]].forEach(([chord, z, back, th]) => [[0.5, 0], [0.3, 1], [-0.1, 0.9], [-0.5, 0], [-0.1, -0.4], [0.3, -0.6]].forEach(([u, y]) => p.push(u * chord - back, y * th + (z / span) * lift, z))); for (let s = 0; s < 2; s += 1) for (let q = 0; q < 6; q += 1) { const a = s * 6 + q; const b = s * 6 + ((q + 1) % 6); ix.push(a, a + 6, b, b, a + 6, b + 6); } const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); w.setIndex(ix); const n = w.toNonIndexed(); n.computeVertexNormals(); return n; };
    const mirrored = (geo) => { const m = geo.clone(); m.scale(1, 1, -1); const p = m.attributes.position; const a = new THREE.Vector3(); const b = new THREE.Vector3(); for (let q = 0; q < p.count; q += 3) { a.fromBufferAttribute(p, q); b.fromBufferAttribute(p, q + 1); p.setXYZ(q, b.x, b.y, b.z); p.setXYZ(q + 1, a.x, a.y, a.z); } m.computeVertexNormals(); return m; };
    const main_ = wing(7.4, 1.7, 17.6, 8.2, 1.7, 0.5); const back = wing(3.6, 1.3, 6.6, 3.4, 0.5, 0.2); const let_ = wing(1.7, 0.7, 1.9, 1.4, 0, 0.09).rotateX(-Math.PI / 2 + 0.25);
    [main_, mirrored(main_)].forEach((w) => k.add(w, '#dfe3e8', { x: 1.6, y: -0.95 })); [back, mirrored(back)].forEach((w) => k.add(w, '#dfe3e8', { x: -16.2, y: 1.15 })); [1, -1].forEach((s) => k.add(s > 0 ? let_ : mirrored(let_), NAVY, { x: -6.6, y: 0.75, z: s * 17.55 }));
    const fin = wing(5.2, 2, 6.6, 4.4, 0, 0.2).rotateX(-Math.PI / 2); k.add(fin, NAVY, { x: -14.6, y: 1.5 }); k.box(-15.6, 1.9, 0, 4.4, 0.34, 0.5, GOLD);
    [-1, 1].forEach((s) => { const z = s * 6.1; const nac = new THREE.LatheGeometry([[0.001, -2.2], [0.42, -2.1], [0.74, -1.4], [1.1, 0], [1.16, 1.1], [1.06, 1.75], [0.94, 1.85], [0.92, 1.4], [0.001, 1.3]].map(([r, y]) => new THREE.Vector2(r, y)), 24).rotateZ(-Math.PI / 2); k.add(nac, WHITE, { x: 3.7, y: -2.05, z }); k.add(new THREE.CircleGeometry(0.93, 24).rotateY(Math.PI / 2), '#1a1f26', { x: 5.17, y: -2.05, z }); k.add(new THREE.TorusGeometry(1.0, 0.07, 6, 26).rotateY(Math.PI / 2), '#c7ccd2', { x: 5.5, y: -2.05, z }); k.box(2.4, -1.5, z, 3.2, 0.65, 0.3, '#dfe3e8'); });
    [-1, 1].forEach((s) => [[16.75, 0.95, 0.62], [16.3, 1.02, 1.12], [15.7, 1.02, 1.42]].forEach(([x, y, z]) => k.box(x, y - 0.27, z * s, 0.52, 0.44, 0.34, '#10161d', s * (x > 16.5 ? 0.9 : 0.32))));
    const plane = new THREE.Group(); const skin = gloss(0.14, { side: THREE.DoubleSide }); plane.add(k.mesh(skin, { cast: true, receive: true }));
    if (logo) { const mark = new THREE.Texture(logo); mark.colorSpace = THREE.SRGBColorSpace; mark.needsUpdate = true; const mm = new THREE.MeshLambertMaterial({ map: mark, transparent: true, depthWrite: false }); [1, -1].forEach((s) => { const d = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.3), mm); d.position.set(-17.1, 4.5, s * 0.24); d.rotation.y = s > 0 ? 0 : Math.PI; plane.add(d); }); }
    const name = new THREE.MeshLambertMaterial({ map: art.brandPanel(logo, '#0b2545'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    [1, -1].forEach((s) => { const d = new THREE.Mesh(new THREE.CylinderGeometry(2.075, 2.075, 9.6, 14, 1, true, -0.62, 0.62 * 1.55).rotateZ(Math.PI / 2), name); const p = d.geometry.attributes; for (let q = 0; q < p.position.count; q += 1) { const x = p.position.getX(q); const a = p.uv.getX(q); const th = mix(0.95, -0.2, a); p.position.setXYZ(q, x, Math.sin(th) * 2.075, Math.cos(th) * 2.075 * s); p.normal.setXYZ(q, 0, Math.sin(th), Math.cos(th) * s); p.uv.setXY(q, (x / 9.6) * s + 0.5, 1 - a); } if (s < 0) { const ix = d.geometry.index.array; for (let q = 0; q < ix.length; q += 3) { const o = ix[q]; ix[q] = ix[q + 1]; ix[q + 1] = o; } } name.side = THREE.DoubleSide; d.position.x = 6; plane.add(d); });
    const lights = new Kit(); lights.add(new THREE.SphereGeometry(0.16, 8, 6), '#ff3a2a', { x: -5.5, y: 0.85, z: -17.8 }); lights.add(new THREE.SphereGeometry(0.16, 8, 6), '#3dff7a', { x: -5.5, y: 0.85, z: 17.8 }); const blink = lights.mesh(new THREE.MeshBasicMaterial({ vertexColors: true })); plane.add(blink); plane.rotation.order = 'YXZ'; g.add(plane);
    await breathe();
    // A sea of clouds, with towers of cloud passing by
    const { uLow, uTop, uGlow, uSun, uClouds } = sky.uniforms;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(3900, 64).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { uLow, uTop, uGlow, uSun, uClouds, uTime: shared.time }, vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `varying vec3 vP; uniform vec3 uLow, uTop, uGlow, uSun; uniform sampler2D uClouds; uniform float uTime;
      float n(vec2 p){ return texture2D(uClouds, p).r * 0.6 + texture2D(uClouds, p * 3.1).r * 0.27 + texture2D(uClouds, p * 9.0).r * 0.13; }
      void main(){ vec2 p = vP.xz * 0.00085 - vec2(uTime * 0.018, 0.0); float a = n(p); vec2 s = normalize(uSun.xz + 1e-4) * 0.012; float light = clamp(0.5 + (a - n(p + s)) * 4.2, 0.0, 1.0); float far = smoothstep(400.0, 3300.0, length(vP.xz));
        vec3 shade = mix(uTop, uLow, 0.42) * 0.92; vec3 lit = mix(vec3(1.0), uLow + uGlow * 0.5, 0.62) * 1.04; vec3 c = mix(shade, lit, light * smoothstep(0.3, 0.62, a) * 0.9 + 0.1); c = mix(c, uLow, far); gl_FragColor = vec4(c, 1.0);${OUT} }` })); floor.position.y = -74; floor.frustumCulled = false; g.add(floor);
    const spots = []; for (let q = 0; q < 330; q += 1) { const near = q < 34; const z = (rnd() > 0.5 ? 1 : -1) * (near ? 52 + rnd() * 110 : 110 + rnd() * 900); spots.push((rnd() - 0.5) * 2200, near ? -62 + rnd() * 44 : -76 + rnd() * 26, z, near ? 42 + rnd() * 46 : 90 + rnd() * 170); }
    const puffs = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(spots.filter((_, q) => q % 4 < 3), 3)).setAttribute('size', new THREE.Float32BufferAttribute(spots.filter((_, q) => q % 4 === 3), 1)), new THREE.ShaderMaterial({ uniforms: { uLow, uTop, uGlow, uSun, uTime: shared.time, uMap: { value: puff }, uScale: shared.pixels }, transparent: true, depthWrite: false, vertexShader: 'attribute float size; uniform float uTime, uScale; varying float vF; varying float vS; void main(){ vec3 p = position; p.x = mod(p.x + uTime * 62.0, 2200.0) - 1100.0; vec4 m = modelViewMatrix * vec4(p, 1.0); float px = uScale * size / -m.z; vF = smoothstep(1100.0, 760.0, abs(p.x)) * smoothstep(14.0, 60.0, -m.z); vS = clamp((position.y + 74.0) / 50.0, 0.0, 1.0); gl_PointSize = min(px, 1000.0); gl_Position = projectionMatrix * m; }', fragmentShader: `uniform sampler2D uMap; uniform vec3 uLow, uTop, uGlow; varying float vF, vS; void main(){ float a = texture2D(uMap, gl_PointCoord).a * smoothstep(0.5, 0.32, length(gl_PointCoord - 0.5)); if (a * vF < 0.01) discard; float up = 1.0 - gl_PointCoord.y; vec3 c = mix(mix(uTop, uLow, 0.5) * 0.95, mix(vec3(1.0), uLow + uGlow * 0.4, 0.5), smoothstep(0.25, 0.75, up + a * 0.15)); gl_FragColor = vec4(c, a * vF * 0.72);${OUT} }` })); puffs.frustumCulled = false; puffs.renderOrder = 14; g.add(puffs);
    sets.sky.tick = (t) => { plane.rotation.set(Math.sin(t * 0.7) * 0.045 - 0.05, Math.PI, 0.035 + Math.sin(t * 0.9) * 0.012); plane.position.y = Math.sin(t * 1.1) * 0.3; blink.visible = t % 1 < 0.55; };
  }
  await breathe(); if (isStopped()) return null;

  // ---------------------------------------------------------------- 4. The sea
  {
    const g = open('sea', { hour: 8.6, fog: 0.00045, reach: 125, lens: 40, near: 0.8, path: [[0, [150, 7, 62], [34, 11, 0]], [0.5, [112, 17, 106], [14, 12, 0]], [1, [28, 42, 150], [-4, 9, 0]]] });
    const rnd = seeded(404); const { uLow, uTop, uGlow, uSun, uClouds } = sky.uniforms; const water = `uniform sampler2D uClouds; uniform float uTime; float wave(vec2 p){ return texture2D(uClouds, p * 0.0042 + vec2(uTime * 0.0042, uTime * 0.0017)).r * 1.5 + texture2D(uClouds, p * 0.017 + vec2(-uTime * 0.0075, uTime * 0.0096)).r * 0.62 + texture2D(uClouds, p * 0.071 + vec2(uTime * 0.021, -uTime * 0.014)).r * 0.17; }`;
    const sea = new THREE.Mesh(new THREE.CircleGeometry(3900, 64).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { uLow, uTop, uGlow, uSun, uClouds, uTime: shared.time }, vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `varying vec3 vP; uniform vec3 uLow, uTop, uGlow, uSun; ${water}
      void main(){ vec3 e = vP - cameraPosition; float d = length(e); e /= d; vec2 p = vP.xz; float s = 0.9 + d * 0.006; float a = wave(p); float k = 2.6 / (1.0 + d * 0.0035); vec3 n = normalize(vec3((a - wave(p + vec2(s, 0.0))) * k / s, 1.0, (a - wave(p + vec2(0.0, s))) * k / s));
        vec3 r = reflect(e, n); r.y = abs(r.y); float f = 0.03 + 0.97 * pow(1.0 - max(dot(-e, n), 0.0), 5.0); vec3 mirror = mix(uLow, uTop, pow(r.y, 0.55)) + uGlow * pow(max(dot(r, uSun), 0.0), 220.0) * 5.0 + uGlow * pow(max(dot(r, uSun), 0.0), 16.0) * 0.2;
        vec3 deep = mix(vec3(0.006, 0.075, 0.14), vec3(0.02, 0.2, 0.26), smoothstep(0.9, 1.5, a)); vec3 c = mix(deep, mirror, f); c += vec3(0.85) * smoothstep(1.47, 1.66, a) * 0.5 * smoothstep(700.0, 60.0, d); c = mix(c, uLow, smoothstep(900.0, 3600.0, d) * 0.85); gl_FragColor = vec4(c, 1.0);${OUT} }` })); sea.frustumCulled = false; g.add(sea);
    // The hull, built from cross sections; the bow points to +x
    const ship = new THREE.Group(); const secs = []; for (let q = 0; q <= 34; q += 1) secs.push(-96 + (q / 34) * 192); const half = (x, y) => { const up = clamp((y + 4) / 18); const bow = clamp((x - mix(34, 60, up)) / (mix(88, 96, up) - mix(34, 60, up))); return 14.5 * Math.sqrt(Math.max(0, 1 - bow ** 2.1)) * mix(mix(1, 0.55, smooth(-70, -96, x)), 1, up); }; const levels = [-4, 1.3, 1.301, 7, 12.6]; const deckUp = (x) => 3.4 * smooth(62, 92, x); const p = []; const cl = []; const ix = [];
    [1, -1].forEach((s, j) => secs.forEach((x, a) => levels.forEach((y, b) => { p.push(x, y + (b > 2 ? deckUp(x) * (b === 4 ? 1 : 0.5) : 0), half(x, y) * s); ink.set(b < 2 ? '#9c2f26' : '#12315c'); cl.push(ink.r, ink.g, ink.b); if (a && b) { const q = (j * secs.length + a) * 5 + b; const w = q - 5; if (j) ix.push(w - 1, q - 1, w, w, q - 1, q); else ix.push(w - 1, w, q - 1, w, q, q - 1); } })));
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); hg.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); hg.setIndex(ix); hg.computeVertexNormals(); const hull = new THREE.Mesh(hg, gloss(0.06, { side: THREE.DoubleSide })); hull.castShadow = hull.receiveShadow = true; ship.add(hull);
    const top = new Kit(); const deck = new THREE.Shape(); secs.forEach((x, a) => (a ? deck.lineTo(x, half(x, 14)) : deck.moveTo(x, half(x, 14)))); [...secs].reverse().forEach((x) => deck.lineTo(x, -half(x, 14))); const dg = new THREE.ShapeGeometry(deck).rotateX(-Math.PI / 2); const dp = dg.attributes.position; for (let q = 0; q < dp.count; q += 1) dp.setY(q, 11.8 + deckUp(dp.getX(q))); top.add(dg, '#7c4a3c');
    top.box(-96, -4, 0, 0.6, 16.6, 27, '#12315c'); top.box(-74, 11.8, 0, 13, 23, 25, '#f2f2ee'); for (let f = 0; f < 6; f += 1) { top.box(-74, 14.3 + f * 3.3, 0, 13.3, 1.1, 23, '#26343f'); } top.box(-72.5, 34.8, 0, 9, 3.4, 30, '#f2f2ee'); top.box(-72.3, 35.9, 0, 9.3, 1.5, 29.5, '#16222c'); top.box(-88, 11.8, 0, 8, 20, 9, '#d9a025'); top.box(-88, 27.4, 0, 8.2, 3, 9.2, '#0f2f5c'); top.cyl(-88, 31.8, 0, 1.3, 2.6, '#22262b'); top.cyl(-74, 38, 0, 0.3, 8, '#e5e5e0'); top.cyl(88, 15, 0, 0.35, 10, '#e5e5e0'); top.box(-74, 42, 0, 0.3, 0.3, 6, '#e5e5e0');
    for (let x = 84; x > 63; x -= 4) [-1, 1].forEach((s) => top.box(x, 12 + deckUp(x), s * (half(x, 14) - 0.6), 0.15, 1.3, 0.15, '#e5e5e0')); ship.add(top.mesh(lambert({ side: THREE.DoubleSide }), { cast: true, receive: true }));
    const boxes = []; const tints = ['#16407a', '#b5372c', '#d9a025', '#2c7a55', '#e6e3da', '#8a4a2f', '#16407a', '#5f7f9c', '#c9652c']; for (let b = 0; b < 9; b += 1) { const x = -56 + b * 13.6; const wide = Math.min(5, Math.floor((half(x + 6, 14) - 1) / 2.56)); const hi = b > 7 ? 3 : 5; for (let r = -wide; r <= wide; r += 1) { const n = hi + (rnd() > 0.6 ? 1 : 0) - (rnd() > 0.85 ? 1 : 0); for (let f = 0; f < n; f += 1) if (Math.abs(r) === wide || f >= n - 2 || b === 0 || b === 8) boxes.push([x, 13.6 + f * 2.66 + deckUp(x) * 0.5, r * 2.53, 1, 0, tints[Math.floor(rnd() * tints.length)]]); } }
    const cargo = many(new THREE.BoxGeometry(12.3, 2.6, 2.46), new THREE.MeshLambertMaterial({ map: art.steelTexture() }), boxes); cargo.castShadow = cargo.receiveShadow = true; ship.add(cargo); await breathe();
    const name = new THREE.Mesh(new THREE.PlaneGeometry(44, 9).translate(0, 0, 0), new THREE.MeshLambertMaterial({ map: art.brandPanel(logo, '#ffffff'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 })); name.position.set(0, 7, 14.62); ship.add(name); g.add(ship);
    // White water along the hull and behind the ship
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(460, 74, 1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { uClouds, uTime: shared.time }, transparent: true, depthWrite: false, vertexShader: 'varying vec2 vQ; void main(){ vQ = position.xz + vec2(-126.0, 0.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `varying vec2 vQ; uniform sampler2D uClouds; uniform float uTime; void main(){ float x = vQ.x; float z = abs(vQ.y); float n = texture2D(uClouds, vec2(x * 0.016 + uTime * 0.13, vQ.y * 0.045)).r * 0.6 + texture2D(uClouds, vec2(x * 0.06 + uTime * 0.46, vQ.y * 0.13)).r * 0.4;
      float back = 92.0 - x; float hullHalf = 13.6 * sqrt(max(0.0, 1.0 - pow(clamp((x - 42.0) / 50.0, 0.0, 1.0), 2.1))); float bow = smoothstep(7.5, 0.0, abs(z - hullHalf - back * 0.075 - 1.5)) * smoothstep(-2.0, 5.0, back) * exp(-back * 0.013); float side = smoothstep(4.2, 0.0, abs(z - hullHalf)) * step(-97.0, x) * step(x, 93.0) * 0.8; float stern = smoothstep(14.0 + max(0.0, -96.0 - x) * 0.06, 3.0, z) * step(x, -92.0) * exp((x + 96.0) * 0.008);
      float a = clamp(max(max(bow, side), stern) * 1.7 * smoothstep(0.32, 0.64, n + 0.17 * max(bow, stern)), 0.0, 0.93); gl_FragColor = vec4(vec3(0.93, 0.97, 1.0), a);${OUT} }` })); foam.position.set(-126, 0.14, 0); foam.renderOrder = 2; g.add(foam);
    const gulls = []; for (let q = 0; q < 15; q += 1) gulls.push([70 + rnd() * 45, 22 + rnd() * 22, 20 + rnd() * 45, 9 + rnd() * 22, (rnd() > 0.5 ? 1 : -1) * (0.3 + rnd() * 0.25), rnd() * 6.3, 2.3, 6]); g.add(flock(shared, gulls));
    sets.sea.tick = (t) => { ship.rotation.set(Math.sin(t * 0.8) * 0.014, 0, Math.sin(t * 0.62 + 1) * 0.009); ship.position.y = Math.sin(t * 0.7) * 0.35; };
  }
  await breathe(); if (isStopped()) return null;

  // ---------------------------------------------------------------- 5. The shop
  {
    const g = open('shop', { hour: 20.6, fog: 0.0001, reach: 8, lens: 38, near: 0.03, lamp: 2.6, path: [[0, [1.25, 1.62, 2.3], [-0.1, 1.28, -0.7]], [0.5, [0.44, 1.34, 0.88], [-0.03, 1.1, -0.08]], [1, [0.1, 1.245, 0.53], [-0.055, 1.095, -0.05]]] });
    const rnd = seeded(405); const wood = art.woodTexture(); wood.repeat.set(2.4, 0.8); const dark = art.woodTexture([74, 46, 30]); dark.repeat.set(2, 2);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(5, 0.07, 1.25), new THREE.MeshLambertMaterial({ map: wood })); slab.position.set(0, 0.965, -0.05); g.add(slab);
    const glowBox = (w, hh, x, y, z, map, ry = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ map })); m.position.set(x, y, z); m.rotation.y = ry; g.add(m); return m; }; glowBox(15, 5.6, -1.6, 2.1, -4.6, art.streetTexture());
    const room = new Kit(); room.box(0, 0, -1.9, 7.4, 0.86, 0.14, '#2c3a33'); room.box(0, 2.75, -1.9, 7.4, 0.8, 0.14, '#2c3a33'); for (let k = -3; k <= 3; k += 1) room.box(k * 1.22, 0.8, -1.9, 0.07, 2.1, 0.09, '#1d2824'); room.box(0, 1.98, -1.9, 7.4, 0.05, 0.07, '#1d2824'); room.box(0, 0.86, -1.8, 7.4, 0.05, 0.34, '#6b4a30'); room.box(0, 0.02, -0.05, 4.9, 0.92, 1.1, '#31413a'); room.box(-3.5, 0, 0, 0.14, 3.4, 4.4, '#c9a77d'); room.flat(0, 0.01, 0, 9, 6, '#4a3626'); room.add(new THREE.PlaneGeometry(9, 6).rotateX(Math.PI / 2), '#2e241d', { y: 3.4 });
    [1.5, 2.0, 2.5].forEach((y) => room.box(-2.6, y, -1.5, 1.6, 0.04, 0.34, '#7a5433')); g.add(room.mesh(lambert()));
    // Coffee bags with the company's label
    const bagGeo = new THREE.BoxGeometry(0.13, 0.215, 0.075, 8, 12, 4); const bp = bagGeo.attributes.position; for (let k = 0; k < bp.count; k += 1) { const y = bp.getY(k) / 0.215 + 0.5; const x = bp.getX(k); const s = mix(1, 0.1, smooth(0.66, 0.97, y)) * (1 - 0.14 * (x / 0.065) ** 2); bp.setZ(k, bp.getZ(k) * s + Math.sin(y * 21 + x * 50) * 0.0011); bp.setX(k, x * (1 - 0.03 * Math.sin(y * 3.14))); } bagGeo.computeVertexNormals();
    const label = art.bagTexture(logo); const face = mirrorsSky(new THREE.MeshLambertMaterial({ map: label }), sky, 0.03); const plain = new THREE.MeshLambertMaterial({ color: '#0d2a50' }); const bagMats = [plain, plain, plain, plain, face, face]; const bag = new THREE.Mesh(bagGeo, bagMats); bag.position.set(-0.17, 1.107, -0.09); bag.rotation.y = 0.2; bag.scale.setScalar(1.02); g.add(bag);
    const more = []; [1.5, 2, 2.5].forEach((y) => { for (let k = 0; k < 8; k += 1) more.push([-3.25 + k * 0.185, y + 0.15, -1.47, 1.05, (rnd() - 0.5) * 0.3]); }); g.add(many(bagGeo, bagMats, more));
    // The cup
    const ring = (pts) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 48); const china = new Kit(); china.add(ring([[0, 0.004], [0.03, 0.004], [0.034, 0.002], [0.05, 0.006], [0.078, 0.0135], [0.081, 0.0155], [0.078, 0.0165], [0.05, 0.0095], [0, 0.0085]]), '#f7f3ea'); china.add(ring([[0, 0.012], [0.023, 0.012], [0.024, 0.016], [0.033, 0.024], [0.041, 0.042], [0.0445, 0.066], [0.0452, 0.0705], [0.0437, 0.0712], [0.042, 0.066], [0.0385, 0.043], [0.03, 0.026], [0, 0.022]]), '#f7f3ea'); china.add(ring([[0.0437, 0.0565], [0.0442, 0.0565], [0.0452, 0.0635], [0.0447, 0.0635]]), '#d9a025'); china.add(new THREE.TorusGeometry(0.0155, 0.0038, 9, 24, 4.1).rotateZ(-2.05), '#f7f3ea', { x: 0.052, y: 0.044 });
    const cup = new THREE.Group(); cup.add(china.mesh(mirrorsSky(lambert({ side: THREE.DoubleSide }), sky, 0.05))); const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.0425, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: art.cremaTexture(), emissive: '#2a1408', emissiveIntensity: 0.5 })); coffee.position.y = 0.0645; cup.add(coffee); cup.position.set(0.015, 1, 0.02); cup.rotation.y = -0.35; g.add(cup);
    const steam = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.24).translate(0, 0.12, 0), new THREE.ShaderMaterial({ uniforms: { uClouds: sky.uniforms.uClouds, uTime: shared.time }, transparent: true, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `varying vec2 vUv; uniform sampler2D uClouds; uniform float uTime; void main(){ vec2 p = vUv; p.x += (texture2D(uClouds, vec2(0.2, p.y * 0.35 - uTime * 0.07)).r - 0.5) * 0.9 * p.y; float n = texture2D(uClouds, vec2(p.x * 0.42, p.y * 0.3 - uTime * 0.1)).r; float m = texture2D(uClouds, vec2(p.x * 0.9 + 0.4, p.y * 0.5 - uTime * 0.16)).r; float w = mix(0.3, 0.46, p.y); float a = smoothstep(0.46, 0.78, n * 0.62 + m * 0.42) * smoothstep(w, 0.0, abs(p.x - 0.5)) * smoothstep(0.0, 0.14, p.y) * smoothstep(1.0, 0.3, p.y); gl_FragColor = vec4(1.0, 0.95, 0.88, a * 0.62);${OUT} }` })); steam.position.set(0.015, 1.062, 0.02); steam.renderOrder = 20; g.add(steam);
    // Roasted beans on the counter, ours among them
    const beans = []; for (let k = 0; k < 74; k += 1) { const a = rnd() * 6.28; const d = rnd() ** 0.7 * 0.085; beans.push([-0.055 + Math.cos(a) * d * 1.35, 1.004 + (d < 0.035 ? 0.0055 : 0), 0.155 + Math.sin(a) * d * 0.62, 0.0125 + rnd() * 0.0025, rnd() * 6.3, ['#5a3018', '#4a2613', '#6b3b1e'][k % 3]]); } const roast = gloss(0.07); g.add(many(art.beanGeometry(), roast, beans, (s, q, k) => { s.rotation.x = Math.sin(k * 3) * 0.5; s.rotation.z = Math.cos(k * 5) * 0.35; }));
    const shade = new THREE.MeshBasicMaterial({ map: main.glow, color: '#000', transparent: true, depthWrite: false, opacity: 0.75 }); [[0.015, 0.02, 0.23, 0.21], [-0.17, -0.075, 0.24, 0.17], [-0.055, 0.155, 0.27, 0.14]].forEach(([x, z, w, d]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), shade); m.position.set(x, 1.0012, z); m.renderOrder = 1; g.add(m); });
    const bulbs = new Kit(); const cords = new Kit(); [[-1.3, 2.2, -1], [0.05, 2.28, -1.1], [1.4, 2.18, -0.95], [-2.5, 2.25, -0.3]].forEach(([x, y, z]) => { bulbs.add(new THREE.SphereGeometry(0.055, 14, 10), '#fff0cb', { x, y, z }); cords.cyl(x, y + 0.05, z, 0.006, 1.2, '#15181c'); cords.add(new THREE.ConeGeometry(0.17, 0.14, 24, 1, true), '#8a6a2a', { x, y: y + 0.1, z }); }); g.add(bulbs.mesh(new THREE.MeshBasicMaterial({ vertexColors: true })), cords.mesh(lambert({ side: THREE.DoubleSide }))); const halo = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1.3, 2.2, -1, 0.05, 2.28, -1.1, 1.4, 2.18, -0.95, -2.5, 2.25, -0.3], 3)), new THREE.PointsMaterial({ map: main.glow, color: '#ffb35c', size: 1.9, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })); halo.renderOrder = 19; g.add(halo);
    sets.shop.tick = () => { steam.rotation.y = Math.atan2(camera.position.x - 0.015, camera.position.z - 0.02); };
  }
  await breathe(); if (isStopped()) return null;

  // ---------------------------------------------------------------- Showing it
  const at = new THREE.Vector3(); const pos = new THREE.Vector3(); let shown = -1; let t = 0;
  Object.values(sets).forEach((s) => { if (s.path.length) { s.from = new THREE.CatmullRomCurve3(s.path.map((q) => V(q[1]))); s.to = new THREE.CatmullRomCurve3(s.path.map((q) => V(q[2]))); s.marks = s.path.map((q) => q[0]); } });
  const along = (marks, k) => { let q = 1; while (q < marks.length - 1 && k > marks[q]) q += 1; return (q - 1 + clamp((k - marks[q - 1]) / (marks[q] - marks[q - 1]))) / (marks.length - 1); };
  const show = (n) => {
    shown = n; const s = sets[STEPS[n].id]; Object.values(sets).forEach((q) => { q.group.visible = q === s; });
    Object.assign(sky.sun.shadow.camera, { left: -s.reach, right: s.reach, top: s.reach, bottom: -s.reach }); sky.sun.shadow.camera.updateProjectionMatrix(); sky.sun.shadow.normalBias = s.reach / 300; sky.sun.target.position.set(0, 0, 0); sky.setHour(s.hour, true); if (!s.lamp) sky.fill.intensity *= 1.45; renderer.shadowMap.needsUpdate = true;
    scene.fog.density = s.fog; lamp.intensity = s.lamp || 0; camera.near = s.near || 0.05;
  };
  const frame = (aspect, mouse) => {
    const step = STEPS[shown]; const s = sets[step.id]; const k = clamp(t / step.time); s.tick?.(t);
    if (s.view) s.view(k, pos, at); else { const e = along(s.marks, mix(k, k * k * (3 - 2 * k), 0.6)); s.from.getPoint(e, pos); s.to.getPoint(e, at); }
    if (s.sun) { const from = sky.sun.position.clone().sub(sky.sun.target.position); sky.sun.target.position.copy(s.sun()); sky.sun.position.copy(sky.sun.target.position).add(from); renderer.shadowMap.needsUpdate = true; }
    // The last picture stays alive while it is being looked at
    const reach = pos.distanceTo(at); const sway = Math.max(0, t - step.time); camera.position.set(pos.x + (mouse.sx * 0.05 + Math.sin(sway * 0.3) * 0.05) * reach, pos.y - mouse.sy * 0.025 * reach, pos.z);
    camera.aspect = aspect; camera.fov = aspect < 0.8 ? s.lens * 1.4 : s.lens; camera.setViewOffset(1000 * aspect, 1000, 0, aspect < 0.8 ? 110 : 80, 1000 * aspect, 1000); camera.lookAt(at); // leaves room for the words below
  };
  // Everything reaches the graphics card while the screen is still dark.
  const pixels = main.pixels.value; for (let n = 0; n < STEPS.length; n += 1) { show(n); t = 0; frame(1.7, { sx: 0, sy: 0 }); await renderer.compileAsync(scene, camera).catch(() => {}); if (isStopped()) return null; renderer.render(scene, camera); await ready(); } // eslint-disable-line no-await-in-loop
  main.pixels.value = pixels;

  const FADE = 0.38;
  return {
    scene, camera,
    start(n = 0) { t = 0; show(n); },
    /** Moves on by dt. Returns how visible the picture is and which chapter it belongs to. */
    tick(dt, aspect, mouse) {
      t += dt; const last = shown === STEPS.length - 1; if (!last && t >= STEPS[shown].time) { show(shown + 1); t = 0; }
      frame(aspect, mouse); const left = STEPS[shown].time - t;
      return { step: shown, done: shown === STEPS.length - 1 && left <= 0, light: Math.min(smooth(0, FADE, t), shown === STEPS.length - 1 ? 1 : smooth(0, FADE, left)) };
    },
  };
}
