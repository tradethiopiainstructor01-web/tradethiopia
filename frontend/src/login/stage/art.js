// Pictures and shapes for the coffee journey, drawn by the page itself.
import * as THREE from 'three';
import { mix, seeded, smooth } from '../tower/kit';
import { toTexture } from '../tower/textures';

const draw = (w, h, paint, options) => { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h); return toTexture(c, options); };
const speckle = (g, rnd, n, w, h, tone, a, len = 3) => { for (let k = 0; k < n; k += 1) { const b = tone(rnd()); g.strokeStyle = `rgba(${b[0] | 0},${b[1] | 0},${b[2] | 0},${a})`; const x = rnd() * w; const y = rnd() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * len, y - rnd() * len * 1.6); g.stroke(); } };

/** Grass and earth, close to white so the land keeps its own colours. */
export const groundTexture = () => draw(512, 512, (g, w, h) => {
  const rnd = seeded(61); g.fillStyle = '#cfcfc4'; g.fillRect(0, 0, w, h); g.lineWidth = 1.5;
  speckle(g, rnd, 9000, w, h, (r) => [120 + r * 135, 130 + r * 125, 95 + r * 130], 0.5, 9); speckle(g, rnd, 1600, w, h, (r) => [70 + r * 40, 66 + r * 34, 46 + r * 30], 0.5, 6);
}, { repeat: true, aniso: 8 });

/** One glossy coffee leaf with its veins. */
export const coffeeLeaf = () => draw(128, 256, (g) => {
  const b = g.createLinearGradient(0, 0, 128, 0); b.addColorStop(0, '#2f6b2a'); b.addColorStop(0.48, '#3f8434'); b.addColorStop(0.52, '#2b6128'); b.addColorStop(1, '#27592a');
  g.fillStyle = b; g.beginPath(); g.moveTo(64, 254); g.bezierCurveTo(6, 190, 2, 90, 64, 2); g.bezierCurveTo(126, 90, 122, 190, 64, 254); g.fill();
  g.strokeStyle = 'rgba(176,206,120,.75)'; g.lineWidth = 3; g.beginPath(); g.moveTo(64, 254); g.lineTo(64, 8); g.stroke(); g.lineWidth = 1.6; g.strokeStyle = 'rgba(160,196,112,.5)';
  for (let y = 40; y < 236; y += 21) { const r = 50 * Math.sin((Math.PI * y) / 256); g.beginPath(); g.moveTo(64, y); g.quadraticCurveTo(64 + r * 0.6, y - 5, 64 + r, y - 21); g.moveTo(64, y); g.quadraticCurveTo(64 - r * 0.6, y - 5, 64 - r, y - 21); g.stroke(); }
}, { aniso: 8 });

/** A piece of coffee bush: many leaves with ripe cherries between them. */
export const bushTexture = (ripe = true) => draw(256, 256, (g) => {
  const rnd = seeded(71);
  for (let k = 0; k < 210; k += 1) {
    const a = rnd() * 6.28; const d = Math.sqrt(rnd()) * 102; const b = 0.5 + (k / 210) * 0.55; g.save(); g.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); g.rotate(a + (rnd() - 0.5) * 1.8);
    g.fillStyle = `rgb(${66 * b | 0},${122 * b | 0},${50 * b | 0})`; g.beginPath(); g.ellipse(0, 0, 19, 7.5, 0, 0, 7); g.fill(); g.strokeStyle = `rgba(190,215,140,${0.3 * b})`; g.beginPath(); g.moveTo(-17, 0); g.lineTo(17, 0); g.stroke(); g.restore();
    if (ripe && k % 7 === 0 && k > 60) { const x = 128 + Math.cos(a) * d * 0.85; const y = 128 + Math.sin(a) * d * 0.85; for (let q = 0; q < 4; q += 1) { g.fillStyle = ['#b3161c', '#d22a22', '#8f1118'][q % 3]; g.beginPath(); g.arc(x + (rnd() - 0.5) * 12, y + (rnd() - 0.5) * 8, 4.4, 0, 7); g.fill(); g.fillStyle = 'rgba(255,225,210,.7)'; g.fillRect(x, y - 2, 1.5, 1.5); } }
  }
});

/** A soft cloud puff. */
export const puffTexture = () => draw(128, 128, (g) => {
  const rnd = seeded(81); g.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 46; k += 1) { const a = rnd() * 6.28; const d = Math.sqrt(rnd()) * 34; const r = 13 + rnd() * 17; const x = 64 + Math.cos(a) * d; const y = 68 + Math.sin(a) * d * 0.66; const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(255,255,255,.17)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); }
});

export const woodTexture = (base = [134, 88, 52]) => draw(512, 512, (g, w, h) => {
  const rnd = seeded(91); g.fillStyle = `rgb(${base})`; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 420; k += 1) { const y = rnd() * h; const d = rnd() > 0.5 ? 1.24 : 0.68; g.strokeStyle = `rgba(${base.map((v) => Math.min(255, v * d) | 0)},${0.1 + rnd() * 0.26})`; g.lineWidth = 0.6 + rnd() * 2.6; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + (rnd() - 0.5) * 20, w * 0.7, y + (rnd() - 0.5) * 20, w, y + (rnd() - 0.5) * 7); g.stroke(); }
  g.fillStyle = 'rgba(20,10,4,.55)'; for (let k = 1; k < 4; k += 1) g.fillRect(0, (h * k) / 4, w, 2.5);
}, { repeat: true, aniso: 8 });

/** Corrugated steel for the containers. */
export const steelTexture = () => draw(256, 128, (g, w, h) => {
  const rnd = seeded(95); for (let x = 0; x < w; x += 1) { const b = 214 + Math.sin((x / 16) * Math.PI * 2) * 36; g.fillStyle = `rgb(${b},${b},${b})`; g.fillRect(x, 0, 1, h); }
  for (let k = 0; k < 60; k += 1) { g.fillStyle = `rgba(90,60,40,${rnd() * 0.16})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 5, 6 + rnd() * 46); }
  g.fillStyle = 'rgba(30,30,34,.5)'; g.fillRect(0, 0, w, 4); g.fillRect(0, h - 5, w, 5); g.fillRect(0, 0, 4, h); g.fillRect(w - 4, 0, 4, h);
}, { repeat: true });

/** The company name on a transparent or coloured panel. */
export const brandPanel = (logo, ink, back) => draw(1024, 256, (g, w, h) => {
  if (back) { g.fillStyle = back; g.fillRect(0, 0, w, h); }
  g.font = '900 104px Georgia, serif'; g.textBaseline = 'middle'; const text = 'TradeEthiopia'; const t = g.measureText(text).width; const s = 180; const x = (w - t - s - 6) / 2;
  if (logo) g.drawImage(logo, x, (h - s) / 2, s * (logo.width / logo.height), s); g.fillStyle = ink; g.textAlign = 'left'; g.fillText(text, x + s + 6, h / 2); g.fillStyle = '#d9a025'; g.fillRect(x + s + 8, h / 2 + 66, t - 8, 7);
}, { aniso: 8 });

/** The front of the coffee bag. */
export const bagTexture = (logo) => draw(512, 768, (g, w, h) => {
  const rnd = seeded(97); g.fillStyle = '#0d2a50'; g.fillRect(0, 0, w, h); speckle(g, rnd, 2600, w, h, (r) => [20 + r * 30, 50 + r * 30, 90 + r * 30], 0.35, 5);
  const tile = (y) => { for (let k = 0; k < 11; k += 1) [['#d9a025', 23], ['#b02a22', 15], ['#f5e6c8', 7]].forEach(([c, r]) => { g.fillStyle = c; g.beginPath(); g.moveTo(k * 51, y - r); g.lineTo(k * 51 + r, y); g.lineTo(k * 51, y + r); g.lineTo(k * 51 - r, y); g.fill(); }); };
  tile(70); tile(h - 60); g.fillStyle = '#f6ecd6'; g.fillRect(46, 118, w - 92, h - 236); g.strokeStyle = '#d9a025'; g.lineWidth = 5; g.strokeRect(58, 130, w - 116, h - 260);
  if (logo) { const s = 150; g.drawImage(logo, (w - s * (logo.width / logo.height)) / 2, 150, s * (logo.width / logo.height), s); }
  g.textAlign = 'center'; g.fillStyle = '#0b2545'; g.font = '700 40px Georgia, serif'; g.fillText('ETHIOPIA', w / 2, 366); g.font = '900 65px Georgia, serif'; g.fillText('Yirgacheffe', w / 2, 444, w - 130);
  g.fillStyle = '#8a6100'; g.font = '700 31px Georgia, serif'; g.fillText('Arabica coffee', w / 2, 506); g.fillStyle = '#0b2545'; g.font = '500 26px Georgia, serif'; g.fillText('250 g', w / 2, 566); g.font = '900 30px Georgia, serif'; g.fillText('TradeEthiopia', w / 2, 616);
}, { aniso: 8 });

/** Coffee in the cup, with its golden edge. */
export const cremaTexture = () => draw(256, 256, (g) => {
  const rnd = seeded(99); const b = g.createRadialGradient(128, 128, 20, 128, 128, 128); b.addColorStop(0, '#3a1c0c'); b.addColorStop(0.72, '#4a2410'); b.addColorStop(0.88, '#8d5526'); b.addColorStop(1, '#b67a3a'); g.fillStyle = b; g.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 170; k += 1) { const a = rnd() * 6.3; const r = 92 + rnd() * 34; g.fillStyle = `rgba(226,178,112,${0.15 + rnd() * 0.4})`; g.beginPath(); g.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 0.8 + rnd() * 2.6, 0, 7); g.fill(); }
});

/** A street abroad on a wet evening, out of focus behind the window. */
export const streetTexture = () => draw(1024, 512, (g, w, h) => {
  const rnd = seeded(103); const b = g.createLinearGradient(0, 0, 0, h); b.addColorStop(0, '#0d1730'); b.addColorStop(0.55, '#26304e'); b.addColorStop(0.62, '#1a1c2a'); b.addColorStop(1, '#0b0d16'); g.fillStyle = b; g.fillRect(0, 0, w, h); g.filter = 'blur(5px)';
  for (let x = -20; x < w; x += 76 + rnd() * 30) { const t = 20 + rnd() * 120; const bw = 72 + rnd() * 34; g.fillStyle = `rgb(${24 + rnd() * 20},${28 + rnd() * 18},${46 + rnd() * 20})`; g.fillRect(x, t, bw, 310 - t); for (let y = t + 14; y < 250; y += 27) for (let q = 8; q < bw - 14; q += 20) if (rnd() > 0.45) { g.fillStyle = `rgba(255,${190 + rnd() * 50 | 0},${110 + rnd() * 70 | 0},${0.35 + rnd() * 0.5})`; g.fillRect(x + q, y, 10, 15); } g.fillStyle = ['#e9a54a', '#c9503c', '#4b8fbd', '#e6c27a'][Math.floor(rnd() * 4)]; g.globalAlpha = 0.8; g.fillRect(x + 6, 266, bw - 14, 40); g.globalAlpha = 1; }
  g.globalCompositeOperation = 'lighter'; g.filter = 'blur(1.5px)';
  for (let k = 0; k < 90; k += 1) { const x = rnd() * w; const low = rnd() > 0.55; const y = low ? 320 + rnd() * 150 : 230 + rnd() * 90; const r = 5 + rnd() * 17; g.fillStyle = [`rgba(255,196,110,`, `rgba(255,120,80,`, `rgba(150,190,255,`, `rgba(255,232,190,`][Math.floor(rnd() * 4)] + (low ? 0.1 : 0.28) + ')'; g.beginPath(); g.ellipse(x, y, r, low ? r * 2.1 : r, 0, 0, 7); g.fill(); }
});

/** Land from a height function: `h(x, z)` metres, `tint(x, z, y, slope)` colour. */
export function land(width, depth, nx, nz, h, tint, { map, scale = 5, ox = 0, oz = 0 } = {}) {
  const pos = []; const uv = []; const col = []; const idx = [];
  for (let j = 0; j <= nz; j += 1) for (let i = 0; i <= nx; i += 1) {
    const x = ox + (i / nx - 0.5) * width; const z = oz + (j / nz - 0.5) * depth; const y = h(x, z); const c = tint(x, z, y, Math.abs(h(x + 1, z) - y) + Math.abs(h(x, z + 1) - y));
    pos.push(x, y, z); uv.push(x / scale, z / scale); col.push(c.r, c.g, c.b);
    if (i && j) { const q = j * (nx + 1) + i; idx.push(q - nx - 2, q - 1, q - nx - 1, q - nx - 1, q - 1, q); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, map })); m.receiveShadow = true; return m;
}

/** A coffee bean, 1 long: flat below, with the curved line on top. */
export function beanGeometry() {
  const g = new THREE.SphereGeometry(0.5, 20, 14); const p = g.attributes.position; const col = [];
  for (let k = 0; k < p.count; k += 1) {
    const x = p.getX(k); let y = p.getY(k); const z = p.getZ(k); const line = Math.abs(z - Math.sin(x * 5) * 0.05); const cut = y > 0.1 ? smooth(0.11, 0.0, line) : 0;
    y = (y < 0 ? y * 0.66 : y * 0.6) - cut * 0.11; p.setXYZ(k, x, y, z * 0.72); const b = mix(1, 0.3, cut); col.push(b, b, b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}

/** A tuft of leaf pictures, lit from above like a round crown. */
export function crownGeometry(n, width, tall, card, seed, flat = 1) {
  const rnd = seeded(seed); const pos = []; const nor = []; const uv = []; const col = []; const idx = []; const q = new THREE.Quaternion(); const e = new THREE.Euler(); const v = new THREE.Vector3();
  for (let k = 0; k < n; k += 1) {
    const a = rnd() * 6.28; const u = rnd() * 2 - 1; const r = Math.sqrt(1 - u * u) * (0.45 + rnd() * 0.55); const c = [Math.cos(a) * r * width, (u * 0.5 + 0.5) * tall, Math.sin(a) * r * width]; q.setFromEuler(e.set(rnd() * 3 * flat, rnd() * 6, rnd() * 6 * flat)); const s = card * (0.7 + rnd() * 0.5);
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y]) => { v.set(x * s * 0.5, y * s * 0.5, 0).applyQuaternion(q); pos.push(c[0] + v.x, c[1] + v.y, c[2] + v.z); v.set(c[0] / width, 0.35 + (c[1] / tall) * 0.8, c[2] / width).normalize(); nor.push(v.x, v.y, v.z); uv.push((x + 1) / 2, (y + 1) / 2); const b = mix(0.55, 1.1, c[1] / tall); col.push(b, b, b); });
    const b = k * 4; idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
}
