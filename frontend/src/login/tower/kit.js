// Small geometry helpers. Everything that never moves is merged into a few big meshes,
// so the whole city costs the graphics card only a handful of draw calls.
import * as THREE from 'three';

const tmpM = new THREE.Matrix4();
const tmpN = new THREE.Matrix3();
const v = new THREE.Vector3();
const col = new THREE.Color();

/** Repeatable random numbers: the same city on every visit. */
export const seeded = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Collects many shapes, each with its own colour, into one mesh. */
export class Kit {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }

  add(geo, color = '#ffffff', { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
    tmpM.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
    tmpN.getNormalMatrix(tmpM);
    col.set(color);
    const { position, normal, uv } = geo.attributes;
    const base = this.p.length / 3;
    for (let k = 0; k < position.count; k += 1) {
      v.fromBufferAttribute(position, k).applyMatrix4(tmpM); this.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(normal, k).applyMatrix3(tmpN).normalize(); this.n.push(v.x, v.y, v.z);
      this.u.push(uv ? uv.getX(k) : 0, uv ? uv.getY(k) : 0);
      this.c.push(col.r, col.g, col.b);
    }
    if (geo.index) for (let k = 0; k < geo.index.count; k += 1) this.i.push(base + geo.index.getX(k));
    else for (let k = 0; k < position.count; k += 1) this.i.push(base + k);
    return this;
  }

  /** A box standing on `y`. */
  box(x, y, z, w, h, d, color, ry = 0) { return this.add(UNIT_BOX, color, { x, y: y + h / 2, z, ry, sx: w, sy: h, sz: d }); }

  /** A flat rectangle lying on the ground. */
  flat(x, y, z, w, d, color, ry = 0) { return this.add(UNIT_FLAT, color, { x, y, z, ry, sx: w, sz: d }); }

  cyl(x, y, z, r, h, color, r2 = r) { return this.add(new THREE.CylinderGeometry(r2, r, h, 14), color, { x, y: y + h / 2, z }); }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    return g;
  }

  mesh(material, { cast = false, receive = false } = {}) {
    const m = new THREE.Mesh(this.geometry(), material);
    m.castShadow = cast; m.receiveShadow = receive; m.matrixAutoUpdate = false;
    return m;
  }
}
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_FLAT = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

/**
 * The outline of a building with rounded corners. It starts at the middle of the back and
 * runs left, front, right, so on the front `s` grows from left to right.
 */
export function roundedPath(cx, cz, w, d, { fl, fr, br, bl }) {
  const pts = [];
  const corner = (x, z, r, from) => {
    const steps = Math.max(3, Math.ceil(r * 1.1));
    for (let k = 0; k <= steps; k += 1) {
      const a = from - (k / steps) * (Math.PI / 2);
      const nx = Math.cos(a); const nz = Math.sin(a);
      pts.push({ x: x + nx * r, z: z + nz * r, nx, nz });
    }
  };
  const L = cx - w / 2; const R = cx + w / 2; const B = cz - d / 2; const F = cz + d / 2;
  pts.push({ x: cx, z: B, nx: 0, nz: -1 });
  corner(L + bl, B + bl, bl, -Math.PI / 2);
  corner(L + fl, F - fl, fl, Math.PI);
  corner(R - fr, F - fr, fr, Math.PI / 2);
  corner(R - br, B + br, br, 0);
  pts.push({ x: cx, z: B, nx: 0, nz: -1 });
  let s = 0;
  pts.forEach((p, k) => { if (k) s += Math.hypot(p.x - pts[k - 1].x, p.z - pts[k - 1].z); p.s = s; });
  return {
    pts, length: s,
    // Distance along the outline to the middle of the front.
    front: pts.reduce((best, p) => (p.nz > 0.999 ? [...best, p.s] : best), []).reduce((a, b, k, all) => a + b / all.length, 0),
    at(q) {
      const t = clamp(q, 0, s);
      let k = 1; while (k < pts.length - 1 && pts[k].s < t) k += 1;
      const a = pts[k - 1]; const b = pts[k]; const f = b.s === a.s ? 0 : (t - a.s) / (b.s - a.s);
      const nx = mix(a.nx, b.nx, f); const nz = mix(a.nz, b.nz, f); const l = Math.hypot(nx, nz) || 1;
      return { x: mix(a.x, b.x, f), z: mix(a.z, b.z, f), nx: nx / l, nz: nz / l, s: t };
    },
  };
}

const samples = (path, s0, s1) => [path.at(s0), ...path.pts.filter((p) => p.s > s0 + 0.01 && p.s < s1 - 0.01), path.at(s1)];

/** A wall standing on the outline. uv is 0..1 over the wall, or metres when `metres` is set. */
export function wall(path, y0, y1, { out = 0, s0 = 0, s1 = path.length, metres = false } = {}) {
  const row = samples(path, s0, s1);
  const pos = []; const nor = []; const uv = []; const tan = []; const idx = [];
  row.forEach((p, k) => {
    [y0, y1].forEach((y, j) => {
      pos.push(p.x + p.nx * out, y, p.z + p.nz * out); nor.push(p.nx, 0, p.nz); tan.push(p.nz, 0, -p.nx);
      uv.push(metres ? p.s : (p.s - s0) / (s1 - s0), metres ? y - y0 : j);
    });
    if (k) { const a = (k - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('tangentDir', new THREE.Float32BufferAttribute(tan, 3));
  g.setIndex(idx);
  return g;
}

/** Pulls a small outline ([out, y] points) around the building: floor edges, bands, kerbs. */
export function sweep(path, profile, { s0 = 0, s1 = path.length } = {}) {
  const row = samples(path, s0, s1);
  const pos = []; const uv = []; const idx = [];
  const n = typeof profile === 'function' ? profile(row[0]).length : profile.length;
  row.forEach((p, k) => {
    (typeof profile === 'function' ? profile(p) : profile).forEach(([o, y], j) => {
      pos.push(p.x + p.nx * o, y, p.z + p.nz * o); uv.push(p.s, j);
      if (k && j) { const a = (k - 1) * n + j - 1; const b = k * n + j - 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A flat lid on the outline, facing up. */
export function lid(path, y, out = 0) {
  const pos = []; const nor = []; const uv = []; const idx = [];
  const c = path.pts.reduce((a, p) => ({ x: a.x + p.x / path.pts.length, z: a.z + p.z / path.pts.length }), { x: 0, z: 0 });
  [c, ...path.pts].forEach((p, k) => {
    const x = p.x + (k ? p.nx * out : 0); const z = p.z + (k ? p.nz * out : 0);
    pos.push(x, y, z); nor.push(0, 1, 0); uv.push(x, z);
    if (k > 1) idx.push(0, k - 1, k);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// Block letters for the building's own signs, drawn on a 5 x 7 grid, so no font is downloaded.
const GLYPHS = {
  T: [[[0, 7], [5, 7], [5, 5.7], [3.2, 5.7], [3.2, 0], [1.8, 0], [1.8, 5.7], [0, 5.7]]],
  R: [[[0, 0], [0, 7], [3.4, 7], [4.8, 6], [4.8, 4], [3.6, 3], [5, 0], [3.5, 0], [2.3, 2.7], [1.4, 2.7], [1.4, 0]], [[1.4, 5.8], [3, 5.8], [3.4, 5.4], [3.4, 4.4], [3, 3.9], [1.4, 3.9]]],
  A: [[[0, 0], [1.9, 7], [3.3, 7], [5.2, 0], [3.8, 0], [3.4, 1.5], [1.8, 1.5], [1.4, 0]], [[2.1, 2.7], [3.1, 2.7], [2.6, 4.9]]],
  D: [[[0, 0], [0, 7], [3, 7], [4.8, 5.4], [4.8, 1.6], [3, 0]], [[1.4, 1.3], [2.6, 1.3], [3.4, 2.1], [3.4, 4.9], [2.6, 5.7], [1.4, 5.7]]],
  E: [[[0, 0], [0, 7], [4.4, 7], [4.4, 5.7], [1.4, 5.7], [1.4, 4.2], [4, 4.2], [4, 2.9], [1.4, 2.9], [1.4, 1.3], [4.4, 1.3], [4.4, 0]]],
  H: [[[0, 0], [0, 7], [1.4, 7], [1.4, 4.2], [3.5, 4.2], [3.5, 7], [4.9, 7], [4.9, 0], [3.5, 0], [3.5, 2.9], [1.4, 2.9], [1.4, 0]]],
  I: [[[0, 0], [0, 7], [1.4, 7], [1.4, 0]]],
  O: [[[1.5, 0], [0, 1.5], [0, 5.5], [1.5, 7], [3.7, 7], [5.2, 5.5], [5.2, 1.5], [3.7, 0]], [[2, 1.3], [3.2, 1.3], [3.8, 2], [3.8, 5], [3.2, 5.7], [2, 5.7], [1.4, 5], [1.4, 2]]],
  P: [[[0, 0], [0, 7], [3.4, 7], [4.8, 5.9], [4.8, 3.8], [3.4, 2.7], [1.4, 2.7], [1.4, 0]], [[1.4, 3.9], [3, 3.9], [3.4, 4.3], [3.4, 5.4], [3, 5.8], [1.4, 5.8]]],
  W: [[[1.3, 0], [0, 7], [1.4, 7], [2.2, 2.3], [3.1, 6.2], [4, 6.2], [4.9, 2.3], [5.7, 7], [7.1, 7], [5.8, 0], [4.4, 0], [3.55, 3.7], [2.7, 0]]],
};
const widthOf = (ch) => (ch === ' ' ? 2.6 : Math.max(...GLYPHS[ch][0].map((p) => p[0])));
const glyphCache = {};
const glyphGeo = (ch) => {
  if (!glyphCache[ch]) {
    const [outer, ...holes] = GLYPHS[ch].map((ring) => ring.map(([x, y]) => new THREE.Vector2(x, y)));
    const shape = new THREE.Shape(outer);
    shape.holes = holes.map((h) => new THREE.Path(h));
    glyphCache[ch] = new THREE.ExtrudeGeometry(shape, { depth: 1.1, bevelEnabled: false });
  }
  return glyphCache[ch];
};

/** Solid letters. `place(offset)` says where each letter stands, `offset` metres from the middle. */
export function letters(kit, text, height, color, place) {
  const k = height / 7; const gap = 0.95;
  const total = [...text].reduce((sum, ch) => sum + widthOf(ch) + gap, -gap) * k;
  let x = -total / 2;
  for (const ch of text) {
    const w = widthOf(ch) * k;
    if (ch !== ' ') {
      const { x: px, y, z, ry = 0 } = place(x + w / 2);
      kit.add(glyphGeo(ch), color, { x: px - Math.cos(ry) * (w / 2), y, z: z + Math.sin(ry) * (w / 2), ry, sx: k, sy: k, sz: k });
    }
    x += w + gap * k;
  }
  return total;
}
