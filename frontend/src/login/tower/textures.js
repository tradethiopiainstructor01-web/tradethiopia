// Pictures drawn by the page itself: nothing to download, so the scene stays small and works offline.
import * as THREE from 'three';
import { seeded } from './kit';

const canvas = (w, h, draw) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  return c;
};
export const toTexture = (c, { srgb = true, repeat = false, aniso = 4 } = {}) => {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = aniso;
  return t;
};

/** Seamless soft noise for the clouds. */
export function cloudTexture(size = 256) {
  const rnd = seeded(7);
  const grids = [4, 8, 16, 32, 64].map((n) => ({ n, v: Float32Array.from({ length: n * n }, rnd) }));
  const data = new Uint8Array(size * size * 4);
  const ease = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let sum = 0; let amp = 0.5;
      for (const { n, v } of grids) {
        const fx = (x / size) * n; const fy = (y / size) * n;
        const x0 = Math.floor(fx); const y0 = Math.floor(fy); const tx = ease(fx - x0); const ty = ease(fy - y0);
        const x1 = (x0 + 1) % n; const y1 = (y0 + 1) % n;
        const a = v[y0 * n + x0] * (1 - tx) + v[y0 * n + x1] * tx; const b = v[y1 * n + x0] * (1 - tx) + v[y1 * n + x1] * tx;
        sum += (a * (1 - ty) + b * ty) * amp; amp *= 0.5;
      }
      const k = (y * size + x) * 4; data[k] = data[k + 1] = data[k + 2] = Math.min(255, sum * 263); data[k + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** City building fronts: 8 x 8 windows; a second picture holds only the lit ones. */
export function facadeTextures(style) {
  const rnd = seeded(style * 31 + 5); const n = 8; const c = 64;
  const lit = Array.from({ length: n * n }, () => rnd());
  const color = canvas(n * c, n * c, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 900; k += 1) { g.fillStyle = `rgba(60,50,40,${rnd() * 0.05})`; g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 20, 1 + rnd() * 30); }
    for (let r = 0; r < n; r += 1) for (let q = 0; q < n; q += 1) {
      const x = q * c; const y = r * c;
      const glass = g.createLinearGradient(x, y, x + c, y + c); const b = 38 + rnd() * 34;
      glass.addColorStop(0, `rgb(${b + 34},${b + 52},${b + 74})`); glass.addColorStop(1, `rgb(${b * 0.6},${b * 0.75},${b})`);
      g.fillStyle = glass;
      if (style === 0) { g.fillRect(x + 12, y + 14, 40, 34); g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x + 12, y + 14, 40, 4); g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(x + 31, y + 14, 2, 34); g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(x + 8, y + 49, 48, 3); }
      else { g.fillRect(x, y + 10, c, 38); g.fillStyle = 'rgba(255,255,255,.6)'; g.fillRect(x + 30, y + 10, 3, 38); g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x, y + 10, c, 4); g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(x, y + 58, c, 6); }
    }
  });
  const glow = canvas(n * c, n * c, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    lit.forEach((v, k) => {
      if (v < 0.52) return;
      const x = (k % n) * c; const y = Math.floor(k / n) * c;
      g.fillStyle = v > 0.93 ? '#a9c8ee' : `rgb(255,${176 + v * 40 | 0},${90 + v * 60 | 0})`; g.globalAlpha = 0.45 + (v - 0.52);
      if (style === 0) g.fillRect(x + 12, y + 18, 40, 30); else g.fillRect(x, y + 14, c, 34);
    });
  });
  return { map: toTexture(color, { repeat: true }), emissiveMap: toTexture(glow, { repeat: true }) };
}

/** A soft round glow, used for lamps, headlights and the sun on the ground. */
export const glowTexture = () => toTexture(canvas(64, 64, (g) => {
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
}));

export const leafTexture = () => toTexture(canvas(128, 128, (g) => {
  const rnd = seeded(11);
  for (let k = 0; k < 260; k += 1) {
    const a = rnd() * 6.28; const d = Math.sqrt(rnd()) * 52; const b = 0.55 + rnd() * 0.45;
    g.save(); g.translate(64 + Math.cos(a) * d, 64 + Math.sin(a) * d); g.rotate(rnd() * 6.28);
    g.fillStyle = `rgb(${142 * b | 0},${178 * b | 0},${88 * b | 0})`; g.beginPath(); g.ellipse(0, 0, 9, 4.6, 0, 0, 6.3); g.fill(); g.restore();
  }
}));

export const frondTexture = () => toTexture(canvas(64, 256, (g) => {
  g.strokeStyle = '#6f8f3c'; g.lineWidth = 3; g.beginPath(); g.moveTo(32, 256); g.lineTo(32, 0); g.stroke();
  for (let y = 4; y < 246; y += 6) {
    const w = 30 * Math.sin(Math.PI * Math.min(1, 0.12 + (y / 256) * 0.95));
    g.strokeStyle = y % 12 ? '#5f8a34' : '#7fa548'; g.lineWidth = 3.4;
    g.beginPath(); g.moveTo(32, y + 10); g.lineTo(32 - w, y - 4); g.moveTo(32, y + 10); g.lineTo(32 + w, y - 4); g.stroke();
  }
}));

/** The cut-out white lattice on the lower floors, as in the architects' drawings. */
export function latticeTexture(repeats) {
  const one = 512; const h = 128;
  const t = toTexture(canvas(one, h, (g) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, one, h);
    g.globalCompositeOperation = 'destination-out'; g.lineJoin = 'round'; g.lineWidth = 16; g.strokeStyle = '#000';
    const hole = (pts) => { g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.stroke(); };
    hole([[20, 18], [168, 18], [104, 108], [20, 108]]);
    hole([[204, 20], [222, 70], [196, 106], [146, 106]]);
    hole([[240, 18], [304, 18], [280, 74], [262, 74]]);
    hole([[250, 108], [292, 108], [271, 96]]);
    hole([[338, 20], [396, 106], [344, 106], [318, 70]]);
    hole([[374, 18], [492, 18], [492, 108], [436, 108]]);
  }), { repeat: true, aniso: 8 });
  t.repeat.set(repeats, 1);
  return t;
}

/** Road seen from above: asphalt with lane lines. u runs across the road, v along it (24 m). */
export function roadTexture(lanes, { median = false } = {}) {
  const t = toTexture(canvas(256, 256, (g, w, h) => {
    const rnd = seeded(3);
    g.fillStyle = '#3b3f46'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 2600; k += 1) { const b = 45 + rnd() * 40; g.fillStyle = `rgba(${b},${b},${b + 5},.35)`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
    g.fillStyle = '#e9e9e4'; g.fillRect(5, 0, 3, h); g.fillRect(w - 8, 0, 3, h);
    for (let k = 1; k < lanes; k += 1) {
      const x = (w * k) / lanes;
      if (k === lanes / 2) { g.fillStyle = '#d8a728'; g.fillRect(x - (median ? 7 : 3), 0, 3, h); g.fillRect(x + (median ? 5 : 1), 0, 3, h); } else { g.fillStyle = '#e9e9e4'; g.fillRect(x - 1, 20, 3, 100); g.fillRect(x - 1, 148, 3, 100); }
    }
  }), { repeat: true, aniso: 8 });
  return t;
}

export const pavingTexture = () => {
  const t = toTexture(canvas(256, 256, (g, w, h) => {
    const rnd = seeded(19); g.fillStyle = '#c3beb5'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 8; y += 1) for (let x = 0; x < 4; x += 1) { const b = 178 + rnd() * 24; g.fillStyle = `rgb(${b},${b - 4},${b - 13})`; g.fillRect(x * 64 + (y % 2 ? 32 : 0) + 1, y * 32 + 1, 62, 30); }
  }), { repeat: true, aniso: 8 });
  return t;
};

export const helipadTexture = () => toTexture(canvas(256, 256, (g) => {
  g.fillStyle = '#4a4f57'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#e3a51a'; g.lineWidth = 9; g.beginPath(); g.arc(128, 128, 108, 0, 7); g.stroke();
  g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.arc(128, 128, 84, 0, 7); g.stroke();
  g.fillStyle = '#fff'; g.fillRect(88, 78, 18, 100); g.fillRect(150, 78, 18, 100); g.fillRect(100, 119, 56, 18);
}));

export const loadImage = (src) => new Promise((done) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = src; });

const brand = (g, logo, x, y, size, ink) => {
  if (logo) g.drawImage(logo, x, y, size * (logo.width / logo.height), size);
  const tx = x + size * 1.02; g.fillStyle = ink; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = `900 ${size * 0.4}px Georgia, serif`; g.fillText('TradeEthiopia', tx, y + size * 0.53);
  const w = g.measureText('TradeEthiopia').width;
  g.font = `900 ${size * 0.24}px Georgia, serif`; g.fillText('GROUP', tx, y + size * 0.79);
  g.fillStyle = '#e3a51a'; g.fillRect(tx, y + size * 0.87, w, size * 0.022);
  return w;
};

/** The big screen on the building. `scene` picks what it shows. */
export function drawScreen(c, logo, { scene, clock, dots, party = '' }) {
  const g = c.getContext('2d'); const { width: w, height: h } = c;
  const bg = g.createLinearGradient(0, 0, w, h); bg.addColorStop(0, '#07172e'); bg.addColorStop(0.55, '#0d2d58'); bg.addColorStop(1, '#081a33');
  g.globalAlpha = 1; g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = '#5f8fce'; g.globalAlpha = 0.4;
  dots.forEach(([u, q]) => g.fillRect(u * w, q * h, 3, 3));
  g.globalAlpha = 1;
  if (scene === 'private') {
    g.strokeStyle = '#ffcf6b'; g.lineWidth = 9; g.beginPath(); g.arc(w / 2 - 210, h / 2 - 22, 26, Math.PI, 0); g.stroke();
    g.fillStyle = '#ffcf6b'; g.fillRect(w / 2 - 248, h / 2 - 22, 76, 60);
    g.fillStyle = '#fff'; g.font = '700 48px Georgia, serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('We are not looking', w / 2 - 146, h / 2 + 6);
  } else if (scene === 'party') {
    g.fillStyle = '#ffcf6b'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 64px Georgia, serif'; g.fillText(party ? 'We are celebrating' : 'We are celebrating today', w / 2, h / 2 - (party ? 46 : 0), w - 80);
    g.fillStyle = '#fff'; let size = 56; do { size -= 2; g.font = `700 ${size}px Georgia, serif`; } while (size > 26 && g.measureText(party).width > w - 90); g.fillText(party, w / 2, h / 2 + 44, w - 70);
  } else if (scene === 'world') {
    g.fillStyle = '#fff'; g.font = '700 58px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Connecting Ethiopia', w / 2, h / 2 - 32);
    g.fillStyle = '#ffcf6b'; g.fillText('to the world', w / 2, h / 2 + 38);
  } else if (scene === 'clock') {
    g.fillStyle = '#ffcf6b'; g.font = '700 120px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(clock, w / 2, h / 2 - 14);
    g.fillStyle = '#fff'; g.font = '500 30px Georgia, serif'; g.fillText('Addis Ababa', w / 2, h / 2 + 76);
  } else {
    g.font = `900 ${190 * 0.4}px Georgia, serif`; const total = 190 * 1.02 + g.measureText('TradeEthiopia').width;
    brand(g, logo, (w - total) / 2, h / 2 - 95, 190, '#fff');
  }
}

export const signTexture = (logo) => toTexture(canvas(256, 384, (g, w, h) => {
  g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, w, h);
  if (logo) { const s = 170; g.drawImage(logo, (w - s * (logo.width / logo.height)) / 2, 30, s * (logo.width / logo.height), s); }
  g.fillStyle = '#0b2545'; g.textAlign = 'center'; g.font = '900 37px Georgia, serif'; g.fillText('TradeEthiopia', w / 2, 262); g.font = '900 32px Georgia, serif'; g.fillText('GROUP', w / 2, 306);
}));

/** Lobby wall: lit marble with the company name. */
export const marbleTexture = (logo) => toTexture(canvas(1024, 688, (g, w, h) => {
  const rnd = seeded(23); const b = g.createLinearGradient(0, 0, 0, h); b.addColorStop(0, '#fff6e2'); b.addColorStop(0.5, '#eee3cf'); b.addColorStop(1, '#cdbfa6');
  g.fillStyle = b; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 26; k += 1) {
    let x = rnd() * w; let y = rnd() * h; g.strokeStyle = k % 3 ? 'rgba(120,105,85,.22)' : 'rgba(190,140,40,.45)'; g.lineWidth = 0.6 + rnd() * 1.6; g.beginPath(); g.moveTo(x, y);
    for (let j = 0; j < 14; j += 1) { x += 12 + rnd() * 26; y += (rnd() - 0.42) * 34; g.lineTo(x, y); } g.stroke();
  }
  g.strokeStyle = 'rgba(120,100,70,.35)'; g.lineWidth = 1.5; for (let k = 1; k < 6; k += 1) { g.beginPath(); g.moveTo((w * k) / 6, 0); g.lineTo((w * k) / 6, h); g.stroke(); }
  g.font = `900 ${150 * 0.4}px Georgia, serif`; const total = 150 * 1.02 + g.measureText('TradeEthiopia').width;
  brand(g, logo, (w - total) / 2, 200, 150, '#0b2545');
}));

export const bannerTexture = (logo) => toTexture(canvas(128, 320, (g, w, h) => {
  const b = g.createLinearGradient(0, 0, 0, h); b.addColorStop(0, '#15406f'); b.addColorStop(1, '#071a33'); g.fillStyle = b; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#d99a00'; g.lineWidth = 3; g.strokeRect(5, 5, w - 10, h - 10);
  if (logo) g.drawImage(logo, 24, 26, 80 * (logo.width / logo.height), 80);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '700 15px Georgia, serif'; ['Connecting', 'Markets,', 'Empowering', 'Business'].forEach((t, k) => g.fillText(t, w / 2, 160 + k * 26));
}));

/** A eucalyptus seen from far away: a thin stem under a loose crown. */
export const treeTexture = () => toTexture(canvas(64, 64, (g) => {
  const rnd = seeded(41); g.fillStyle = '#8d8571'; g.fillRect(31, 26, 2, 36);
  for (let k = 0; k < 70; k += 1) { const y = rnd(); const b = 0.5 + rnd() * 0.5; g.fillStyle = `rgb(${120 * b | 0},${150 * b | 0},${104 * b | 0})`; g.beginPath(); g.ellipse(32 + (rnd() - 0.5) * 30 * (0.35 + y * 0.8), 7 + y * 36, 5, 4, 0, 0, 7); g.fill(); }
}));

/** One repeat of Tibeb, the woven border of Ethiopian cloth: diamonds inside diamonds. */
export function tibebTexture() {
  const n = 24; const data = new Uint8Array(n * n * 4);
  const thread = { w: [255, 240, 214], r: [226, 44, 38], g: [26, 168, 84], y: [255, 184, 28], b: [44, 104, 226], _: [0, 0, 0] };
  const rows = 'wwrryyrr_ggyygg_bbyybb_rrww'; // from the middle of a diamond to the middle of the next
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) {
    const d = Math.abs(x - 11.5) + Math.abs(y - 11.5); const cross = (Math.abs(x - 11.5) < 1 || Math.abs(y - 11.5) < 1) && d < 4;
    (cross ? thread.w : thread[rows[Math.min(rows.length - 1, Math.floor(d))]]).forEach((v, k) => { data[(y * n + x) * 4 + k] = v; }); data[(y * n + x) * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, n, n); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** The greeting for the light net: letters in red, a soft shade around them in green. */
export function greetingTexture() {
  const c = document.createElement('canvas'); c.width = 768; c.height = 1024; const texture = toTexture(c, { srgb: false });
  const write = ({ am, en }) => {
    const g = c.getContext('2d'); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, 768, 1024); g.textAlign = 'center'; g.textBaseline = 'middle';
    [[am, 0, "'Nyala','Noto Sans Ethiopic','Noto Serif Ethiopic','Abyssinica SIL','Ebrima','Kefa',sans-serif"], [en, 512, "Georgia,'Times New Roman',serif"]].forEach(([text, top, font]) => {
      const gap = text.indexOf(' '); const lines = gap > 0 ? [text.slice(0, gap), text.slice(gap + 1)] : [text];
      let size = 250; g.font = `700 ${size}px ${font}`; const widest = Math.max(...lines.map((l) => g.measureText(l).width)); size = Math.min(230, (size * 640) / widest);
      [['#00ff00', 46], ['#ff0000', 0]].forEach(([ink, blur]) => {
        g.globalCompositeOperation = 'lighter'; g.font = `700 ${size}px ${font}`; g.fillStyle = ink; g.shadowColor = ink; g.shadowBlur = blur;
        lines.forEach((l, k) => { for (let q = 0; q < (blur ? 3 : 1); q += 1) g.fillText(l, 384, top + 256 + (k - (lines.length - 1) / 2) * size * 0.98); });
      }); g.shadowBlur = 0;
    });
    texture.needsUpdate = true;
  };
  return { texture, write };
}
