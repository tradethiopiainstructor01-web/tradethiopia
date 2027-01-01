// Christmas night at Bete Giyorgis in Lalibela: the cross-shaped church in its deep courtyard,
// people in white with candles, priests under coloured umbrellas, and the star. The hour never
// changes, so light and shade are worked out once and the graphics card has very little to do.
import * as THREE from 'three';
import { Kit, clamp, mix, seeded, smooth } from '../tower/kit';
import { createSky } from '../tower/sky';
import { farRange, mistBand } from '../tower/nature';
import { toTexture } from '../tower/textures';
import { bushTexture, crownGeometry } from './art';

const DEEP = 12; const ARM = 2.75; const END = 6.3; // the church: 12 m high, arms 5.5 m wide, 12.6 m from end to end
const PIT = { x0: -13, x1: 13, z0: -12, z1: 14.5 };
const bumps = (x, z) => Math.sin(x * 0.9 + Math.sin(z * 0.7) * 1.6) * 0.5 + Math.sin(z * 1.7 + x * 0.6) * 0.3 + Math.sin(x * 3.1 - z * 2.3) * 0.2;
const cross = (o = 0) => { const a = ARM + o; const e = END + o; return [[-a, e], [a, e], [a, a], [e, a], [e, -a], [a, -a], [a, -e], [-a, -e], [-a, -a], [-e, -a], [-e, a], [-a, a]]; };
const inCross = (x, z, o = 0) => (Math.abs(x) < ARM + o && Math.abs(z) < END + o) || (Math.abs(x) < END + o && Math.abs(z) < ARM + o);

/** Stone: fine grain, chisel marks and long stains from the rain. */
const stoneTexture = () => {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d'); const r = seeded(71); g.fillStyle = '#d2d2d2'; g.fillRect(0, 0, 512, 512);
  const wrap = (x, y, s, draw) => [-512, 0, 512].forEach((dx) => [-512, 0, 512].forEach((dy) => { if (x + dx > -s && x + dx < 512 + s && y + dy > -s && y + dy < 512 + s) draw(x + dx, y + dy); }));
  for (let k = 0; k < 90; k += 1) { const s = 26 + r() * 70; const dark = r() > 0.5; wrap(r() * 512, r() * 512, s, (x, y) => { const b = g.createRadialGradient(x, y, 0, x, y, s); b.addColorStop(0, dark ? 'rgba(70,66,60,.2)' : 'rgba(255,250,235,.22)'); b.addColorStop(1, 'rgba(128,128,128,0)'); g.fillStyle = b; g.fillRect(x - s, y - s, s * 2, s * 2); }); }
  for (let k = 0; k < 2600; k += 1) { const x = r() * 512; const y = r() * 512; const l = 4 + r() * 11; g.strokeStyle = r() > 0.5 ? 'rgba(40,36,32,.16)' : 'rgba(255,255,255,.15)'; g.lineWidth = 1 + r(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 5, y + l); g.stroke(); }
  return toTexture(c, { repeat: true, aniso: 8 });
};

/** A flat piece with many small squares, so light can be painted on it. `at(u, v)` gives a point. */
const sheet = (nu, nv, at, uvAt) => {
  const pos = []; const uv = []; const idx = [];
  for (let j = 0; j <= nv; j += 1) for (let k = 0; k <= nu; k += 1) { pos.push(...at(k / nu, j / nv)); uv.push(...uvAt(k / nu, j / nv)); if (k && j) { const b = j * (nu + 1) + k; idx.push(b, b - nu - 2, b - nu - 1, b, b - 1, b - nu - 2); } }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
};

export async function createGenna({ renderer, shared: main, breathe, ready, isStopped }) {
  const scene = new THREE.Scene(); const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 4200); const sky = createSky(scene, renderer); const shared = { ...main, sky };
  sky.setHour(19.62, true); renderer.toneMappingExposure = 1.16; scene.remove(sky.sun, sky.sun.target, sky.fill); scene.fog.density = 0.0021; const r = seeded(107);
  const rock = new Kit(); const more = new Kit(); const lit = new Kit(); const plain = new Kit();

  // --- The ground around, rising to the hills behind -----------------------------------------
  const W = PIT.x1 - PIT.x0; const D = PIT.z1 - PIT.z0; const round = 2 * (W + D);
  const edge = (u) => { let s = u * round; if (s < W) return [PIT.x0 + s, PIT.z0, 0, -1]; s -= W; if (s < D) return [PIT.x1, PIT.z0 + s, 1, 0]; s -= D; if (s < W) return [PIT.x1 - s, PIT.z1, 0, 1]; s -= W; return [PIT.x0, PIT.z1 - Math.min(s, D), -1, 0]; };
  const height = (x, z) => { const d = Math.hypot(Math.max(0, Math.abs(x) - 13), Math.max(0, z - PIT.z1, PIT.z0 - z)); return bumps(x * 0.5, z * 0.5) * 0.16 * smooth(0, 3, d) + bumps(x * 0.07, z * 0.07) * 1.5 * smooth(8, 50, d) + smooth(16, 130, d) * mix(1, 15, smooth(20, -60, z)) * (0.75 + 0.35 * bumps(x * 0.018, z * 0.02)); };
  const far = (v) => 320 * v ** 3.1;
  const land = sheet(216, 64, (u, v) => { const [x, z, nx, nz] = edge(((u * round + W / 2) % round) / round); // starts in the middle of the far side
    const d = far(v); const cx = x - (PIT.x0 + PIT.x1) / 2; const cz = z - (PIT.z0 + PIT.z1) / 2; const l = Math.hypot(cx, cz); const k = smooth(0, 26, d); const px = x + mix(nx, cx / l, Math.max(k, 0.35)) * d; const pz = z + mix(nz, cz / l, Math.max(k, 0.35)) * d; return [px, height(px, pz), pz]; }, () => [0, 0]);
  { const p = land.attributes.position; for (let k = 0; k < p.count; k += 1) land.attributes.uv.setXY(k, p.getX(k) / 5, p.getZ(k) / 5); } { const n = land.attributes.normal; if (n.getY(5000) < 0) { land.setIndex([...land.index.array].reverse()); land.computeVertexNormals(); } } rock.add(land, '#a97b62');
  await breathe();

  // --- The courtyard ---------------------------------------------------------------------------
  const lean = (u, y) => (bumps(u * round * 0.35, y * 0.5) * 0.24 + Math.sin(u * 190) * 0.07) * smooth(0, 1.4, -y) * smooth(-DEEP, -DEEP + 1, y);
  const cliff = sheet(260, 26, (u, v) => { const [x, z, nx, nz] = edge(u); const y = -DEEP * v; const o = lean(u, y) - v * 0.3; return [x + nx * o, y, z + nz * o]; }, (u, v) => [(u * round) / 4, (-DEEP * v) / 4]); rock.add(cliff, '#9c6a52');
  { const a = rock.i; const from = a.length - cliff.index.count; for (let k = from; k < a.length; k += 3) { const q = a[k]; a[k] = a[k + 1]; a[k + 1] = q; } const first = rock.n.length - cliff.attributes.normal.count * 3; for (let k = first; k < rock.n.length; k += 1) rock.n[k] *= -1; }
  rock.add(sheet(52, 53, (u, v) => { const x = mix(PIT.x0 - 0.5, PIT.x1 + 0.5, u); const z = mix(PIT.z1 + 0.5, PIT.z0 - 0.5, v); return [x, -DEEP + bumps(x, z) * 0.05, z]; }, (u, v) => [(u * W) / 4, (v * D) / 4]), '#a07a62');
  { const a = rock.i; const count = 52 * 53 * 6; const from = a.length - count; const up = rock.n[rock.n.length - 2]; if (up < 0) { for (let k = from; k < a.length; k += 3) { const q = a[k]; a[k] = a[k + 1]; a[k + 1] = q; } for (let k = rock.n.length - 53 * 54 * 3; k < rock.n.length; k += 1) rock.n[k] *= -1; } }
  // Caves in the cliff, and the way in
  [[-13, -5, 1, 1.5, 2.2], [-13, 3.5, 1, 1.1, 1.7], [13, -3, -1, 1.3, 2], [13, 6, -1, 1.6, 2.3]].forEach(([x, z, s, w, h]) => { plain.box(x - s * 0.02, -DEEP, z, 0.9, h, w, '#1a100c'); plain.box(x + s * 0.3, -DEEP + h, z, 0.5, 0.28, w + 0.5, '#8a5d48'); }); plain.box(-8.4, -DEEP, -11.9, 1.9, 2.9, 1.1, '#2b1509'); plain.box(6.6, -DEEP, -11.9, 1.3, 2, 1.1, '#1a100c');

  // --- The church ------------------------------------------------------------------------------
  const taper = (y) => 0.16 * smooth(0, -DEEP, y); const tall = (y0, y1, out, color, kit = more, rows = 24) => {
    const c = cross(); for (let k = 0; k < 12; k += 1) { const [ax, az] = c[k]; const [bx, bz] = c[(k + 1) % 12]; const l = Math.hypot(bx - ax, bz - az); const nx = -(bz - az) / l; const nz = (bx - ax) / l; const n = Math.ceil(l / 0.34);
      const corner = (x, z, o) => [x + Math.sign(x) * o, z + Math.sign(z) * o]; kit.add(sheet(n, rows, (u, v) => { const y = mix(y0, y1, v); const o = out + taper(y); const [p, q] = corner(ax, az, o); const [s, t] = corner(bx, bz, o); return [mix(p, s, u), y, mix(q, t, u)]; }, (u, v) => [(u * l + k * 2.3) / 4, mix(y0, y1, v) / 4]), color); void nx; void nz; } };
  const WALL = '#b8735a'; tall(-DEEP, 0, 0, WALL); await breathe();
  // Level bands all round, as if built from beams and stone
  const band = (y, h, out, color = '#a9654d') => { const c = cross(out + taper(y)); const s = new THREE.Shape(c.map(([x, z]) => new THREE.Vector2(x, -z))); s.holes = [new THREE.Path(cross(-0.2).map(([x, z]) => new THREE.Vector2(x, -z)))]; more.add(new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, steps: 1 }).rotateX(-Math.PI / 2), color, { y }); };
  [[-0.34, 0.34, 0.1], [-3.95, 0.24, 0.1], [-4.6, 0.2, 0.07], [-7.7, 0.26, 0.11], [-8.3, 0.18, 0.06]].forEach(([y, h, o]) => band(y, h, o)); [[0, 1.5], [0.42, 1.12], [0.84, 0.74], [1.26, 0.36]].forEach(([y, o]) => band(-DEEP + y, 0.43, o, '#94604a'));
  // The roof: three crosses, one inside the other
  const ring = (o0, o1, y0, y1, color) => { const s = new THREE.Shape(cross(o0).map(([x, z]) => new THREE.Vector2(x, -z))); if (o1 !== null) s.holes = [new THREE.Path(cross(o1).map(([x, z]) => new THREE.Vector2(x, -z)))]; rock.add(new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2), color, { y: y0 }); };
  ring(0.02, null, -0.5, -0.42, '#8d5b45'); ring(0.1, -0.46, -0.42, 0.06, '#c98a68'); ring(-0.86, -1.3, -0.42, 0.02, '#c98a68'); ring(-1.7, -2.12, -0.42, -0.02, '#c98a68');
  // Windows: pointed ones above with light inside, closed ones below
  const faces = []; { const c = cross(); for (let k = 0; k < 12; k += 1) { const [ax, az] = c[k]; const [bx, bz] = c[(k + 1) % 12]; const l = Math.hypot(bx - ax, bz - az); faces.push({ x: (ax + bx) / 2, z: (az + bz) / 2, nx: -(bz - az) / l, nz: (bx - ax) / l, l }); } }
  faces.forEach((f) => { if (f.nx * f.x + f.nz * f.z < 0) { f.nx *= -1; f.nz *= -1; } });
  const arch = (w, h, grow = 0) => { const s = new THREE.Shape(); const q = w / 2 + grow; s.moveTo(-q, -grow); s.lineTo(q, -grow); s.lineTo(q, h * 0.56); s.bezierCurveTo(q * 1.05, h * 0.8, q * 0.3, h * 0.84, 0, h + grow * 1.6); s.bezierCurveTo(-q * 0.3, h * 0.84, -q * 1.05, h * 0.8, -q, h * 0.56); s.closePath(); return s; };
  const onWall = (f, side, y, out) => ({ x: f.x + f.nx * (out + taper(y)) + f.nz * side, y, z: f.z + f.nz * (out + taper(y)) - f.nx * side, ry: Math.atan2(f.nx, f.nz) });
  faces.forEach((f, k) => {
    const wide = f.l > 4; const sides = [0];
    sides.forEach((s) => { const frame = arch(0.72, 1.55, 0.2); frame.holes = [new THREE.Path(arch(0.72, 1.55).getPoints(10))]; more.add(new THREE.ExtrudeGeometry(frame, { depth: 0.16, bevelEnabled: false, curveSegments: 10 }), '#c4846a', onWall(f, s, -2.95, 0)); lit.add(new THREE.ShapeGeometry(arch(0.72, 1.55), 10), k % 3 === 1 ? '#ffb453' : '#ffa23f', onWall(f, s, -2.95, 0.02)); const bar = onWall(f, s, -2.95, 0.05); plain.box(bar.x, -2.95, bar.z, 0.07, 1.5, 0.07, '#3a1d10', bar.ry); plain.box(bar.x, -2.35, bar.z, 0.74, 0.07, 0.07, '#3a1d10', bar.ry); });
    if (k !== 0) (wide ? [-1.5, 1.5] : [0]).forEach((s) => { const a = onWall(f, s, -6.9, 0.03); more.box(a.x, -6.95, a.z, 1.02, 1.5, 0.2, '#c4846a', a.ry); const b = onWall(f, s, -6.9, 0.1); more.box(b.x, -6.75, b.z, 0.62, 1.1, 0.16, '#7c4c3a', b.ry); [-0.42, 0.42].forEach((q) => [-6.9, -5.68].forEach((y) => { const c = onWall(f, s + q, y, 0.1); more.box(c.x, y, c.z, 0.2, 0.2, 0.3, '#c98a70', c.ry); })); });
  });
  // The door, on the front, with its steps
  { const f = faces[0]; const a = onWall(f, 0, -DEEP, 0.1); more.box(a.x, -10.3, a.z, 2.1, 3.2, 0.34, '#c4846a', a.ry); lit.box(a.x, -10.25, a.z + 0.16, 1.24, 2.5, 0.06, '#ffa845', a.ry); plain.box(a.x - 0.5, -10.25, a.z + 0.26, 0.5, 2.5, 0.06, '#4a2615', a.ry + 0.5); [-0.84, 0.84].forEach((q) => [-9.9, -7.75].forEach((y) => more.box(a.x + q, y, a.z + 0.14, 0.26, 0.26, 0.34, '#c98a70'))); for (let k = 0; k < 6; k += 1) more.box(0, -DEEP, 7.1 + k * 0.36, 2.7, 1.7 - k * 0.28, 0.4, '#a06a54'); }
  await breathe(); if (isStopped()) return null;

  // --- People in white ---------------------------------------------------------------------------
  const people = []; const free = (x, z, y, gap) => people.every((p) => Math.abs(p.y - y) > 2 || (p.x - x) ** 2 + (p.z - z) ** 2 > gap * gap);
  const stand = (n, pick, gap = 0.72) => { for (let k = 0, tries = 0; k < n && tries < n * 14; tries += 1) { const [x, z, y, look] = pick(); if (!free(x, z, y, gap)) continue; people.push({ x, z, y, ry: look + (r() - 0.5) * 0.6, s: 0.9 + r() * 0.2, candle: r() < 0.72, k: people.length }); k += 1; } };
  const to = (x, z) => Math.atan2(-x, -z); // towards the church
  stand(150, () => { const u = r() * 0.27; const [x, z] = edge(u * (W / round) / 0.27); const q = 0.75 + r() ** 1.7 * 9; return [x, z - q, height(x, z - q), to(x, z)]; });
  stand(64, () => { const q = 0.75 + r() ** 1.5 * 7; const z = mix(-12, 11, r()); return [PIT.x0 - q, z, height(PIT.x0 - q, z), to(-20, z)]; }); stand(64, () => { const q = 0.75 + r() ** 1.5 * 7; const z = mix(-12, 11, r()); return [PIT.x1 + q, z, height(PIT.x1 + q, z), to(20, z)]; });
  stand(125, () => { let x; let z; do { x = mix(-12, 12, r()); z = mix(-10.5, 13, r()); } while (inCross(x, z, 2.1) || (Math.abs(x) < 1.7 && z > 0 && z < 10.4)); return [x, z, -DEEP, to(x, z)]; });
  stand(70, () => { const x = mix(-60, 60, r()); const z = mix(-24, -62, r()); return [x, z, height(x, z), to(x, z)]; }, 1.3); // coming down the hill
  for (let k = 0; k < 12; k += 1) people.push({ x: k % 2 ? 1.05 : -1.05, z: 7.3 + Math.floor(k / 2) * 0.62, y: -DEEP + Math.max(0, 1.7 - Math.floor(k / 2) * 0.49), ry: Math.PI, s: 1, candle: true, k: 900 + k });
  const priests = [[-10.4, 9.9, -DEEP, '#b3202c'], [-4, 10.5, -DEEP, '#1f4fa3'], [4.2, 10.3, -DEEP, '#d9a025'], [9.6, 8.6, -DEEP, '#2f7a4a'], [-7.2, -13.4, 0, '#6b2d86'], [-2.4, -13.2, 0, '#b3202c'], [2.9, -13.5, 0, '#1f4fa3'], [7.9, -13.2, 0, '#d9a025'], [-14.2, -3.4, 0, '#2f7a4a'], [14.3, -5.2, 0, '#b3202c'], [-14.3, 4.6, 0, '#d9a025'], [14.4, 3.2, 0, '#6b2d86']];
  priests.forEach(([x, z, y], k) => { for (let q = people.length - 1; q >= 0; q -= 1) { const p = people[q]; if (Math.abs(p.y - y) < 2 && Math.hypot(p.x - x, p.z - z) < 0.85) people.splice(q, 1); } people.push({ x, z, y, ry: to(x, z), s: 1.06, candle: false, priest: true, k: 950 + k }); });

  // --- Light: a blue night, the moon, and the candles ------------------------------------------
  const cells = new Map(); people.forEach((p) => { if (!p.candle) return; const id = `${Math.round(p.x / 3)},${Math.round(p.z / 3)},${p.y < -6}`; const c = cells.get(id) || { x: 0, y: 0, z: 0, n: 0 }; c.x += p.x; c.y += p.y + 1.25; c.z += p.z; c.n += 1; cells.set(id, c); });
  const lamps = [...cells.values()].map((c) => ({ x: c.x / c.n, y: c.y / c.n, z: c.z / c.n, n: Math.min(c.n, 5) * 0.62 })); lamps.push({ x: 0, y: -9.2, z: 8.2, n: 3.4 }, { x: -8.4, y: -10.6, z: -10.6, n: 2.6 }); faces.forEach((f) => lamps.push({ x: f.x + f.nx * 0.9, y: -2.2, z: f.z + f.nz * 0.9, n: 0.75 }));
  const moon = new THREE.Vector3(-0.5, 0.78, 0.46).normalize(); const inPit = (x, z) => x > PIT.x0 && x < PIT.x1 && z > PIT.z0 && z < PIT.z1;
  const dark = (x, y, z) => { for (let t = 0.5; t < 16; t += 0.7) { const yy = y + moon.y * t; if (yy > 0.02) return 0; const xx = x + moon.x * t; const zz = z + moon.z * t; if (!inPit(xx, zz) || inCross(xx, zz)) return 1; } return 0; };
  const light = (x, y, z, nx, ny, nz, out) => {
    const deep = y < -0.3 && inPit(x, z) ? clamp(1 + (y / DEEP) * 0.62, 0.3, 1) : 1; const near = y < -0.7 && inCross(x, z, 1.6) && ny > 0.5 ? 0.72 : 1; const sky_ = (0.55 + 0.45 * ny) * deep * near; const m = Math.max(0, nx * moon.x + ny * moon.y + nz * moon.z); const sun = m > 0 && !dark(x + nx * 0.1, y + ny * 0.1, z + nz * 0.1) ? m * 0.62 : 0;
    let warm = 0; for (let k = 0; k < lamps.length; k += 1) { const l = lamps[k]; const dx = l.x - x; const dy = l.y - y; const dz = l.z - z; const d2 = dx * dx + dy * dy + dz * dz; if (d2 > 90) continue; const d = Math.sqrt(d2) + 0.01; const face = (dx * nx + dy * ny + dz * nz) / d; if (face > -0.25) warm += (l.n * (0.25 + 0.75 * Math.max(0, face)) * (1 - d2 / 90) ** 2) / (d2 + 1.3); }
    warm = 1.9 * (1 - Math.exp(-warm * 0.95)); out[0] = sky_ * 0.34 + sun * 0.5 + warm * 1.12; out[1] = sky_ * 0.39 + sun * 0.6 + warm * 0.62; out[2] = sky_ * 0.6 + sun * 0.86 + warm * 0.26; return out;
  };
  const rgb = [0, 0, 0];
  const bake = async (kit, patchy) => {
    const { p, n, c } = kit; for (let k = 0; k < p.length; k += 3) {
      light(p[k], p[k + 1], p[k + 2], n[k], n[k + 1], n[k + 2], rgb); let t = 1; let green = 0;
      if (patchy) { const b = bumps(p[k] * 0.7 + p[k + 1] * 0.9, p[k + 2] * 0.7 - p[k + 1] * 0.4); t = 1 + b * 0.16; green = smooth(0.25, 0.85, bumps(p[k] * 0.33 + 4, p[k + 2] * 0.33 + p[k + 1] * 0.25)) * 0.3; const d = Math.hypot(p[k], p[k + 2]); if (p[k + 1] > -0.3 && d > 20) green = Math.max(green, smooth(20, 60, d) * 0.75); }
      c[k] *= rgb[0] * t * (1 - green * 0.42); c[k + 1] *= rgb[1] * t * (1 + green * 0.1); c[k + 2] *= rgb[2] * t * (1 - green * 0.28); if (k % 24000 === 0) await breathe(); // eslint-disable-line no-await-in-loop
    }
  };
  await bake(rock, true); await bake(more, true); await bake(plain); if (isStopped()) return null;
  const stone = stoneTexture(); const basic = (o = {}) => new THREE.MeshBasicMaterial({ vertexColors: true, ...o }); [[rock, basic({ map: stone })], [more, basic({ map: stone, side: THREE.DoubleSide })], [plain, basic()], [lit, basic({ side: THREE.DoubleSide, toneMapped: false })]].forEach(([k, m]) => scene.add(k.mesh(m)));

  // A person: a long white dress, the shawl over head and shoulders with a coloured edge, a candle
  const robe = (priest) => {
    const k = new Kit(); const spin = (pts, seg = 12) => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), seg); k.add(spin([[0.235, 0], [0.225, 0.3], [0.19, 0.75], [0.2, 1.05]]), '#dcd9d2', { sz: 0.82 }); k.add(spin([[0.228, 0.05], [0.226, 0.13]]), priest ? '#d9a025' : '#b9772c', { sz: 0.84, sx: 1.02 });
    k.add(spin([[0.275, 0.72], [0.262, 0.98], [0.235, 1.2], [0.13, 1.36], [0.1, 1.42]]), priest ? '#f6efdc' : '#ffffff', { sz: 0.84 }); k.add(spin([[0.279, 0.72], [0.274, 0.79]]), priest ? '#b3202c' : '#d08a2e', { sz: 0.85 }); k.add(new THREE.SphereGeometry(0.108, 10, 8), '#5b3825', { y: 1.5, z: -0.028, sy: 1.16 });
    if (priest) { k.add(spin([[0.112, 1.55], [0.125, 1.6], [0.12, 1.71], [0.02, 1.73]], 12), '#ffffff'); k.cyl(0.25, 0.3, -0.16, 0.014, 2.15, '#c9a24a'); } else k.add(new THREE.SphereGeometry(0.135, 11, 8, 0, 6.3, 0, 1.9).rotateX(0.42), '#ffffff', { y: 1.515, z: 0.028, sy: 1.12 });
    [-1, 1].forEach((s) => k.add(new THREE.CapsuleGeometry(0.045, 0.24, 2, 6).rotateX(1.15), '#f3f0e9', { x: s * 0.13, y: 1.1, z: -0.24, ry: s * 0.4 })); if (!priest) k.cyl(0, 1.12, -0.37, 0.013, 0.17, '#fff3d0');
    for (let q = 0; q < k.p.length; q += 3) { const fold = 1 + 0.09 * Math.sin(Math.atan2(k.p[q], k.p[q + 2]) * 9); const b = (0.62 + 0.38 * clamp(k.p[q + 1] / 1.3)) * (0.8 + 0.2 * k.n[q + 1]) * fold; const glow = priest ? 0.25 : clamp(-k.n[q + 2]) * smooth(0.55, 1.15, k.p[q + 1]); k.c[q] *= b * (1 + glow * 1.5); k.c[q + 1] *= b * (1 + glow * 0.75); k.c[q + 2] *= b * (1 + glow * 0.1); }
    return k.geometry();
  };
  const sway = (m) => { m.onBeforeCompile = (s) => { s.uniforms.uTime = shared.time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\n float sw = instanceMatrix[3].x * 2.3 + instanceMatrix[3].z * 1.7; transformed.x += sin(uTime * 1.1 + sw) * 0.022 * position.y; transformed.z += sin(uTime * 0.8 + sw * 1.6) * 0.012 * position.y;'); }; m.customProgramCacheKey = () => 'genna-sway'; return m; };
  const spot = new THREE.Object3D(); const ink = new THREE.Color(); const crowd = (list, geo) => { const m = new THREE.InstancedMesh(geo, sway(basic()), list.length); m.frustumCulled = false; list.forEach((p, k) => { spot.position.set(p.x, p.y, p.z); spot.rotation.set(0, p.ry, 0); spot.scale.setScalar(p.s); spot.updateMatrix(); m.setMatrixAt(k, spot.matrix); light(p.x, p.y + 1, p.z, 0, 0.6, 0, rgb); for (let q = 0; q < 3; q += 1) rgb[q] *= 0.72; const own = p.candle ? 0.24 : 0; const t = 0.84 + ((p.k * 37) % 17) / 90; m.setColorAt(k, ink.setRGB((rgb[0] + own) * t, (rgb[1] + own * 0.66) * t, (rgb[2] + own * 0.34) * t)); }); scene.add(m); return m; };
  crowd(people.filter((p) => !p.priest), robe(false)); crowd(people.filter((p) => p.priest), robe(true));
  // The umbrellas of the priests: velvet and gold
  const shade = new Kit(); priests.forEach(([x, z, y, color]) => { const a = to(x, z); const px = x + Math.cos(a) * 0.26; const pz = z - Math.sin(a) * 0.26; const top = y + 2.6; const pts = [[0, 0.44], [0.3, 0.4], [0.62, 0.27], [0.86, 0.06], [0.88, 0]].map(([q, h]) => new THREE.Vector2(q, h)); shade.add(new THREE.LatheGeometry(pts, 16), color, { x: px, y: top, z: pz }); shade.add(new THREE.CylinderGeometry(0.885, 0.9, 0.13, 32, 1, true), '#f0c04a', { x: px, y: top - 0.05, z: pz }); shade.add(new THREE.TorusGeometry(0.6, 0.018, 5, 28).rotateX(Math.PI / 2), '#f0c04a', { x: px, y: top + 0.29, z: pz }); shade.add(new THREE.SphereGeometry(0.06, 8, 6), '#f0c04a', { x: px, y: top + 0.49, z: pz }); });
  for (let k = 0; k < shade.p.length; k += 3) { light(shade.p[k], shade.p[k + 1], shade.p[k + 2], shade.n[k], shade.n[k + 1], shade.n[k + 2], rgb); for (let q = 0; q < 3; q += 1) shade.c[k + q] *= rgb[q] * 1.15 + 0.24; } scene.add(shade.mesh(basic({ side: THREE.DoubleSide }))); await breathe();

  // Flames: each flickers in its own way
  const flames = []; const kind = []; people.forEach((p) => { if (!p.candle) return; flames.push(p.x - Math.sin(p.ry) * 0.37 * p.s, p.y + 1.34 * p.s, p.z - Math.cos(p.ry) * 0.37 * p.s); kind.push(1); }); faces.forEach((f) => { flames.push(f.x + f.nx * 0.35, -2.2, f.z + f.nz * 0.35); kind.push(4.2); }); flames.push(0, -9, 6.9); kind.push(7.5);

  // --- The village on the hill ------------------------------------------------------------------
  const huts = new Kit(); const windows = new Kit(); const homes = [[-34, -46], [-23, -52], [-46, -58], [-12, -60], [3, -56], [17, -51], [29, -58], [41, -49], [54, -60], [-60, -44], [10, -74], [-30, -78], [34, -80], [-52, -84], [62, -82]];
  homes.forEach(([x, z], k) => { const y = height(x, z) - 0.3; const s = 0.92 + (k % 4) * 0.12; const two = k % 3 === 0; const h = (two ? 4.3 : 2.5) * s; huts.add(new THREE.CylinderGeometry(2.3 * s, 2.45 * s, h, 20), '#8f6a55', { x, y: y + h / 2, z }); huts.add(new THREE.ConeGeometry(3.25 * s, 2.3 * s, 20, 1, true), '#7c6a4c', { x, y: y + h + 1 * s, z }); const face = Math.atan2(-x, -z + 10); [-0.5, 0.42].forEach((a, q) => { const b = face + a; windows.box(x + Math.sin(b) * 2.36 * s, y + (two && q ? h - 1.5 : 0.8), z + Math.cos(b) * 2.36 * s, 0.62, q ? 0.8 : 1.5, 0.16, '#ffb04d', b); }); flames.push(x + Math.sin(face) * 3, y + 1.5, z + Math.cos(face) * 3); kind.push(6.5); });
  const trees = []; for (let k = 0; k < 46; k += 1) { const x = mix(-95, 95, r()); const z = mix(-38, -120, r()); if (homes.some(([a, b]) => Math.hypot(a - x, b - z) < 5)) continue; const y = height(x, z); const h = 5 + r() * 6; huts.cyl(x, y - 0.5, z, 0.16, h * 0.4, '#4b3a2e'); trees.push([x, y + h * 0.62, z, h / 6.4, k, h]); }
  await bake(huts); scene.add(huts.mesh(basic({ side: THREE.DoubleSide })), windows.mesh(basic({ toneMapped: false }))); if (isStopped()) return null;
  const wood = new THREE.InstancedMesh(crownGeometry(34, 2.5, 4.6, 2.1, 9), new THREE.MeshBasicMaterial({ map: bushTexture(false), alphaTest: 0.42, side: THREE.DoubleSide }), trees.length); wood.frustumCulled = false; trees.forEach(([x, y, z, s, a], k) => { spot.position.set(x, y, z); spot.rotation.set(0, a, 0); spot.scale.set(s * 0.85, s, s * 0.85); spot.updateMatrix(); wood.setMatrixAt(k, spot.matrix); light(x, y, z + 2, 0, 0.7, 0.4, rgb); wood.setColorAt(k, ink.setRGB(rgb[0] * 0.95, rgb[1] * 0.62, rgb[2] * 0.95)); }); scene.add(wood);
  // Lines of small flags across the far side
  const flags = new Kit(); const poles = [[-17, -15], [-6, -17.5], [6, -17.5], [17, -15]]; poles.forEach(([x, z]) => flags.cyl(x, height(x, z), z, 0.05, 5.2, '#6b4a34')); for (let k = 0; k < 3; k += 1) { const [ax, az] = poles[k]; const [bx, bz] = poles[k + 1]; for (let q = 1; q < 26; q += 1) { const t = q / 26; const y = 4.9 - Math.sin(t * Math.PI) * 0.95; flags.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-0.17, 0, 0, 0.17, 0, 0, 0, -0.42, 0], 3)).setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)), ['#2f9a55', '#f2c431', '#d1333b'][q % 3], { x: mix(ax, bx, t), y, z: mix(az, bz, t), ry: Math.atan2(az - bz, bx - ax), rx: Math.sin(q * 1.9) * 0.25 }); } }
  for (let k = 0; k < flags.c.length; k += 3) { flags.c[k] *= 0.72; flags.c[k + 1] *= 0.6; flags.c[k + 2] *= 0.62; } scene.add(flags.mesh(basic({ side: THREE.DoubleSide })));

  const fire = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(flames, 3)).setAttribute('kind', new THREE.Float32BufferAttribute(kind, 1)), new THREE.ShaderMaterial({ uniforms: { uTime: shared.time, uPixels: main.pixels, uGlow: { value: main.glow } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute float kind; uniform float uTime, uPixels; varying float vA; varying float vK; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); float f = position.x * 7.1 + position.z * 3.3; vA = (0.82 + 0.13 * sin(uTime * 9.0 + f) + 0.09 * sin(uTime * 17.0 + f * 2.0)); vK = kind; gl_PointSize = clamp(0.95 * sqrt(kind) * uPixels * projectionMatrix[1][1] * 0.5 / -p.z, 3.0, 220.0); gl_Position = projectionMatrix * p; }',
    fragmentShader: `uniform sampler2D uGlow; varying float vA; varying float vK; void main(){ vec2 q = gl_PointCoord - 0.5; float d = length(q); float soft = pow(max(0.0, 1.0 - d * 2.0), 2.2); float core = vK < 1.5 ? smoothstep(0.1, 0.03, length(q * vec2(1.7, 1.0))) : 0.0; vec3 c = vec3(1.0, 0.56, 0.18) * soft * (vK < 1.5 ? 0.5 : 0.3) * vA + vec3(1.0, 0.86, 0.5) * core; gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n }` })); fire.frustumCulled = false; fire.renderOrder = 20; scene.add(fire);

  // --- Mountains, mist and the star --------------------------------------------------------------
  scene.add(farRange({ sky, radius: 1500, height: 150, seed: 12, strength: 0.95 }), farRange({ sky, radius: 1050, height: 80, seed: 31, strength: 0.9 })); [[330, 46, 0.1, -2, 0.5], [170, 20, 0.5, 2, 0.3]].forEach(([d, h, lift, y, a]) => { const m = mistBand(shared, d, h, { lift, y }); m.userData.mist.value = a; scene.add(m); });
  const star = new THREE.Mesh(new THREE.PlaneGeometry(250, 250), new THREE.ShaderMaterial({ uniforms: { uTime: shared.time }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vP; void main(){ vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vP; uniform float uTime; void main(){ float d = length(vP); float ray = exp(-abs(vP.x) * 70.0) * smoothstep(1.0, 0.0, abs(vP.y) * 1.02) + exp(-abs(vP.y) * 70.0) * smoothstep(0.62, 0.0, abs(vP.x)); vec2 q = mat2(0.707, -0.707, 0.707, 0.707) * vP; ray += 0.4 * (exp(-abs(q.x) * 90.0) * smoothstep(0.34, 0.0, abs(q.y)) + exp(-abs(q.y) * 90.0) * smoothstep(0.34, 0.0, abs(q.x))); float a = ray * (0.6 + 0.08 * sin(uTime * 1.3)) + exp(-d * 30.0) * 1.6 + exp(-d * 6.0) * 0.16 * smoothstep(1.0, 0.5, d); gl_FragColor = vec4(vec3(1.0, 0.95, 0.8) * a, 1.0); }' })); star.renderOrder = 15; star.frustumCulled = false; scene.add(star);

  // --- Looking at it -------------------------------------------------------------------------------
  let t = 0; const aim = new THREE.Vector3();
  const tick = (dt, aspect, mouse) => {
    t += dt; sky.tick(t); const tallScreen = aspect < 0.8; const a = -0.2 + Math.sin(t * 0.055) * 0.2 + mouse.sx * 0.05; const d = tallScreen ? 31 : 25.5; const y = 10.4 + Math.sin(t * 0.041 + 1) * 0.8 - mouse.sy * 0.5;
    camera.position.set(Math.sin(a) * d, y, Math.cos(a) * d + 1); aim.set(0, 1.9, -2); camera.fov = tallScreen ? 66 : 59; camera.setViewOffset(1000 * aspect, 1000, tallScreen ? 0 : 70 * aspect, 0, 1000 * aspect, 1000); camera.lookAt(aim); const b = (tallScreen ? 0 : 0.33) - a * 0.8; star.position.set(camera.position.x + Math.sin(b) * 950, camera.position.y + (tallScreen ? 250 : 138), camera.position.z - Math.cos(b) * 950); star.quaternion.copy(camera.quaternion); return { light: 1 };
  };
  tick(0, 1.7, { sx: 0, sy: 0 }); await renderer.compileAsync(scene, camera).catch(() => {}); await ready(); if (isStopped()) return null; renderer.render(scene, camera); await ready();
  return { scene, camera, tick };
}
