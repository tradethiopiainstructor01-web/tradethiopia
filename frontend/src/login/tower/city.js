// The city around the tower: streets, blocks, trees, street lamps and the hills of Addis Ababa.
import * as THREE from 'three';
import { Kit, clamp, mix, seeded, smooth } from './kit';
import * as tex from './textures';

export const AVENUE = { z: 70, w: 32 };
export const STREET = { x: 75, w: 14 };
// The hills all round, highest behind the tower like Entoto.
const wave = (x, z) => Math.abs(Math.sin(x * 0.0043 + Math.sin(z * 0.0031) * 1.7)) * 0.5 + Math.abs(Math.sin(z * 0.0071 + x * 0.0052 + 1.3)) * 0.3 + Math.abs(Math.sin(x * 0.017 - z * 0.013)) * 0.13 + Math.abs(Math.sin(x * 0.041 + z * 0.037)) * 0.055;
export const hillHeight = (x, z, r = Math.hypot(x, z)) => { const north = smooth(0.75, -0.75, z / r); return smooth(840, 1900, r) * mix(95, 430, north) * (0.35 + (1 - wave(x, z)) * 0.95) * (1 - 0.35 * smooth(2100, 2900, r)); };
const WALLS = ['#e9dcc6', '#d9c7ab', '#cfd3d6', '#e6e2d9', '#c98f6b', '#b7bcc4', '#dcb896', '#efe9dd', '#a9b7c2'];

export async function createCity(scene, shared) {
  const rnd = seeded(2026);
  const ground = new Kit(); const roofs = new Kit(); const fronts = [new Kit(), new Kit()];
  const trees = []; const lampSpots = []; const solids = [];

  // Asphalt everywhere, with raised blocks on top.
  ground.flat(0, -0.5, 0, 1900, 1900, '#7c9150'); ground.flat(0, 0, -98, 1640, 1376, '#474b52');
  const house = (x, z, w, d, h, y = 0.25) => {
    const color = WALLS[Math.floor(rnd() * WALLS.length)]; const kit = fronts[rnd() > 0.45 ? 1 : 0];
    const u = Math.max(1, Math.round(w / 3.4)); const u2 = Math.max(1, Math.round(d / 3.4)); const floors = Math.max(1, Math.round(h / 3.3));
    const shift = Math.floor(rnd() * 8); const shiftY = Math.floor(rnd() * 8);
    [[0, d / 2, 0, w, u], [w / 2, 0, Math.PI / 2, d, u2], [0, -d / 2, Math.PI, w, u], [-w / 2, 0, -Math.PI / 2, d, u2]].forEach(([dx, dz, ry, width, n]) => {
      const g = new THREE.PlaneGeometry(1, 1); const uv = g.attributes.uv;
      for (let k = 0; k < 4; k += 1) uv.setXY(k, (uv.getX(k) * n + shift) / 8, (uv.getY(k) * floors + shiftY) / 8);
      kit.add(g, color, { x: x + dx, y: y + h / 2, z: z + dz, ry, sx: width, sy: h });
    });
    roofs.box(x, y + h, z, w + 0.6, 0.7, d + 0.6, rnd() > 0.7 ? '#9a6a4c' : '#c3beb3');
    if (h > 11) { roofs.box(x + (rnd() - 0.5) * w * 0.4, y + h + 0.7, z + (rnd() - 0.5) * d * 0.4, w * 0.25, 2.4, d * 0.25, '#a7a39a'); roofs.cyl(x - w * 0.3, y + h + 0.7, z + d * 0.28, 1, 1.8, '#3f4a55'); }
    solids.push([x - w / 2 - 3, x + w / 2 + 3, z - d / 2 - 3, z + d / 2 + 3, y + h + 5]);
  };

  const xs = [-770, -660, -550, -440, -330, -220, -130, 0, 130, 220, 330, 440, 550, 660, 770];
  const zs = [-740, -640, -540, -440, -340, -230, -120, 135, 240, 340, 440, 540];
  const sizeAt = (list, k) => { const gap = Math.min(k ? list[k] - list[k - 1] : 110, k < list.length - 1 ? list[k + 1] - list[k] : 110); return gap; };
  for (const [i, x] of xs.entries()) { zs.forEach((z, j) => {
    const w = x === 0 ? 134 : Math.min(96, sizeAt(xs, i) - 14); const d = Math.min(96, sizeAt(zs, j) - 14);
    if (Math.hypot(x, z) > 860) return;
    // South of the avenue stays low and green, so the tower is never hidden.
    const park = (z === 135 && Math.abs(x) < 300) || (z === 240 && Math.abs(x) < 140);
    ground.box(x, 0, z, w, 0.25, d, park ? '#6f8f4c' : '#a7a397');
    if (!park) ground.box(x, 0.02, z, w - 5, 0.27, d - 5, rnd() > 0.4 ? '#8c9a68' : '#99958a');
    if (park) { for (let k = 0; k < 26; k += 1) trees.push([x + (rnd() - 0.5) * (w - 10), z + (rnd() - 0.5) * (d - 10), 0.8 + rnd() * 0.7]); return; }
    const cols = w > 110 ? 4 : 3; const rows = 2; const far = Math.hypot(x, z);
    for (let a = 0; a < cols; a += 1) for (let b = 0; b < rows; b += 1) {
      if (rnd() < 0.1) { for (let t = 0; t < 4; t += 1) trees.push([x + ((a + rnd()) / cols - 0.5) * (w - 8), z + ((b + rnd()) / rows - 0.5) * (d - 8), 0.7 + rnd() * 0.6]); continue; }
      const cw = (w - 8) / cols; const cd = (d - 8) / rows; const tall = rnd();
      const h = z > 100 ? 7 + tall * 12 : tall > 0.93 && far > 170 ? 42 + rnd() * 24 : 9 + tall * 17 + (far > 200 ? rnd() * 9 : 0);
      house(x + ((a + 0.5) / cols - 0.5) * (w - 8), z + ((b + 0.5) / rows - 0.5) * (d - 8), cw * (0.6 + rnd() * 0.24), cd * (0.6 + rnd() * 0.24), h);
    }
    if (far < 420) for (let k = -2; k <= 2; k += 1) { trees.push([x + k * w * 0.21, z + d / 2 - 2, 0.6 + rnd() * 0.3]); if (far < 260) trees.push([x + w / 2 - 2, z + k * d * 0.2, 0.6 + rnd() * 0.3]); }
  }); if (i % 3 === 2) await shared.breathe(); } // eslint-disable-line no-await-in-loop
  // Blocks beside the site
  [[-115, 0], [-190, 0], [-280, 0], [-370, 0], [115, 0], [190, 0], [280, 0], [370, 0], [460, 0], [-460, 0], [560, 0], [-560, 0], [660, 0], [-660, 0]].forEach(([x], k) => {
    const w = 64; ground.box(x, 0, -3, w, 0.25, 112, '#a7a397'); ground.box(x, 0.02, -3, w - 5, 0.27, 107, '#8c9a68');
    for (let b = 0; b < 3; b += 1) house(x + (rnd() - 0.5) * 8, -40 + b * 37, 34 + rnd() * 14, 22 + rnd() * 6, k === 1 || k === 6 ? 46 + rnd() * 20 : 12 + rnd() * 18);
    for (let b = -3; b <= 3; b += 1) trees.push([x + b * 9, 48, 0.6 + rnd() * 0.3]);
  });
  // Trees on the site itself
  [[-52, 38], [-46, 39], [-60, -10], [-57, 22], [52, 40], [53, 30], [52, 10], [51, -4], [52, -24], [53, -36], [-56, -28], [-55, -42], [-20, -44], [0, -46], [24, -46]].forEach(([x, z]) => trees.push([x, z, 0.65]));

  await shared.breathe();
  const groundMesh = ground.mesh(new THREE.MeshLambertMaterial({ vertexColors: true }), { receive: true });
  const roofMesh = roofs.mesh(new THREE.MeshLambertMaterial({ vertexColors: true }), { receive: true, cast: true });
  await shared.breathe();
  const frontMat = (k) => new THREE.MeshLambertMaterial({ vertexColors: true, ...tex.facadeTextures(k), emissive: '#ffffff', emissiveIntensity: 0 });
  const frontMats = [frontMat(0)]; await shared.breathe(); frontMats.push(frontMat(1)); await shared.breathe();
  groundMesh.renderOrder = 3; roofMesh.renderOrder = 1;
  scene.add(groundMesh, roofMesh, ...fronts.map((k, i) => k.mesh(frontMats[i], { cast: true })));

  await shared.breathe();
  // Main roads with lane lines
  const strip = (x, z, w, l, lanes, median, along) => {
    const g = new THREE.PlaneGeometry(w, l); const uv = g.attributes.uv; for (let k = 0; k < 4; k += 1) uv.setY(k, uv.getY(k) * (l / 24));
    g.rotateX(-Math.PI / 2); if (along) g.rotateY(Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tex.roadTexture(lanes, { median }) })); m.position.set(x, 0.06, z); m.receiveShadow = true; m.renderOrder = 2; scene.add(m);
  };
  strip(0, AVENUE.z, AVENUE.w, 1600, 6, true, true);
  [-STREET.x, STREET.x].forEach((x) => { strip(x, -300, STREET.w, 700, 2, false, false); strip(x, 330, STREET.w, 480, 2, false, false); });
  const paint = new Kit(); // crossings and stop lines
  [-STREET.x, STREET.x].forEach((x) => {
    paint.flat(x, 0.09, AVENUE.z, STREET.w, AVENUE.w, '#3d4148');
    for (let k = 0; k < 13; k += 1) [-11.5, 11.5].forEach((dx) => paint.flat(x + dx, 0.1, AVENUE.z - 14 + k * 2.34, 4.4, 1.05, '#eceae4'));
    for (let k = 0; k < 6; k += 1) [-19.5, 19.5].forEach((dz) => paint.flat(x - 5.6 + k * 2.25, 0.1, AVENUE.z + dz, 1.05, 4, '#eceae4'));
  });
  scene.add(paint.mesh(new THREE.MeshLambertMaterial({ vertexColors: true }), { receive: true }));

  await shared.breathe();
  // Street lamps
  const poles = new Kit(); const bulbs = new Kit();
  for (let x = -330; x <= 330; x += 30) [-1, 1].forEach((side) => {
    if (Math.abs(Math.abs(x) - STREET.x) < 12) return;
    const z = AVENUE.z + side * 17.4; poles.cyl(x, 0, z, 0.13, 9, '#2c3038'); poles.box(x, 8.9, z - side * 1.6, 0.16, 0.14, 3.3, '#2c3038'); bulbs.box(x, 8.74, z - side * 2.8, 0.45, 0.14, 1.1, '#ffffff'); lampSpots.push([x, z - side * 3.4, 15]);
  });
  for (let z = -330; z <= 46; z += 32) [-STREET.x, STREET.x].forEach((x) => { const px = x + (x < 0 ? 8 : -8); poles.cyl(px, 0, z, 0.12, 7.4, '#2c3038'); bulbs.box(px, 7.4, z, 0.6, 0.3, 0.6, '#ffffff'); lampSpots.push([px, z, 11]); });
  [[-34, 30], [-4, 34], [38, 36], [-52, 28], [44, 16], [44, -14]].forEach(([x, z]) => { poles.cyl(x, 0.2, z, 0.1, 4.6, '#2c3038'); bulbs.box(x, 4.8, z, 0.5, 0.4, 0.5, '#ffffff'); lampSpots.push([x, z, 9]); });
  // Traffic lights
  const signals = [];
  [-STREET.x, STREET.x].forEach((x) => [[-9.5, -17.5, 'z'], [9.5, 17.5, 'z'], [-9.5, 17.5, 'x'], [9.5, -17.5, 'x']].forEach(([dx, dz, axis]) => {
    poles.cyl(x + dx, 0, AVENUE.z + dz, 0.1, 5, '#2c3038'); poles.box(x + dx, 4.2, AVENUE.z + dz, 0.55, 1.5, 0.55, '#14171c');
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), new THREE.MeshBasicMaterial({ color: '#2f2' })); m.position.set(x + dx, 5, AVENUE.z + dz); m.matrixAutoUpdate = false; m.updateMatrix(); scene.add(m); signals.push({ m, axis });
  }));
  const bulbMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  scene.add(poles.mesh(new THREE.MeshLambertMaterial({ vertexColors: true }), { cast: true }), bulbs.mesh(bulbMat));
  const pools = new Kit(); lampSpots.forEach(([x, z, r]) => pools.flat(x, 0.34, z, r * 2, r * 2, '#ffb765'));
  [[16, 24, 30], [-26, 30, 26], [-50, 6, 18], [40, 0, 18]].forEach(([x, z, r]) => pools.flat(x, 0.36, z, r * 2, r * 1.5, '#ffc27a'));
  const poolMat = new THREE.MeshBasicMaterial({ vertexColors: true, map: shared.glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2 });
  const poolMesh = pools.mesh(poolMat); poolMesh.renderOrder = 15; scene.add(poolMesh);

  await shared.breathe();
  // Fewer trees far away, where nobody can tell
  for (let k = trees.length - 1; k >= 0; k -= 1) if (Math.hypot(trees[k][0], trees[k][1]) > 330 && k % 3) trees.splice(k, 1);
  // Trees: one shape drawn many times
  const crown = []; const r2 = seeded(5);
  const leafKit = new Kit(); const m4 = new THREE.Object3D();
  for (let k = 0; k < 18; k += 1) { const a = r2() * 6.28; const y = 3.2 + r2() * 3.6; const r = (0.7 + r2() * 1.1) * Math.sqrt(1 - ((y - 5) / 2.6) ** 2 * 0.7); leafKit.add(new THREE.PlaneGeometry(3.2, 3.2), '#ffffff', { x: Math.cos(a) * r, y, z: Math.sin(a) * r, rx: r2() * 3, ry: r2() * 6, rz: r2() * 6 }); }
  const leafGeo = leafKit.geometry(); const lp = leafGeo.attributes.position; const ln = leafGeo.attributes.normal; const lc = leafGeo.attributes.color; const t = new THREE.Vector3();
  for (let k = 0; k < lp.count; k += 1) { t.fromBufferAttribute(lp, k); t.y -= 4.4; const y = t.y; t.normalize(); t.y = Math.abs(t.y) * 0.6 + 0.35; t.normalize(); ln.setXYZ(k, t.x, t.y, t.z); const b = clamp(0.78 + y * 0.12, 0.5, 1.2); lc.setXYZ(k, b, b, b); }
  crown.push(leafGeo);
  const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshLambertMaterial({ map: tex.leafTexture(), alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true }), trees.length);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.24, 4, 5).translate(0, 2, 0), new THREE.MeshLambertMaterial({ color: '#6b5640' }), trees.length);
  const c = new THREE.Color();
  trees.forEach(([x, z, s], k) => { m4.position.set(x, 0.2, z); m4.rotation.y = r2() * 6; m4.scale.setScalar(s * 1.25); m4.updateMatrix(); leaves.setMatrixAt(k, m4.matrix); trunks.setMatrixAt(k, m4.matrix); leaves.setColorAt(k, c.setHSL(0.2 + r2() * 0.09, 0.32, 0.66 + r2() * 0.2)); });
  leaves.castShadow = true; leaves.receiveShadow = false; scene.add(leaves, trunks);

  await shared.breathe();
  // Palms on the plaza and the roof garden
  const frond = new THREE.PlaneGeometry(1.5, 4.4, 1, 5).translate(0, 2.2, 0); const fp = frond.attributes.position;
  for (let k = 0; k < fp.count; k += 1) { const y = fp.getY(k); fp.setXYZ(k, fp.getX(k), 0.95 * y - 0.17 * y * y, 0.93 * y); }
  frond.computeVertexNormals();
  const palmKit = new Kit(); for (let k = 0; k < 13; k += 1) palmKit.add(frond, k % 2 ? '#ffffff' : '#d9e4c4', { y: 6.2, ry: (k / 13) * 6.283, rx: k % 3 ? 0 : -0.35 });
  const pg = palmKit.geometry(); const pn = pg.attributes.normal; for (let k = 0; k < pn.count; k += 1) pn.setXYZ(k, pn.getX(k) * 0.3, 0.95, pn.getZ(k) * 0.3);
  const spots = [[-55, 36, 0.2], [-50, 41, 0.2], [-42, 36, 0.2], [-36, 40, 0.2], [-18, 42, 0.2], [-10, 40, 0.2], [51, 27, 0.2], [55, 36, 0.2], [48, 41, 0.2], [-58, 14, 0.2], [-57, -4, 0.2],
    [-34, 21, 26.6, 0.62], [-28, 21.3, 26.6, 0.7], [-17, 21.3, 26.6, 0.66], [-45, 12, 26.6, 0.66], [-45, -2, 26.6, 0.6], [-39, 20.6, 26.6, 0.55]];
  [-300, -260, -220, -180, -140, 140, 180, 220, 260, 300, -40, 0, 40].forEach((x) => spots.push([x, 51.2, 0.2, 0.8]));
  const palms = new THREE.InstancedMesh(pg, new THREE.MeshLambertMaterial({ map: tex.frondTexture(), alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: true }), spots.length);
  const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.17, 0.3, 6.3, 6).translate(0, 3.1, 0), new THREE.MeshLambertMaterial({ color: '#8b7256' }), spots.length);
  spots.forEach(([x, z, y, s = 1.05], k) => { m4.position.set(x, y, z); m4.rotation.y = k * 1.7; m4.scale.setScalar(s); m4.updateMatrix(); palms.setMatrixAt(k, m4.matrix); stems.setMatrixAt(k, m4.matrix); });
  palms.castShadow = stems.castShadow = true; scene.add(palms, stems);

  await shared.breathe();
  // The hills
  const n = 44; const m = 150; const pos = []; const col = []; const idx = []; const lights = [];
  const low = new THREE.Color('#7c9150'); const mid = new THREE.Color('#5a7440'); const rock = new THREE.Color('#8d8270'); const cc = new THREE.Color();
  for (let i = 0; i <= n; i += 1) for (let j = 0; j <= m; j += 1) {
    const r = 800 + 2300 * (i / n) ** 1.25; const a = (j / m) * 6.28318; const x = Math.cos(a) * r; const z = Math.sin(a) * r; const y = hillHeight(x, z, r) - 1.2;
    pos.push(x, y, z); cc.copy(low).lerp(mid, smooth(0, 120, y)).lerp(rock, smooth(170, 330, y + wave(x * 3, z * 3) * 80)); const b = 0.86 + rnd() * 0.28; col.push(cc.r * b, cc.g * b, cc.b * b);
    if (i && j) { const p = i * (m + 1) + j; idx.push(p - m - 2, p - 1, p - m - 1, p - m - 1, p - 1, p); }
    if (i > 1 && y < 130 && rnd() < 0.4) lights.push(x + rnd() * 40, y + 5, z + rnd() * 40);
  }
  const hills = new THREE.BufferGeometry(); hills.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hills.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  hills.setIndex(idx); hills.computeVertexNormals(); if (hills.attributes.normal.getY(400) < 0) { idx.reverse(); hills.setIndex(idx); hills.computeVertexNormals(); }
  const hillMesh = new THREE.Mesh(hills, new THREE.MeshLambertMaterial({ vertexColors: true })); hillMesh.matrixAutoUpdate = false; hillMesh.renderOrder = 4; scene.add(hillMesh);
  const village = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lights, 3)), new THREE.PointsMaterial({ color: '#ffc987', size: 2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false }));
  scene.add(village);

  return {
    signals, solids,
    setNight(k) {
      frontMats.forEach((f) => { f.emissiveIntensity = k * 0.85; }); poolMat.opacity = k * 0.62; poolMesh.visible = k > 0.03;
      bulbMat.color.set('#ffffff').lerp(new THREE.Color('#ffdca3'), k).multiplyScalar(mix(0.8, 1.6, k)); village.material.opacity = k * 0.9; village.visible = k > 0.03;
    },
  };
}
