// The inside of every department, built only when someone goes there and removed afterwards.
// A room stands at its real height in the tower, so its windows show the real city.
import * as THREE from 'three';
import { Kit, clamp, lid, seeded, sweep } from './kit';
import { TOWER } from './building';
import { toTexture } from './textures';

const NAVY = '#0f2f5c'; const GOLD = '#d9a025'; const WOOD = '#9a6b41'; const DARK = '#20262e'; const WHITE = '#f2efe8'; const LIT = '#fff1cf';
const SKIN = ['#8d5f45', '#a8744f', '#75492f', '#9a6847']; const SHIRTS = ['#f0ede6', '#1f4a80', '#b9c6d3', '#8c2f33', '#2f6b52', '#d9a025', '#394454', '#e3d3bb'];

// --- Pictures on the screens: no real numbers, only the look of the work ----------------------
const PAINT = {
  chart(g, r) { g.strokeStyle = '#2d5487'; for (let k = 1; k < 5; k += 1) { g.beginPath(); g.moveTo(24, k * 44); g.lineTo(236, k * 44); g.stroke(); } for (let k = 0; k < 7; k += 1) { const h = 30 + k * 15 + r() * 40; g.fillStyle = k % 2 ? '#4f9be0' : '#ffc24a'; g.fillRect(34 + k * 29, 222 - h, 18, h); } },
  lines(g, r) { ['#58d39a', '#ffc24a', '#5aa9f0'].forEach((c, j) => { g.strokeStyle = c; g.lineWidth = 5; g.beginPath(); for (let k = 0; k < 9; k += 1) g.lineTo(22 + k * 27, 200 - j * 40 - k * 6 - r() * 32); g.stroke(); }); },
  pie(g) { let a = 0; [['#ffc24a', 2.3], ['#4f9be0', 1.7], ['#58d39a', 1.3], ['#e0685a', 1]].forEach(([c, w]) => { g.fillStyle = c; g.beginPath(); g.moveTo(90, 128); g.arc(90, 128, 70, a, a + w); g.fill(); g.fillRect(180, 60 + a * 24, 16, 16); g.fillStyle = '#c9d8ea'; g.fillRect(202, 64 + a * 24, 36, 8); a += w; }); },
  code(g, r) { for (let k = 0; k < 15; k += 1) { let x = 20 + Math.floor(r() * 3) * 16; for (let q = 0; q < 4; q += 1) { const w = 14 + r() * 46; if (x + w > 244) break; g.fillStyle = ['#7cc4ff', '#ffc24a', '#8be3b0', '#d6dfeb', '#f08a7a'][Math.floor(r() * 5)]; g.fillRect(x, 22 + k * 15, w, 7); x += w + 8; } } },
  servers(g, r) { for (let k = 0; k < 6; k += 1) for (let q = 0; q < 4; q += 1) { const ok = r() > 0.08; g.fillStyle = '#17375f'; g.fillRect(18 + q * 57, 24 + k * 37, 50, 29); g.fillStyle = ok ? '#4ce08e' : '#ffc24a'; g.beginPath(); g.arc(30 + q * 57, 38 + k * 37, 5, 0, 7); g.fill(); g.fillStyle = '#8fb0d6'; g.fillRect(40 + q * 57, 35 + k * 37, 22, 5); } },
  table(g, r) { for (let k = 0; k < 9; k += 1) { g.fillStyle = k ? (k % 2 ? '#173760' : '#122c50') : '#d9a025'; g.fillRect(18, 20 + k * 25, 220, 22); for (let q = 0; q < 4; q += 1) { g.fillStyle = k ? '#c9d8ea' : '#0b2545'; g.fillRect(26 + q * 54, 28 + k * 25, 18 + r() * 24, 6); } } },
  faces(g) { for (let k = 0; k < 6; k += 1) { const x = 16 + (k % 3) * 76; const y = 36 + Math.floor(k / 3) * 96; g.fillStyle = ['#24507f', '#3d6b58', '#7a5036'][k % 3]; g.fillRect(x, y, 70, 88); g.fillStyle = SKIN[k % 4]; g.beginPath(); g.arc(x + 35, y + 36, 16, 0, 7); g.fill(); g.fillStyle = SHIRTS[k]; g.beginPath(); g.arc(x + 35, y + 88, 29, Math.PI, 0); g.fill(); } },
  feed(g, r) { for (let k = 0; k < 6; k += 1) { const x = 18 + (k % 3) * 75; const y = 20 + Math.floor(k / 3) * 112; const b = g.createLinearGradient(x, y, x + 68, y + 76); b.addColorStop(0, ['#ffb347', '#4f9be0', '#58d39a', '#e0685a', '#a98be0', '#ffd27a'][k]); b.addColorStop(1, '#14365f'); g.fillStyle = b; g.fillRect(x, y, 68, 76); g.fillStyle = '#ff6b6b'; g.beginPath(); g.arc(x + 9, y + 90, 6, 0, 7); g.fill(); g.fillStyle = '#c9d8ea'; g.fillRect(x + 20, y + 87, 20 + r() * 26, 6); } },
  shop(g) { for (let k = 0; k < 6; k += 1) { const x = 18 + (k % 3) * 75; const y = 20 + Math.floor(k / 3) * 112; g.fillStyle = '#f4f1ea'; g.fillRect(x, y, 68, 100); g.fillStyle = ['#8a5a3c', '#2f6b52', '#b5372c', '#d9a025', '#1f4a80', '#c98f6b'][k]; g.beginPath(); g.arc(x + 34, y + 36, 21, 0, 7); g.fill(); g.fillStyle = '#58708e'; g.fillRect(x + 9, y + 68, 40, 6); g.fillStyle = '#d9a025'; g.fillRect(x + 9, y + 80, 48, 11); } },
  world(g, r, dots) { g.fillStyle = '#6da3e0'; dots.forEach(([u, v]) => g.fillRect(8 + u * 240, 24 + v * 200, 3.4, 3.4)); g.strokeStyle = '#ffc24a'; g.lineWidth = 2.5; [[60, 80], [200, 90], [120, 70], [215, 150], [100, 190]].forEach(([x, y]) => { g.beginPath(); g.moveTo(152, 128); g.quadraticCurveTo((x + 152) / 2, Math.min(y, 128) - 40, x, y); g.stroke(); }); g.fillStyle = '#fff'; g.beginPath(); g.arc(152, 128, 6, 0, 7); g.fill(); },
  plan(g, r) { for (let k = 0; k < 11; k += 1) { g.fillStyle = ['#ffe08a', '#9fd8b5', '#f5a89c', '#a9cdf2'][k % 4]; g.save(); g.translate(36 + (k % 4) * 58 + r() * 8, 46 + Math.floor(k / 4) * 68); g.rotate((r() - 0.5) * 0.16); g.fillRect(-21, -21, 44, 44); g.fillStyle = 'rgba(20,40,70,.55)'; g.fillRect(-14, -10, 30, 4); g.fillRect(-14, 0, 22, 4); g.restore(); } },
  lesson(g) { g.fillStyle = '#f7f4ec'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#0b2545'; g.font = '700 30px Georgia, serif'; g.textAlign = 'center'; g.fillText('How trade works', 128, 50, 230); ['#8a5a3c', '#d9a025', '#1f4a80', '#2f6b52'].forEach((c, k) => { g.fillStyle = c; g.beginPath(); g.arc(44 + k * 56, 132, 20, 0, 7); g.fill(); if (k) { g.strokeStyle = '#58708e'; g.lineWidth = 4; g.beginPath(); g.moveTo(8 + k * 56, 132); g.lineTo(20 + k * 56, 132); g.stroke(); } g.fillStyle = '#93a3b8'; g.fillRect(26 + k * 56, 170, 36, 7); }); },
  live(g, r, dots) { PAINT.world(g, r, dots); g.fillStyle = '#c8242c'; g.fillRect(16, 16, 70, 32); g.fillStyle = '#fff'; g.font = '700 22px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('LIVE', 51, 40); g.fillStyle = GOLD; g.fillRect(0, 214, 256, 30); g.fillStyle = '#0b2545'; g.font = '700 18px Georgia, serif'; g.fillText('Trade and business', 128, 236); },
};

/** One picture per room: the wall with the name above, eight small screens below. */
function pictures(floor, screens, logo) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d'); const r = seeded(floor.level * 7 + 3); const dots = []; for (let k = 0; k < 420; k += 1) { const u = r(); const v = r(); if (Math.sin(u * 9 + 1) * Math.cos(v * 6 - 0.6) > 0.08) dots.push([u, v]); }
  const b = g.createLinearGradient(0, 0, 1024, 512); b.addColorStop(0, '#0a1f3d'); b.addColorStop(1, '#123a6e'); g.fillStyle = b; g.fillRect(0, 0, 1024, 512); g.strokeStyle = GOLD; g.lineWidth = 6; g.strokeRect(14, 14, 996, 484);
  if (logo) g.drawImage(logo, 512 - 70 * (logo.width / logo.height), 54, 140 * (logo.width / logo.height), 140);
  g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = '700 104px Georgia, serif'; g.fillText(floor.name, 512, 320, 930); g.fillStyle = '#ffcf6b'; g.font = '600 42px Georgia, serif'; g.fillText(`Floor ${floor.no}`, 512, 400);
  for (let k = 0; k < 8; k += 1) { g.save(); g.translate((k % 4) * 256, 512 + Math.floor(k / 4) * 256); g.beginPath(); g.rect(0, 0, 256, 256); g.clip(); g.fillStyle = '#0d2747'; g.fillRect(0, 0, 256, 256); PAINT[screens[k % screens.length]](g, r, dots); g.restore(); }
  return toTexture(c, { aniso: 8 });
}

/** Builds with simple shapes, always relative to a place and a direction. */
class Set_ {
  constructor(y) { this.solid = new Kit(); this.glow = new Kit(); this.view = new Kit(); this.shade = new Kit(); this.y = y; this.r = seeded(Math.round(y * 10)); this.n = 0; }

  spot(x, z, ry, lx, lz) { const c = Math.cos(ry); const s = Math.sin(ry); return [16 + x + lx * c + lz * s, z - lx * s + lz * c]; }

  box(at, lx, y, lz, w, h, d, color, kit = this.solid) { const [x, z] = this.spot(...at, lx, lz); kit.box(x, this.y + y, z, w, h, d, color, at[2]); return this; }

  add(at, geo, color, lx, y, lz, more = {}, kit = this.solid) { const [x, z] = this.spot(...at, lx, lz); kit.add(geo, color, { x, y: this.y + y, z, ry: at[2], ...more }); return this; }

  /** A screen; picture 0-7, or the wall with the name when null. */
  screen(at, lx, y, lz, w, h, picture, turn = 0) {
    const g = new THREE.PlaneGeometry(w, h); const uv = g.attributes.uv; const [u, v, s, t] = picture === null ? [0, 0.5, 1, 0.5] : [(picture % 4) / 4, picture < 4 ? 0.25 : 0, 0.25, 0.25]; for (let k = 0; k < 4; k += 1) uv.setXY(k, u + uv.getX(k) * s, v + uv.getY(k) * t);
    const [x, z] = this.spot(...at, lx, lz); this.view.add(g, '#ffffff', { x, y: this.y + y, z, ry: at[2] + turn }); return this;
  }

  soft(x, z, w, d = w) { const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2); this.shade.add(g, '#ffffff', { x: 16 + x, y: this.y + 0.085, z }); return this; }

  plant(x, z, s = 1) { const at = [x, z, 0]; this.add(at, new THREE.CylinderGeometry(0.27, 0.2, 0.5, 14), '#e9e2d4', 0, 0.3, 0); for (let k = 0; k < 12; k += 1) this.add(at, new THREE.ConeGeometry(0.1, 1.15 * s, 4).translate(0, 0.5 * s, 0), k % 2 ? '#4d7f3e' : '#3a672f', Math.sin(k) * 0.07, 0.5, Math.cos(k) * 0.07, { rx: Math.cos(k * 0.56) * (0.25 + (k % 3) * 0.22), rz: -Math.sin(k * 0.56) * (0.25 + (k % 3) * 0.22) }); return this.soft(x, z, 1.5); }

  chair(at, lz = 0, color = '#39424e') { this.box(at, 0, 0.44, lz, 0.5, 0.08, 0.48, color).box(at, 0, 0.55, lz + 0.25, 0.46, 0.5, 0.06, color).box(at, 0, 0.1, lz, 0.06, 0.36, 0.06, '#9aa1a8'); return this.box(at, 0, 0.06, lz, 0.46, 0.05, 0.46, '#2a2f36'); }

  /** Somebody at work. They look towards -z of their place. */
  person(x, z, ry, { sit = false, shirt, arms = 0.75, set = false } = {}) {
    const at = [x, z, ry]; const k = this.n; this.n += 1; const skin = SKIN[k % 4]; const top = shirt || SHIRTS[(k * 3) % 8]; const low = ['#232a35', '#2f3d55', '#3a3330'][k % 3]; const hip = sit ? 0.56 : 0.93;
    this.add(at, new THREE.CapsuleGeometry(0.165, 0.34, 4, 12), top, 0, hip + 0.3, 0, { sx: 1.16, sz: 0.8 }); this.add(at, new THREE.CylinderGeometry(0.05, 0.06, 0.12, 8), skin, 0, hip + 0.62, 0); this.add(at, new THREE.SphereGeometry(0.108, 14, 12), skin, 0, hip + 0.76, 0, { sy: 1.18 });
    const woman = k % 2 === 1; this.add(at, new THREE.SphereGeometry(0.119, 14, 9, 0, 6.3, 0, 1.75), '#17110e', 0, hip + 0.785, 0.016, { sy: 1.12 }); if (woman) this.add(at, new THREE.SphereGeometry(k % 4 === 1 ? 0.07 : 0.1, 10, 8), '#17110e', 0, hip + (k % 4 === 1 ? 0.86 : 0.68), k % 4 === 1 ? 0.1 : 0.06);
    if (set) { this.add(at, new THREE.TorusGeometry(0.122, 0.014, 6, 18, Math.PI), DARK, 0, hip + 0.79, 0); this.add(at, new THREE.SphereGeometry(0.034, 8, 6), DARK, 0.118, hip + 0.76, 0); this.add(at, new THREE.SphereGeometry(0.034, 8, 6), DARK, -0.118, hip + 0.76, 0); }
    [-1, 1].forEach((s) => {
      const bend = arms; this.add(at, new THREE.CapsuleGeometry(0.048, 0.24, 3, 8).translate(0, -0.13, 0), top, s * 0.235, hip + 0.47, 0, { rx: bend * 0.55 }); this.add(at, new THREE.CapsuleGeometry(0.04, 0.22, 3, 8).translate(0, -0.12, 0), k % 3 ? top : skin, s * 0.225, hip + 0.47 - Math.cos(bend * 0.55) * 0.28, -Math.sin(bend * 0.55) * 0.28, { rx: bend * 1.9 });
      if (sit) { this.add(at, new THREE.CapsuleGeometry(0.075, 0.32, 3, 8).rotateX(Math.PI / 2), low, s * 0.1, hip - 0.02, -0.2); this.add(at, new THREE.CapsuleGeometry(0.058, 0.32, 3, 8), low, s * 0.1, hip - 0.27, -0.42); this.box(at, s * 0.1, 0.07, -0.48, 0.1, 0.08, 0.24, '#15181c'); } else { this.add(at, new THREE.CapsuleGeometry(0.075, 0.68, 3, 8), low, s * 0.09, 0.51, 0); this.box(at, s * 0.09, 0.07, -0.05, 0.1, 0.08, 0.25, '#15181c'); }
    });
    return this.soft(x, z, 1.1);
  }

  /** A desk with its screens; the worker sits at +z and looks at them. */
  desk(x, z, ry, pics = [0], who = {}) {
    const at = [x, z, ry]; const w = pics.length > 1 ? 1.9 : 1.5; this.box(at, 0, 0.72, 0, w, 0.05, 0.78, '#c9a277'); [-1, 1].forEach((s) => this.box(at, s * (w / 2 - 0.05), 0.06, 0, 0.05, 0.66, 0.7, '#dfe2e4')); this.box(at, 0, 0.3, -0.34, w - 0.1, 0.42, 0.03, '#eceae4');
    pics.forEach((p, k) => { const lx = (k - (pics.length - 1) / 2) * 0.72; this.box(at, lx, 0.96, -0.19, 0.68, 0.42, 0.035, DARK).box(at, lx, 0.77, -0.2, 0.05, 0.2, 0.04, '#8b9198').box(at, lx, 0.77, -0.17, 0.24, 0.015, 0.16, '#8b9198').screen(at, lx, 1.17, -0.17, 0.64, 0.375, p); });
    this.box(at, 0, 0.77, 0.16, 0.42, 0.02, 0.14, '#e8e8e6').box(at, w / 2 - 0.22, 0.77, 0.1, 0.07, 0.1, 0.07, GOLD); this.soft(x, z, w + 1.2, 2); this.chair(at, 0.66);
    if (who) { const [px, pz] = this.spot(x, z, ry, 0, 0.62); this.person(px - 16, pz, ry, { sit: true, arms: 1, ...who }); } return this;
  }

  table(x, z, w, d, seats, color = WOOD) { const at = [x, z, 0]; this.box(at, 0, 0.71, 0, w, 0.07, d, color).box(at, 0, 0.06, 0, w * 0.5, 0.66, d * 0.34, DARK).soft(x, z, w + 2, d + 2); for (let k = 0; k < seats; k += 1) { const lx = (k - (seats - 1) / 2) * ((w - 0.4) / seats); [1, -1].forEach((s) => this.chair([x + lx, z + s * (d / 2 + 0.36), s > 0 ? 0 : Math.PI])); } return this; }

  sofa(x, z, ry, w = 2.2, color = NAVY) { const at = [x, z, ry]; this.box(at, 0, 0.14, 0, w, 0.3, 0.86, color).box(at, 0, 0.44, 0.34, w, 0.42, 0.2, color); [-1, 1].forEach((s) => this.box(at, s * (w / 2 - 0.1), 0.44, 0, 0.2, 0.2, 0.86, color)); for (let k = 0; k < 2; k += 1) this.box(at, (k - 0.5) * (w / 2 - 0.1), 0.44, -0.06, w / 2 - 0.18, 0.1, 0.66, '#1b4680'); this.box(at, w * 0.28, 0.54, 0.16, 0.38, 0.34, 0.14, GOLD); return this.soft(x, z, w + 1, 2); }

  shelf(x, z, ry, w, rows, fill) { const at = [x, z, ry]; this.box(at, 0, 0.06, -0.2, w, rows * 0.5 + 0.06, 0.03, '#7d5734'); for (let k = 0; k <= rows; k += 1) this.box(at, 0, 0.06 + k * 0.5, 0, w, 0.04, 0.42, WOOD); [-1, 1].forEach((s) => this.box(at, (s * w) / 2, 0.06, 0, 0.04, rows * 0.5 + 0.04, 0.42, WOOD)); for (let k = 0; k < rows; k += 1) for (let lx = -w / 2 + 0.2; lx < w / 2 - 0.1; ) lx += fill(at, lx, 0.1 + k * 0.5, k); return this.soft(x, z, w + 0.6, 1.3); }
}
const books = (s) => (at, lx, y) => { const w = 0.05 + s.r() * 0.05; if (s.r() > 0.12) s.box(at, lx, y, 0.02, w, 0.26 + s.r() * 0.13, 0.26, [NAVY, '#b9c3cf', GOLD, '#7c3430', '#3c6b57', '#e6dfd0'][Math.floor(s.r() * 6)]); return w + 0.008; };
const parcels = (s) => (at, lx, y) => { const w = 0.3 + s.r() * 0.18; const h = 0.2 + s.r() * 0.18; s.box(at, lx + 0.1, y, 0, w, h, 0.32, ['#c69a64', '#b98a53', '#d3ab78'][Math.floor(s.r() * 3)]); s.box(at, lx + 0.1, y, 0.002, 0.06, h + 0.003, 0.325, '#e8d9b4'); return w + 0.07; };

// --- What each department has. x runs -14..14, z -9..11 (the windows are at the front) --------
const ROOMS = {
  it: { screens: ['code', 'servers', 'lines', 'world', 'code', 'table', 'chart', 'servers'], make(s) {
    [-8.4, -5.3, -2.2].forEach((x, k) => s.desk(x, -3.4, 0, [k, 4 + k])); [-7, -3.6].forEach((x, k) => s.desk(x, 0.6, 0, [(k * 2 + 1) % 8, 7 - k])); s.person(0.3, -3, 0.5, { shirt: '#1f4a80' });
    for (let k = 0; k < 5; k += 1) { const at = [4.1 + k * 1.02, -8.7, 0]; s.box(at, 0, 0.06, 0, 0.94, 2.3, 1, '#151a21'); for (let u = 0; u < 12; u += 1) { s.box(at, 0, 0.2 + u * 0.175, 0.5, 0.82, 0.13, 0.02, '#2a323d'); for (let q = 0; q < 4; q += 1) s.box(at, -0.33 + q * 0.075, 0.245 + u * 0.175, 0.515, 0.035, 0.035, 0.01, (u + q + k) % 5 ? '#46e58e' : '#5ab4ff', s.glow); } } s.soft(6.1, -8, 7, 3); s.person(6.3, -6.9, 0, { arms: 1.3, shirt: '#394454' });
  } },
  sales: { screens: ['world', 'chart', 'table', 'lines'], make(s) {
    s.table(-4.4, -2.6, 5.4, 1.7, 4); [[-6.3, 1.35, 0], [-3.1, 1.35, 0], [-5.6, -1.35, Math.PI], [-2.4, -1.35, Math.PI]].forEach(([x, dz, ry]) => s.person(x, -2.6 + dz * 0.9, ry, { sit: true })); s.box([-9.3, -4.3, 0.95], 0, 0.75, 0, 3.1, 1.9, 0.07, DARK).screen([-9.3, -4.3, 0.95], 0, 1.7, 0.045, 2.95, 1.76, 0); s.person(-7.8, -5.2, -2.2, { shirt: '#f0ede6', arms: 1.5 });
    s.desk(3.4, -5.6, 0, [1, 2], { set: true }); s.desk(6.6, -5.6, 0, [3], { set: true }); s.person(2.5, 0.2, -1.2, { arms: 1.2 }); s.person(1.3, 0.55, 1.9, { arms: 1.2, shirt: '#394454' });
  } },
  finance: { screens: ['pie', 'chart', 'table', 'lines'], make(s) {
    [-8, -4.8, -1.6].forEach((x, k) => s.desk(x, -3.8, 0, [k, 3])); s.desk(-6.4, 0.2, 0, [2, 1]); s.shelf(5.6, -9.2, 0, 4.4, 4, books(s)); const at = [9.6, -8.9, -0.3]; s.box(at, 0, 0.06, 0, 1.05, 1.35, 0.9, '#3a434e').box(at, 0, 0.14, 0.46, 0.9, 1.18, 0.05, '#545f6c'); s.add(at, new THREE.TorusGeometry(0.15, 0.022, 8, 24), GOLD, 0, 0.8, 0.52).add(at, new THREE.CylinderGeometry(0.05, 0.05, 0.08, 12).rotateX(Math.PI / 2), GOLD, 0, 0.8, 0.53); s.soft(9.6, -8.7, 2.4);
    s.table(3.4, -3.3, 2, 1.2, 1); s.person(3.4, -2.35, 0, { sit: true }); s.person(3.4, -4.25, Math.PI, { sit: true }); for (let k = 0; k < 4; k += 1) s.box([3.4, -3.3, 0], -0.5 + k * 0.33, 0.785, (k % 2) * 0.2 - 0.1, 0.22, 0.02, 0.3, WHITE);
  } },
  hr: { screens: ['faces', 'plan', 'table', 'faces'], make(s) {
    s.sofa(-7.4, -6.2, Math.PI, 2.6); s.sofa(-9.9, -3.9, -Math.PI / 2, 2); s.box([-7.4, -4, 0], 0, 0.3, 0, 1.3, 0.06, 0.8, WOOD).box([-7.4, -4, 0], 0, 0.06, 0, 0.5, 0.25, 0.4, DARK); s.person(-7.9, -6.15, Math.PI, { sit: true }); s.person(-9.85, -3.8, -Math.PI / 2, { sit: true }); s.plant(-10.3, -6.8);
    s.table(-1.2, -3.2, 2.1, 1.1, 2); s.person(-1.6, -2.2, 0, { sit: true }); s.person(-0.7, -4.2, Math.PI, { sit: true, shirt: '#1f4a80' }); s.person(-1.9, -4.2, Math.PI, { sit: true }); s.desk(4.4, -5.4, 0, [0, 2]); s.desk(7.6, -5.4, 0, [1]); s.person(3, -0.9, -1.45, { arms: 1.15, shirt: '#f0ede6' }); s.person(1.9, -0.8, 1.6, { arms: 1.15 }); s.shelf(8.3, -9.2, 0, 3, 3, books(s));
  } },
  management: { screens: ['lines', 'world', 'chart', 'pie'], make(s) {
    s.table(-3.2, -2.8, 8, 2, 6, '#5f3d26'); [-5.9, -3.4, -0.9].forEach((x, k) => { s.person(x, -1.45, 0, { sit: true, shirt: ['#232a35', '#f0ede6', '#1f3357'][k] }); if (k !== 1) s.person(x + 0.5, -4.15, Math.PI, { sit: true, shirt: ['#394454', '', '#8c2f33'][k] }); });
    s.box([-10.2, -3.2, 1.25], 0, 0.8, 0, 3.4, 1.95, 0.07, DARK).screen([-10.2, -3.2, 1.25], 0, 1.78, 0.045, 3.25, 1.82, 1); s.person(-9.1, -5.2, -2.3, { shirt: '#1f3357', arms: 1.4 }); [-5.8, -3.2, -0.6].forEach((x) => s.box([x, -2.8, 0], 0, 0.785, 0.5, 0.3, 0.015, 0.22, WHITE).box([x, -2.8, 0], 0.3, 0.785, 0.5, 0.06, 0.12, 0.06, '#dbe9f2')); s.sofa(7, -7.4, Math.PI, 2.4, '#5b3a26'); s.sofa(9.4, -5.2, Math.PI / 2, 1.9, '#5b3a26'); s.box([7, -5.3, 0], 0, 0.28, 0, 1.1, 0.06, 0.7, GOLD);
  } },
  lounge: { screens: ['world', 'lines'], make(s) {
    [[-8.6, -6.4, Math.PI], [-3.6, -6.4, Math.PI], [-9.2, -0.4, -1.57]].forEach(([x, z, ry], k) => { s.sofa(x, z, ry, 2.5, k === 1 ? '#6b2f2c' : NAVY); const [tx, tz] = s.spot(x, z, ry, 0, -1.5); s.add([tx - 16, tz, 0], new THREE.CylinderGeometry(0.5, 0.5, 0.05, 28), GOLD, 0, 0.42, 0).box([tx - 16, tz, 0], 0, 0.06, 0, 0.08, 0.36, 0.08, DARK).add([tx - 16, tz, 0], new THREE.CylinderGeometry(0.045, 0.03, 0.08, 10), WHITE, 0.16, 0.49, 0).soft(tx - 16, tz, 1.7); }); s.person(-9.1, -6.3, Math.PI, { sit: true }); s.person(-7.9, -6.3, Math.PI, { sit: true, shirt: '#394454' }); s.person(-3.4, -6.3, Math.PI, { sit: true });
    const bar = [5.6, -7.2, 0]; s.box(bar, 0, 0.06, 0, 6.4, 1.05, 0.7, '#4b3020').box(bar, 0, 1.11, 0, 6.6, 0.06, 0.86, '#e8dfce').box(bar, 0, 0.12, 0.37, 6.3, 0.05, 0.02, '#ffd98a', s.glow); [-2.2, -0.8, 0.8, 2.2].forEach((x) => { const a = [5.6 + x, -6, 0]; s.add(a, new THREE.CylinderGeometry(0.2, 0.2, 0.08, 16), NAVY, 0, 0.78, 0).box(a, 0, 0.06, 0, 0.06, 0.7, 0.06, GOLD).soft(5.6 + x, -6, 0.9); }); s.shelf(5.6, -9.3, 0, 5.6, 4, (at, lx, y) => { s.add(at, new THREE.CylinderGeometry(0.035, 0.05, 0.3, 8), ['#2f6b52', '#b5772c', '#dfe8ea', '#7c3430'][Math.floor(s.r() * 4)], lx, y + 0.15, 0.03); return 0.17; }); s.person(4.6, -8.1, Math.PI, { shirt: '#f0ede6' }); s.person(-0.6, -1.2, -0.9, { arms: 1.3, shirt: '#232a35' }); s.person(-1.6, -2, 2.3, { arms: 1.3 }); s.plant(0.9, -8.9, 1.3); s.plant(-11, -7.6, 1.3);
  } },
  'customer-success': { screens: ['faces', 'table', 'lines', 'feed'], make(s) {
    for (let k = 0; k < 4; k += 1) { s.desk(-8.8 + k * 3, -5.2, 0, [k, (k + 1) % 4], { set: true }); if (k < 3) s.box([-7.3 + k * 3, -5.1, 0], 0, 0.06, 0, 0.06, 1.35, 1.5, '#35608f'); } for (let k = 0; k < 3; k += 1) s.desk(-7.3 + k * 3, -1.2, 0, [3 - k], { set: true });
    const at = [6.4, -5.4, 0]; s.add(at, new THREE.CylinderGeometry(1.9, 1.9, 1.05, 40, 1, true, -1.35, 2.7), NAVY, 0, 0.58, -0.6).add(at, new THREE.TorusGeometry(1.92, 0.07, 8, 40, 2.7).rotateX(Math.PI / 2).rotateY(-0.22), GOLD, 0, 1.12, -0.6); s.person(6.1, -5.8, Math.PI, { shirt: '#f0ede6' }); s.person(6.9, -2.6, 0.1, { arms: 1 }); s.person(7.9, -2.3, 0.3, { arms: 0.3 }); s.soft(6.4, -5, 5);
  } },
  marketing: { screens: ['plan', 'feed', 'chart', 'pie'], make(s) {
    s.box([-8.8, -5.2, 0.7], 0, 0.7, 0, 3.8, 1.95, 0.06, WHITE).screen([-8.8, -5.2, 0.7], -0.95, 1.68, 0.036, 1.8, 1.8, 0).screen([-8.8, -5.2, 0.7], 0.95, 1.68, 0.036, 1.8, 1.8, 4); s.person(-7.2, -5.6, -0.1, { arms: 1.7, shirt: '#8c2f33' }); s.person(-6.6, -3.7, 0.35, { arms: 1.1 }); s.person(-7.9, -2.9, 0.1, { arms: 0.5, shirt: '#f0ede6' });
    s.table(-1.4, -3.4, 2.6, 1.3, 2); s.person(-1.9, -2.3, 0, { sit: true }); s.person(-0.9, -4.5, Math.PI, { sit: true }); s.desk(3.7, -5.6, 0, [1, 2]); s.desk(6.9, -5.6, 0, [3, 1]); [[2.2, -1.2, NAVY], [5.6, -8.9, GOLD], [8.6, -8.9, NAVY]].forEach(([x, z, c], k) => { if (k) s.box([x, z, 0], 0, 0.06, 0, 0.9, 2.2, 0.06, c).screen([x, z, 0], 0, 1.3, 0.036, 0.78, 1.3, 1); });
  } },
  'social-media': { screens: ['feed', 'lines', 'faces', 'feed'], make(s) {
    const a = [-7.4, -6, 0.35]; s.box(a, 0, 0.06, -0.9, 4.2, 2.5, 0.08, '#e7b04a'); s.sofa(-7.3, -5.6, Math.PI + 0.35, 2.1, '#2f6b52'); s.person(-7.7, -5.5, Math.PI + 0.35, { sit: true, shirt: '#8c2f33' }); s.person(-6.9, -5.7, Math.PI + 0.35, { sit: true }); const c = [-5.6, -2.6, 0.45]; s.add(c, new THREE.TorusGeometry(0.36, 0.045, 10, 40), '#fffaf0', 0, 1.62, 0, {}, s.glow).box(c, 0, 0.3, 0, 0.04, 1, 0.04, DARK).box(c, 0, 1.5, 0, 0.13, 0.25, 0.02, DARK); [0, 2.1, 4.2].forEach((r) => s.add(c, new THREE.CylinderGeometry(0.014, 0.014, 0.75, 6).translate(0, -0.35, 0), DARK, 0, 0.72, 0, { rx: Math.cos(r) * 0.5, rz: Math.sin(r) * 0.5 })); s.person(-4.8, -1.9, 0.5, { arms: 1.5, shirt: '#f0ede6' });
    for (let k = 0; k < 6; k += 1) { const at = [2.3 + (k % 3) * 1.5, -9.9, 0]; s.box(at, 0, 0.55 + Math.floor(k / 3) * 1.12, 0, 1.38, 1, 0.06, DARK).screen(at, 0, 1.05 + Math.floor(k / 3) * 1.12, 0.04, 1.3, 0.92, [0, 3, 1, 2, 7, 4][k]); } s.desk(1.5, -5.2, 0, [0, 1]); s.desk(4.7, -5.2, 0, [3]); s.desk(7.7, -5.2, 0, [2, 0]);
  } },
  ecommerce: { screens: ['shop', 'table', 'chart', 'shop'], make(s) {
    s.shelf(-8.4, -8.9, 0, 5, 4, parcels(s)); s.shelf(5.2, -9.2, 0, 5.4, 4, parcels(s)); s.table(-6.9, -4.6, 3, 1.1, 0, '#cfd4d8'); const at = [-6.9, -4.6, 0]; [[-1, 0.5], [0, 0.42], [0.85, 0.34]].forEach(([x, h]) => s.box(at, x, 0.78, 0, 0.56, h, 0.5, '#c69a64').box(at, x, 0.78, 0, 0.08, h + 0.004, 0.504, '#eadcba')); s.person(-7.6, -3.7, 0, { arms: 1.2 }); s.person(-6.1, -5.5, Math.PI, { arms: 1.2, shirt: '#d9a025' });
    s.desk(-1.4, -4, 0, [0, 1]); s.desk(1.9, -4, 0, [3, 2]); s.desk(5.2, -4, 0, [0]); const b = [1.4, -0.3, 0.3]; s.box(b, 0, 0.2, 0, 1.1, 0.06, 0.75, '#3c6fa8').box(b, 0, 0.27, 0, 0.8, 0.5, 0.6, '#b98a53').box(b, 0, 0.78, 0, 0.55, 0.3, 0.45, '#d3ab78').box(b, 0.55, 0.2, 0, 0.04, 0.85, 0.7, '#8b9198'); s.soft(1.4, -0.3, 2); s.person(2.6, -0.1, 1.3, { arms: 1.3 });
  } },
  'tradex-tv': { screens: ['live', 'world', 'lines', 'live'], make(s) {
    s.add([-5.4, -5.4, 0], new THREE.CylinderGeometry(4.4, 4.5, 0.16, 48), '#152b4b', 0, 0.12, 0).add([-5.4, -5.4, 0], new THREE.TorusGeometry(4.42, 0.03, 6, 60).rotateX(Math.PI / 2), '#ffd98a', 0, 0.2, 0, {}, s.glow); s.box([-5.4, -8.3, 0], 0, 0.5, 0, 6.3, 2.3, 0.08, DARK).screen([-5.4, -8.3, 0], -1.57, 1.65, 0.05, 3.1, 2.15, 0).screen([-5.4, -8.3, 0], 1.57, 1.65, 0.05, 3.1, 2.15, 1); s.add([-5.4, -5.6, 0], new THREE.CylinderGeometry(1.7, 1.45, 0.72, 36, 1, false, -1.57, 3.14), NAVY, 0, 0.56, 0).add([-5.4, -5.6, 0], new THREE.CylinderGeometry(1.78, 1.78, 0.05, 36, 1, false, -1.57, 3.14), '#e8eef4', 0, 0.94, 0); s.person(-6.1, -6.1, Math.PI, { shirt: '#1f3357', sit: true }); s.person(-4.7, -6.1, Math.PI, { shirt: '#8c2f33', sit: true });
    [[-8.3, -1.4, -0.45], [-4.3, -0.5, 0.15]].forEach(([x, z, ry], k) => { const at = [x, z, ry]; s.box(at, 0, 1.32, 0, 0.26, 0.3, 0.62, DARK).add(at, new THREE.CylinderGeometry(0.11, 0.08, 0.28, 16).rotateX(Math.PI / 2), '#101317', 0, 1.47, -0.42).box(at, 0.2, 1.5, 0.14, 0.2, 0.14, 0.02, '#8fd0ff', s.glow); [0, 2.1, 4.2].forEach((r) => s.add(at, new THREE.CylinderGeometry(0.022, 0.022, 1.3, 6).translate(0, -0.62, 0), '#3b434c', 0, 1.3, 0, { rx: Math.cos(r) * 0.32, rz: Math.sin(r) * 0.32 })); s.person(x + (k ? 0.1 : -0.1), z + 0.75, ry, { arms: 1.4, shirt: '#232a35', set: true }).soft(x, z, 2); }); [-9, -6.6, -4.2, -1.8].forEach((x) => s.box([x, -3.2, 0], 0, 2.62, 0, 0.24, 0.26, 0.34, '#14181d').box([x, -3.2, 0], 0, 2.6, -0.05, 0.19, 0.03, 0.26, LIT, s.glow)); s.desk(4.4, -5.8, 0, [0, 3], { set: true }); s.desk(7.6, -5.8, 0, [2, 1], { set: true });
  } },
  enisra: { screens: ['faces', 'shop', 'table', 'lines'], make(s) {
    [-8.2, -4.4].forEach((x, k) => { s.table(x, -4.2, 1.6, 0.9, 1); s.person(x, -5.2, Math.PI, { sit: true, shirt: '#1f4a80' }); s.person(x, -3.3, 0, { sit: true }); s.box([x, -4.2, 0], 0.3, 0.785, 0.1, 0.2, 0.015, 0.28, WHITE); if (!k) s.box([-6.3, -4.2, 0], 0, 0.06, 0, 0.06, 1.5, 2.6, '#a9c6de'); }); const at = [-2, -6.4, 0.12]; s.box(at, 0, 0.6, 0, 2.9, 1.75, 0.07, DARK).screen(at, 0, 1.47, 0.04, 2.75, 1.62, 0); s.person(-2.5, -4.9, 0, { arms: 0.9 }); s.person(-1.4, -4.7, 0.1, { arms: 0.4 }); s.desk(4.4, -5.5, 0, [0, 2]); s.desk(7.6, -5.5, 0, [1, 3]); s.sofa(3.3, -9, Math.PI, 2); s.person(3, -8.9, Math.PI, { sit: true });
  } },
  tessbin: { screens: ['lesson', 'chart', 'world', 'plan'], make(s) {
    const at = [-6.6, -8.4, 0.25]; s.box(at, 0, 0.72, 0, 4.4, 2, 0.06, '#e2e5e6').screen(at, 0, 1.72, 0.04, 4.2, 1.85, 0); s.person(-3.9, -7.6, Math.PI - 0.5, { shirt: '#1f3357', arms: 1.4 }); for (let r = 0; r < 3; r += 1) for (let k = 0; k < 4; k += 1) { const x = -8.9 + k * 2.15 + r * 0.25; const z = -5.3 + r * 1.95; const a = [x, z, 0]; s.box(a, 0, 0.7, 0, 1.3, 0.04, 0.5, '#d4b184').box(a, 0, 0.06, -0.18, 1.1, 0.64, 0.03, '#dfe2e4').box(a, 0.16, 0.745, 0, 0.28, 0.02, 0.2, WHITE); s.chair(a, 0.55); if ((r * 4 + k) % 5 !== 3) s.person(x, z + 0.5, 0, { sit: true, arms: 1 }); }
    s.shelf(5.3, -9.2, 0, 5, 5, books(s)); s.table(5.2, -4.6, 2, 1.2, 1); s.person(5.2, -3.6, 0, { sit: true }); s.person(5.2, -5.6, Math.PI, { sit: true });
  } },
  coffee: { screens: ['world', 'chart'], make(s) {
    const bar = [-6, -6.6, 0]; s.box(bar, 0, 0.06, 0, 7, 1, 0.8, '#4b3020').box(bar, 0, 1.06, 0, 7.2, 0.07, 0.96, '#e8dfce').box(bar, 0, 0.14, 0.41, 6.9, 0.04, 0.02, '#ffd98a', s.glow).soft(-6, -6, 9, 3); s.box(bar, -2, 1.13, -0.1, 1.05, 0.52, 0.56, '#b9bfc5').box(bar, -2, 1.28, 0.19, 0.8, 0.07, 0.05, DARK); for (let k = 0; k < 8; k += 1) { const a = [-6.9 + k * 0.42, -6.5, 0]; s.add(a, new THREE.CylinderGeometry(0.055, 0.035, 0.07, 14), WHITE, 0, 1.17, 0).add(a, new THREE.CylinderGeometry(0.046, 0.046, 0.01, 14), '#4a2410', 0, 1.205, 0); } s.person(-7.2, -7.5, Math.PI, { shirt: '#2f6b52', arms: 1.2 }); s.person(-4, -7.5, Math.PI, { shirt: '#2f6b52', arms: 1.2 }); s.person(-5.4, -5.3, 0, { arms: 1.3 }); s.person(-4.3, -5.2, 0.2, { arms: 1.3, shirt: '#394454' });
    s.shelf(5.2, -9.2, 0, 5.4, 4, (at, lx, y) => { s.box(at, lx, y, 0.02, 0.17, 0.27, 0.11, [NAVY, '#7c3430', '#2f6b52'][Math.floor(s.r() * 3)]).box(at, lx, y + 0.07, 0.08, 0.12, 0.1, 0.005, '#f2e7cf'); return 0.215; }); const m = [-1, -5.2, 0.5]; s.add(m, new THREE.CylinderGeometry(0.5, 0.5, 0.8, 26).rotateX(Math.PI / 2), '#a8362a', 0, 1.25, 0).add(m, new THREE.TorusGeometry(0.5, 0.04, 8, 28), GOLD, 0, 1.25, 0.4).add(m, new THREE.ConeGeometry(0.3, 0.45, 18).rotateX(Math.PI), GOLD, 0, 1.98, 0).box(m, 0, 0.06, 0, 0.7, 0.72, 0.7, DARK).add(m, new THREE.CylinderGeometry(0.55, 0.55, 0.1, 26), '#c9ccd0', 0, 0.75, 0.75).soft(-1, -5, 2.6);
    [[-3, -1.8], [1.8, -2.8], [5.6, -4.6]].forEach(([x, z]) => { s.add([x, z, 0], new THREE.CylinderGeometry(0.48, 0.48, 0.05, 26), WOOD, 0, 0.73, 0).box([x, z, 0], 0, 0.06, 0, 0.07, 0.66, 0.07, DARK).soft(x, z, 2); s.chair([x - 0.8, z, -1.57]); s.chair([x + 0.8, z, 1.57]); s.person(x - 0.78, z, -1.57, { sit: true, arms: 1 }); s.person(x + 0.78, z, 1.57, { sit: true, arms: 1 }); });
  } },
  expo: { screens: ['world', 'shop', 'chart', 'live'], make(s) {
    [[-9, -6.3, '#8a5a3c'], [-5, -6.9, '#2f6b52'], [4, -7.6, '#b5372c'], [8, -7.2, GOLD]].forEach(([x, z, c], k) => { const at = [x, z, 0]; s.box(at, 0, 0.06, -0.9, 3.1, 2.5, 0.08, NAVY).screen(at, 0, 1.62, -0.85, 2.2, 1.35, k).box(at, 0, 2.5, 0, 3.2, 0.1, 1.9, c).box(at, 0, 2.42, 0.95, 3.2, 0.26, 0.05, c).box(at, 0, 0.06, 0.55, 2.4, 0.9, 0.5, WHITE).box(at, 0, 0.96, 0.55, 2.5, 0.05, 0.6, WOOD).soft(x, z, 4.5, 3.5); for (let q = 0; q < 6; q += 1) s.add(at, q % 2 ? new THREE.SphereGeometry(0.11, 12, 9) : new THREE.CylinderGeometry(0.08, 0.1, 0.24, 12), [c, '#e6c27a', '#7c3430', '#f2efe8'][q % 4], -0.95 + q * 0.38, 1.12, 0.5); s.person(x + 0.4, z - 0.15, Math.PI, { shirt: '#f0ede6' }); });
    [[-7.4, -3.9, 0.5], [-6.4, -4, -0.5], [-2.9, -3.2, 0.9], [-1.9, -3.6, -2.2], [0.1, -4.3, -0.2], [5.4, -5, 0.3], [-1.9, -7.7, 0.2], [-9.4, -3.7, 0], [-4.4, -4.5, 0]].forEach(([x, z, ry]) => s.person(x, z, ry, { arms: 0.35 + s.r() * 0.9 }));
  } },
};

/** Light and shade are mixed into the colours once, so a room costs almost nothing to draw. */
function bake(kit, y0) {
  const { p, n, c } = kit;
  for (let k = 0; k < p.length; k += 3) { const window_ = Math.max(0, n[k] * 0.35 + n[k + 2] * 0.85); const b = (0.5 + 0.26 * (n[k + 1] * 0.5 + 0.5) + 0.2 * window_) * (0.84 + 0.16 * clamp((p[k + 1] - y0) / 0.7)) * 1.12; c[k] *= b * 1.05; c[k + 1] *= b; c[k + 2] *= b * 0.93; }
}

export async function createRoom(floor, { logo, glow, breathe }) {
  const room = ROOMS[floor.id]; const y = 9 + floor.level * 3.2 + 0.02; const s = new Set_(y); const wood = new Kit();
  // The shell: pale stone floor with a navy carpet, slatted walls, marble, and warm lines of light
  s.solid.add(lid(TOWER, y + 0.05, -0.5), '#8f8472'); const tile = new THREE.Color();
  for (let x = -15.6; x < 16; x += 1.2) for (let z = -10; z < 14; z += 1.2) { const corner = Math.max(0, z - 4.5); if (Math.abs(x) > 16 - corner * 1.1) continue; const sun = clamp((z + 9) / 20) * 0.3 + clamp((-x - 6) / 9) * 0.3; tile.set('#d8ccb6').multiplyScalar(0.72 + sun + s.r() * 0.045); s.solid.flat(16 + x, y + 0.062, z, 1.185, 1.185, `#${tile.getHexString()}`); }
  for (let k = 0; k < 9; k += 1) for (let q = 0; q < 6; q += 1) s.solid.flat(16 - 9.6 + k * 2, y + 0.07, -7.2 + q * 1.8, 2, 1.8, (k + q) % 2 ? '#66748a' : '#6f7d92'); s.box([-1.6, -2.7, 0], 0, 0.058, 0, 18.3, 0.01, 11.1, '#b98f3c');
  s.solid.add(lid(TOWER, y + 3.04, -0.5), '#e9e1d1'); s.box([0, -10.5, 0], 0, 0.06, 0, 31, 3, 0.1, '#6d5440'); for (let x = -14.6; x < 14.7; x += 0.21) if (x < -2.6 || x > 1.7) wood.box(16 + x, y + 0.06, -10.4, 0.1, 2.98, 0.1, '#ab8560');
  s.box([-0.45, -10.42, 0], 0, 0.06, 0, 4.3, 2.98, 0.2, '#efe6d5'); [-2.66, 1.76].forEach((x) => s.box([x, -10.3, 0], 0, 0.06, 0, 0.05, 2.98, 0.05, '#ffdf9c', s.glow)); s.screen([-0.45, -10.3, 0], 0, 1.72, 0, 3.7, 1.85, null);
  for (let s_ = 8; s_ < TOWER.length - 8; s_ += 2.1) { const p = TOWER.at(s_); if (p.z > -10.3) s.solid.box(p.x - p.nx * 0.52, y + 0.06, p.z - p.nz * 0.52, 0.07, 2.98, 0.12, '#2c343d', Math.atan2(p.nx, p.nz)); }
  s.solid.add(sweep(TOWER, [[-0.7, y + 0.34], [-0.4, y + 0.34], [-0.4, y + 0.06]].reverse(), { s0: 8, s1: TOWER.length - 8 }), '#e6e0d3'); s.solid.add(sweep(TOWER, [[-0.72, y + 0.06], [-0.72, y + 0.36], [-0.4, y + 0.36]].reverse(), { s0: 8, s1: TOWER.length - 8 }), '#e9e3d6');
  s.box([-1.6, -3.1, 0], 0, 3.02, 0, 18.6, 0.015, 12.4, '#4a3524'); for (let x = -10.8; x < 7.7; x += 0.3) s.box([x, -3.1, 0], 0, 2.86, 0, 0.1, 0.15, 12.4, '#b3906a'); // wooden slats above the carpet
  [[-11, 12.4], [7.8, 12.4]].forEach(([x, d]) => s.box([x, -3.1, 0], 0, 2.98, 0, 0.1, 0.03, d, '#fff3d6', s.glow)); [5.4, 8.2].forEach((z) => s.box([-1, z, 0], 0, 3.0, 0, 17, 0.025, 0.1, '#fff3d6', s.glow)); [[-5.2, -3.2, 1.9], [-3.4, -4.1, 1.2], [3.6, -4.4, 1.5]].forEach(([x, z, r], k) => { s.add([x, z, 0], new THREE.TorusGeometry(r, 0.05, 8, 56).rotateX(Math.PI / 2), '#fff0c4', 0, 2.5 + (k % 2) * 0.16, 0, {}, s.glow); [0, 2.1, 4.2].forEach((a) => s.box([x, z, 0], Math.cos(a) * r, 2.5, Math.sin(a) * r, 0.012, 0.5, 0.012, '#c9a24a')); });
  s.plant(-3.3, -9.7, 1.1).plant(2.4, -9.7, 1.1).plant(-12.6, 1.4, 1.25).plant(10.8, -8.9, 1.2).plant(-10.6, 6.6, 1.25);
  await breathe(); room.make(s); await breathe(); [s.solid, wood].forEach((k) => bake(k, y));
  const group = new THREE.Group(); const plain = (o = {}) => new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, ...o }); const picture = pictures(floor, room.screens, logo);
  const parts = [[s.solid, plain({ side: THREE.DoubleSide })], [wood, plain()], [s.glow, plain({ side: THREE.DoubleSide })], [s.view, plain({ map: picture })]]; parts.forEach(([k, m]) => { const mesh = k.mesh(m); mesh.renderOrder = -7; group.add(mesh); });
  const shade = s.shade.mesh(new THREE.MeshBasicMaterial({ map: glow, color: '#1a120a', transparent: true, opacity: 0.5, depthWrite: false })); shade.renderOrder = 1; group.add(shade);
  return { group, picture, dispose() { group.removeFromParent(); group.children.forEach((m) => { m.geometry.dispose(); m.material.dispose(); }); picture.dispose(); } };
}
