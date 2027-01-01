// Ethiopia around the city: morning mist under Entoto, its eucalyptus forest and church, the
// Simien Mountains like a dream on the horizon, birds over the tower and the Addis light rail.
import * as THREE from 'three';
import { Kit, clamp, mix, seeded, smooth } from './kit';
import { AVENUE, STREET, hillHeight } from './city';
import { mirrorsSky } from './sky';
import { farRange, flock, mistBand } from './nature';
import { treeTexture } from './textures';

// One car of the train, facing +x: white with a green skirt, as in Addis Ababa.
function tramKit(k, x, front) {
  const side = [[-7.1, 0.5], [7.1, 0.5], [front > 0 ? 7.6 : 7.1, 1.2], [front > 0 ? 6.9 : 7.1, 3.35], [front < 0 ? -6.9 : -7.1, 3.35], [front < 0 ? -7.6 : -7.1, 1.2]];
  const cut = (pts, width, bevel = 0.1) => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))), { depth: width, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 }).translate(0, 0, -width / 2);
  k.add(cut(side, 2.35), '#f4f5f2', { x });
  k.box(x, 0.45, 0, 14.2, 0.75, 2.64, '#1f8a4c'); k.box(x, 1.24, 0, 14.2, 0.09, 2.6, '#f0b323');
  k.box(x, 1.75, 0, 13.2, 1.05, 2.6, '#121b24');
  for (let q = -2; q <= 2; q += 1) k.box(x + q * 2.9, 0.75, 0, 1.25, 2.2, 2.63, '#1a2731');
  k.box(x + front * 7.15, 1.75, 0, 0.75, 1.2, 2.2, '#121b24');
  k.box(x, 3.4, 0, 8, 0.4, 1.7, '#c9ccc9');
  [-4.6, 4.6].forEach((q) => k.box(x + q, 0.1, 0, 2.4, 0.5, 1.9, '#23272c'));
}
const SPEED = 13; const EVERY = 78; // three turns of the traffic lights, so it always has green

export async function createEthiopia(scene, shared) {
  const rnd = seeded(314); const add = (o) => { scene.add(o); return o; };
  const ranges = [farRange({ sky: shared.sky, radius: 3900, height: 1120, seed: 5, strength: 0.4 }), farRange({ sky: shared.sky, radius: 3500, height: 780, seed: 11, strength: 0.52 })];
  ranges.forEach(add);
  await shared.breathe();

  const mists = [mistBand(shared, 1560, 300, { lift: 0.31 }), mistBand(shared, 1180, 190, { lift: 0.67 }), mistBand(shared, 890, 74, { lift: 0.12 })];
  mists.forEach(add);

  // The eucalyptus forest of Entoto
  const pos = []; const col = []; const c = new THREE.Color();
  for (let k = 0; k < 9500; k += 1) {
    const a = -Math.PI * (0.02 + rnd() * 0.96); const r = 960 + rnd() * 1050; const x = Math.cos(a) * r; const z = Math.sin(a) * r;
    if (Math.sin(x * 0.011 + 1) + Math.sin(z * 0.013) + rnd() * 1.3 < 0.35) continue; // clearings
    pos.push(x, hillHeight(x, z) + 4, z); c.setHSL(0.24 + rnd() * 0.07, 0.26, 0.5 + rnd() * 0.3); col.push(c.r, c.g, c.b);
  }
  const forest = add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('color', new THREE.Float32BufferAttribute(col, 3)),
    new THREE.PointsMaterial({ map: treeTexture(), size: 31, vertexColors: true, alphaTest: 0.45 }))); forest.renderOrder = 4.5;

  // Entoto Maryam: the eight-sided church on the hill
  const cx = 250; const cz = -1290; const cy = hillHeight(cx, cz) - 3; const ck = new Kit();
  const ring = (r0, r1, y, h, color) => ck.add(new THREE.CylinderGeometry(r1, r0, h, 8).toNonIndexed(), color, { x: cx, y: cy + y + h / 2, z: cz });
  ring(27, 27, 0, 4, '#b9ab93'); ring(20, 20, 4, 15, '#efe2c0'); ring(24, 15, 19, 7, '#a9442f'); ring(13, 13, 25, 9, '#e9d9ae'); ring(16, 2, 34, 11, '#b24a33'); ring(1, 1, 44, 5, '#e0ac2b');
  for (let k = 0; k < 8; k += 1) { const a = (k / 8) * 6.283 + 0.39; ck.box(cx + Math.cos(a) * 18.7, cy + 6, cz + Math.sin(a) * 18.7, 1.2, 9, 5, ['#2f7d4b', '#d9a025', '#a8362a'][k % 3], -a); }
  ck.box(cx, cy + 48, cz, 0.9, 9, 0.9, '#f2c14a'); ck.box(cx, cy + 53, cz, 5, 0.9, 0.9, '#f2c14a');
  const church = add(ck.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#ffb765', emissiveIntensity: 0 })));
  await shared.breathe();

  // Kites turning high on the warm air, and pigeons circling the tower together
  const birds = [];
  for (let k = 0; k < 7; k += 1) birds.push([-20 + rnd() * 70, 112 + rnd() * 42, -30 + rnd() * 60, 24 + rnd() * 42, (rnd() > 0.5 ? 1 : -1) * (0.13 + rnd() * 0.08), rnd() * 6.3, 4.6, 3]);
  const lead = rnd() * 6;
  for (let k = 0; k < 30; k += 1) birds.push([6 + rnd() * 11, 62 + rnd() * 11, rnd() * 10, 66 + rnd() * 11, 0.24, lead + rnd() * 0.3, 2.1, 11 + rnd() * 3]);
  const birdMesh = add(flock(shared, birds));

  // --- The light rail in the middle of the avenue ------------------------------------------
  const line = new Kit(); const wires = new Kit();
  line.flat(0, 0.105, AVENUE.z, 1290, 4.1, '#6c675f');
  [-0.72, 0.72].forEach((o) => line.box(0, 0.1, AVENUE.z + o, 1290, 0.1, 0.1, '#b9bcc2'));
  for (let x = -630; x <= 630; x += 35) {
    if (Math.abs(Math.abs(x) - STREET.x) < 14) continue;
    line.cyl(x, 0, AVENUE.z - 2, 0.1, 6.3, '#3a4048'); line.box(x, 5.95, AVENUE.z - 1, 0.08, 0.08, 2.1, '#3a4048');
  }
  wires.box(0, 5.3, AVENUE.z, 1290, 0.035, 0.035, '#20242a'); wires.box(0, 5.95, AVENUE.z, 1290, 0.03, 0.03, '#20242a');
  add(line.mesh(new THREE.MeshLambertMaterial({ vertexColors: true }), { receive: true })).renderOrder = 2.5;
  add(wires.mesh(new THREE.MeshBasicMaterial({ vertexColors: true })));
  const tk = new Kit(); tramKit(tk, -7.45, -1); tramKit(tk, 7.45, 1); tk.box(0, 0.7, 0, 1, 2.5, 2.1, '#2a2f35'); tk.box(5, 3.7, 0, 1.6, 1.55, 0.06, '#33383f'); tk.box(5, 5.22, 0, 0.3, 0.06, 1.5, '#33383f');
  const tram = new THREE.Group(); tram.add(tk.mesh(mirrorsSky(new THREE.MeshLambertMaterial({ vertexColors: true }), shared.sky, 0.14)));
  const lk = new Kit(); lk.box(0, 1.86, 0, 28, 0.82, 2.62, '#ffe3ad'); [-0.8, 0.8].forEach((z) => { lk.box(15.1, 0.95, z, 0.14, 0.22, 0.4, '#fff6dd'); lk.box(-15.1, 0.95, z, 0.14, 0.22, 0.4, '#ff2417'); });
  for (let q = -13; q <= 13; q += 2.9) lk.box(q, 1.8, 0, 0.34, 0.95, 2.66, '#141b22');
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true }); const cabin = lk.mesh(glowMat); tram.add(cabin); scene.add(tram);

  let mist = 0;
  return {
    setHour(hour, night) {
      // Mist lies under the hills at sunrise, thins out by mid-morning and returns faintly at night.
      mist = Math.max(smooth(4.6, 6.2, hour) * smooth(10.2, 7.6, hour), 0.3 * night, 0.16);
      mists.forEach((m, k) => { m.userData.mist.value = mist * [0.95, 0.85, 0.6][k]; });
      birdMesh.visible = night < 0.8; cabin.visible = night > 0.12; glowMat.color.setScalar(clamp(night * 1.25));
      forest.material.color.setScalar(mix(0.62, 0.1, night)); church.material.emissiveIntensity = night * 0.42;
    },
    tick() {
      const t = shared.traffic.t % EVERY; const turn = Math.floor(shared.traffic.t / EVERY) % 2 ? -1 : 1;
      const x = -STREET.x - 24 + (t - (t > 60 ? EVERY : 0)) * SPEED; // passes both crossings within one green light
      tram.position.set(x * turn, 0.12, AVENUE.z); tram.rotation.y = turn > 0 ? 0 : Math.PI; tram.visible = Math.abs(x) < 640;
    },
  };
}
