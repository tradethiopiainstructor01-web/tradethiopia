// Runs a 3D login design that is one scene to look at: the coffee journey and Genna night.
// It follows the same rules as the tower: shown only when completely ready, still while someone
// signs in, half speed when nobody moves, and less sharp before it can feel slow.
import * as THREE from 'three';
import { clamp, mix } from '../tower/kit';
import { glowTexture, loadImage } from '../tower/textures';
import { QUALITY } from '../tower/hardware';

export async function startStage(canvas, make, { onReady, onTooSlow, onStep, isStopped, isHeld }) {
  const pause = async () => { do { await new Promise((r) => setTimeout(r, isHeld() ? 60 : 0)); } while (isHeld() && !isStopped()); }; // eslint-disable-line no-await-in-loop
  const logo = await loadImage('/logo.png');
  if (isStopped()) return null;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.debug.checkShaderErrors = false; // asking for errors makes the page wait for the graphics card
  const gl = renderer.getContext();
  const caughtUp = async () => {
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    for (let k = 0; fence && k < 400 && !gl.isContextLost() && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED; k += 1) await new Promise((r) => setTimeout(r, 12)); // eslint-disable-line no-await-in-loop
    gl.deleteSync(fence);
  };
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const shared = { time: { value: 0 }, pixels: { value: 800 }, glow: glowTexture() };
  let gone = false; let frame = 0; let play = null; let observer = null; const listeners = [];
  const dispose = () => {
    if (gone) return; gone = true; cancelAnimationFrame(frame); observer?.disconnect(); listeners.forEach((off) => off());
    play?.scene.traverse((o) => { o.geometry?.dispose(); [].concat(o.material || []).forEach((m) => { Object.values(m).forEach((v) => v?.isTexture && v.dispose()); m.dispose(); }); o.dispose?.(); });
    renderer.dispose(); renderer.forceContextLoss();
  };
  const listen = (target, name, fn, options) => { target.addEventListener(name, fn, options); listeners.push(() => target.removeEventListener(name, fn, options)); };

  let level = 3; let time = 0; let last = 0; let lastTouch = performance.now(); let ready = false; let measured = []; let warm = 0; let light = 1; let step = -1; let lastActive = false; let settle = 0;
  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  const size = () => {
    const { clientWidth: w, clientHeight: h } = canvas; if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY[level])); renderer.setSize(w, h, false); shared.pixels.value = h * renderer.getPixelRatio();
  };
  size();
  try { play = await make({ renderer, shared, logo, breathe: pause, ready: caughtUp, isStopped: () => gone || isStopped() }); } catch (error) { dispose(); throw error; }
  if (!play || isStopped()) { dispose(); return null; }

  const draw = (dt) => {
    mouse.sx = mix(mouse.sx, mouse.x, 1 - Math.exp(-dt * 2.4)); mouse.sy = mix(mouse.sy, mouse.y, 1 - Math.exp(-dt * 2.4));
    const now = play.tick(dt, canvas.clientWidth / Math.max(1, canvas.clientHeight), mouse) || {};
    const shown = ready ? now.light ?? 1 : 1; if (shown !== light) { light = shown; canvas.style.opacity = light; }
    if (ready && now.step !== undefined && now.step !== step) { step = now.step; onStep?.(step); }
    renderer.render(play.scene, play.camera);
  };
  const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length * 0.6)];
  const loop = (now) => {
    frame = 0; if (gone || isHeld()) return;
    const gap = last ? now - last : 16; const active = !ready || now - lastTouch < 1500;
    if (ready && now - lastTouch > 180000) return; // nobody here: rest until someone moves
    if (!active && gap < 30 && last) { frame = requestAnimationFrame(loop); return; }
    last = now; const dt = Math.min(0.05, gap / 1000); time += dt; shared.time.value = time;
    if (!ready) { // finds the right sharpness while still hidden
      warm += 1; if (warm > 3 && gap < 400) measured.push(gap);
      if (measured.length >= 20) { const ms = middle(measured); measured = []; if (ms > 24 && level > 0) { level -= 1; size(); } else { ready = true; lastTouch = now; play.start?.(0); onReady?.(); } }
    } else if (active && lastActive) {
      settle += 1; if (settle > 25 && gap < 400) measured.push(gap);
      if (measured.length >= 45) { const ms = middle(measured); measured = []; if (ms > 24 && level > 0) { level = Math.max(0, level - (ms > 45 ? 2 : 1)); settle = 0; size(); } else if (ms > 60 && level === 0) onTooSlow?.(); }
    }
    lastActive = active; draw(dt); frame = requestAnimationFrame(loop);
  };
  const awake = () => { lastTouch = performance.now(); if (!frame && !document.hidden && !gone && !isHeld()) { last = 0; frame = requestAnimationFrame(loop); } };
  observer = new ResizeObserver(() => { size(); if (!gone) draw(0); }); observer.observe(canvas);
  listen(window, 'pointermove', (e) => { if (e.pointerType === 'mouse') { mouse.x = clamp((e.clientX / window.innerWidth) * 2 - 1, -1, 1); mouse.y = clamp((e.clientY / window.innerHeight) * 2 - 1, -1, 1); } awake(); }, { passive: true });
  listen(window, 'keydown', awake);
  listen(document, 'visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(frame); frame = 0; } else awake(); });
  listen(canvas, 'webglcontextlost', (e) => { e.preventDefault(); if (!gone) onTooSlow?.(); });
  play.start?.(0); awake();
  return { dispose, wake: awake };
}
