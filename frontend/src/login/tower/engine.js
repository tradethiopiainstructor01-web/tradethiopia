// Runs the 3D tower scene. It watches its own speed and lowers its quality before it can feel
// slow, rests when nobody is using it, and stops completely when the page is hidden.
import * as THREE from 'three';
import { clamp, mix } from './kit';
import { createSky } from './sky';
import { createBuilding, TOP } from './building';
import { createCity } from './city';
import { createLife } from './life';
import { createEthiopia } from './ethiopia';
import { createFireworks, createLightNet } from './lights';
import { glowTexture, loadImage } from './textures';
import { QUALITY } from './hardware';
import { LOGIN_VIEW } from './stops';
import { floorAt } from './floors';

const CENTRE = { x: 8, z: 0 };
const GATE = { from: [16, 5, 52], at: [16, 6, 0] }; // the way in and out of the lobby


export async function startTower(canvas, { hour, onReady, onTooSlow, onRing, onFloor, onPick, isStopped, isHeld }) {
  // One short break between steps; a long one while the person is signing in.
  const pause = async () => { do { await new Promise((r) => setTimeout(r, isHeld() ? 60 : 0)); } while (isHeld() && !isStopped()); }; // eslint-disable-line no-await-in-loop
  const logo = await loadImage('/logo.png');
  if (isStopped()) return null;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.debug.checkShaderErrors = false; // asking for errors makes the page wait for the graphics card
  const gl = renderer.getContext();
  // Waits until the graphics card has caught up, without holding up the page.
  const caughtUp = async () => {
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    for (let k = 0; fence && k < 400 && !gl.isContextLost() && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED; k += 1) await new Promise((r) => setTimeout(r, 12)); // eslint-disable-line no-await-in-loop
    gl.deleteSync(fence);
  };
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.8, 4200);
  const shared = { night: { value: 0 }, time: { value: 0 }, pixels: { value: 800 }, wake: { value: 0 }, known: { value: 0 }, traffic: { t: 0 }, glow: glowTexture(), breathe: pause };
  let gone = false;
  const dispose = () => {
    if (gone) return; gone = true;
    cancelAnimationFrame(frame); clearTimeout(resting); observer?.disconnect(); listeners.forEach((off) => off());
    scene.traverse((o) => { o.geometry?.dispose(); [].concat(o.material || []).forEach((m) => { Object.values(m).forEach((v) => v?.isTexture && v.dispose()); m.dispose(); }); o.dispose?.(); });
    renderer.dispose(); renderer.forceContextLoss();
  };
  let frame = 0; let resting = 0; let observer = null; let sky = null; const listeners = [];
  const listen = (target, name, fn, options) => { target.addEventListener(name, fn, options); listeners.push(() => target.removeEventListener(name, fn, options)); };

  // Built in small steps, so typing stays smooth while the city is being made.
  try {
    sky = createSky(scene, renderer); shared.sky = sky; await caughtUp(); if (isStopped()) { dispose(); return null; }
    // eslint-disable-next-line no-var
    var building = await createBuilding(scene, shared, logo); await pause(); if (isStopped()) { dispose(); return null; }
    // eslint-disable-next-line no-var
    var city = await createCity(scene, shared); await pause(); if (isStopped()) { dispose(); return null; }
    // eslint-disable-next-line no-var
    var life = await createLife(scene, shared, city); await pause(); if (isStopped()) { dispose(); return null; }
    // eslint-disable-next-line no-var
    var ethiopia = await createEthiopia(scene, shared); await pause(); if (isStopped()) { dispose(); return null; }
    // eslint-disable-next-line no-var
    var net = createLightNet(scene, shared); var fireworks = createFireworks(scene, shared); await pause(); // eslint-disable-line no-redeclare
  } catch (error) { dispose(); throw error; }

  city.solids.push([-4, 36, -19, -10, TOP + 14]); // the tower's back wall stands above its roof

  let ready = false; let warm = 0;
  // --- State -------------------------------------------------------------------------
  let mode = 'login'; let sunHour = hour; let wantedHour = hour; let time = 0; let level = 3;
  let down = 0; let offset = 0; let wantedOffset = 0; let zoom = 1; let wantedZoom = 1;
  const turn = { yaw: 0, pitch: 0, wantYaw: 0, wantPitch: 0 };
  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  const view = { from: new THREE.Vector3(...LOGIN_VIEW.from), at: new THREE.Vector3(...LOGIN_VIEW.at), inside: false };
  let trip = []; let leg = null; let current = LOGIN_VIEW;
  const fly = { pos: new THREE.Vector3(), yaw: 0, v: 0, vy: 0, turn: 0, cam: new THREE.Vector3(), look: new THREE.Vector3(), keys: {}, got: 0 };
  let routesShown = 0; let screenScene = 'logo'; let screenAt = 0; let secret = false; let party = null; let lastTouch = performance.now();

  const nightAt = () => { shared.night.value = sky.state.night; building.setNight(sky.state.night); city.setNight(sky.state.night); life.setNight(sky.state.night); ethiopia.setHour(sunHour, sky.state.night); net.setNight(sky.state.night); };
  sky.setHour(sunHour, true); nightAt();
  const clockText = () => { const d = new Date(); return `${String((d.getUTCHours() + 3) % 24).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
  const paintScreen = () => building.screen(secret ? 'private' : screenScene, clockText(), party?.text);
  paintScreen();

  let lensNow = () => {}; // the lens of the room, if we are in one
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas; if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY[level])); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.fov = w / h < 0.8 ? 58 : 42; lensNow();
    shared.pixels.value = (h * renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    camera.updateProjectionMatrix();
  };
  observer = new ResizeObserver(() => { resize(); if (ready && !gone) renderer.render(scene, camera); }); observer.observe(canvas); resize();

  // --- Travelling between places -------------------------------------------------------
  const polar = (p) => ({ a: Math.atan2(p.z - CENTRE.z, p.x - CENTRE.x), r: Math.hypot(p.x - CENTRE.x, p.z - CENTRE.z), y: p.y });
  const travel = (stop, quick) => {
    trip = [];
    if (stop.room && !view.inside) trip.push({ from: [stop.from[0] - 3, stop.from[1] + 1.4, 47], at: [stop.at[0] + 3, stop.at[1], 0] }); // to the window, then in
    else if (Boolean(stop.inside) !== view.inside) trip.push(GATE);
    trip.push(stop); current = stop; leg = null; turn.wantYaw = 0; turn.wantPitch = 0; wantedZoom = 1;
    if (quick) { view.from.set(...stop.from); view.at.set(...stop.at); view.inside = Boolean(stop.inside); trip = []; }
  };
  const nextLeg = () => {
    const to = trip.shift(); const from = view.from.clone(); const end = new THREE.Vector3(...to.from);
    const straight = view.inside || to.inside; const a = polar(from); const b = polar(end);
    let da = b.a - a.a; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    const length = from.distanceTo(end);
    leg = { t: 0, time: clamp(1.4 + length / 85, 1.6, 4), from, end, straight, a, b, da, at0: view.at.clone(), at1: new THREE.Vector3(...to.at), inside: Boolean(to.inside) };
  };
  const moveView = (dt) => {
    if (!leg && trip.length && !(trip[0].room && !roomReady())) nextLeg(); // wait outside until the room is there
    if (!leg) return;
    leg.t = Math.min(1, leg.t + dt / leg.time); const e = leg.t < 0.5 ? 4 * leg.t ** 3 : 1 - (-2 * leg.t + 2) ** 3 / 2;
    if (leg.straight) view.from.lerpVectors(leg.from, leg.end, e);
    else { // around the tower, never through it
      const ang = leg.a.a + leg.da * e; const r = mix(leg.a.r, leg.b.r, e) + Math.sin(e * Math.PI) * Math.min(26, Math.abs(leg.da) * 18);
      view.from.set(CENTRE.x + Math.cos(ang) * r, mix(leg.a.y, leg.b.y, e), CENTRE.z + Math.sin(ang) * r);
    }
    view.at.lerpVectors(leg.at0, leg.at1, e);
    if (leg.t >= 1) { view.inside = leg.inside; leg = null; }
  };

  // --- Departments: one room at a time, built when someone goes there ------------------------
  let room = null; let roomId = null; let cutting = null; let light = 1; let lens = 0;
  lensNow = () => { if (lens) camera.fov = mix(camera.fov, camera.aspect < 0.8 ? 72 : 54, lens); };
  const roomReady = () => Boolean(room) && roomId === current.id;
  const openRoom = async (floor) => {
    roomId = floor?.id || null; room?.dispose(); room = null; if (!floor) return;
    try { const { createRoom } = await import('./rooms'); const made = await createRoom(floor, { logo, glow: shared.glow, breathe: pause });
      if (!gone) { renderer.initTexture(made.picture); await renderer.compileAsync(made.group, camera, scene); await caughtUp(); } // no black screens on arrival
      if (gone || roomId !== floor.id) { made.dispose(); return; } room = made; scene.add(made.group); awake(); } catch (error) { console.warn('This floor could not open:', error?.message); if (roomId === floor.id) onPick?.(null); }
  };
  const go = (stop) => {
    const fromRoom = Boolean(current.room) && (view.inside || Boolean(leg)); const same = current.id === stop.id;
    if (same) { travel(stop, false); return; }
    if (fromRoom || (view.inside && stop.room)) { // between floors: a short dark moment, like lift doors
      current = stop; cutting = { stop, t: 0, moved: false }; return;
    }
    travel(stop); openRoom(stop.room ? stop : null);
  };
  const cut = (dt) => {
    if (!cutting) return 1; const c = cutting; c.t += dt;
    if (!c.moved) { if (c.t < 0.28) return 1 - c.t / 0.28; if (!c.asked) { c.asked = true; openRoom(c.stop.room ? c.stop : null); } if (c.stop.room && !roomReady()) return 0; const out = !c.stop.inside; travel(c.stop, true); turn.yaw = 0; turn.pitch = 0; lens = c.stop.room ? 1 : 0; if (out) view.inside = false; c.moved = true; c.t = 0; return 0; }
    if (c.t >= 0.4) { cutting = null; return 1; } return c.t / 0.4;
  };

  const UP = new THREE.Vector3(0, 1, 0); const arm = new THREE.Vector3(); const at = new THREE.Vector3(); const side = new THREE.Vector3();
  const aimCamera = (dt) => {
    const k = 1 - Math.exp(-dt * 6);
    turn.yaw = mix(turn.yaw, turn.wantYaw, k); turn.pitch = mix(turn.pitch, turn.wantPitch, k); zoom = mix(zoom, wantedZoom, k);
    mouse.sx = mix(mouse.sx, mouse.x, 1 - Math.exp(-dt * 2.4)); mouse.sy = mix(mouse.sy, mouse.y, 1 - Math.exp(-dt * 2.4));
    moveView(dt);
    const drift = mode === 'login' ? Math.sin(time * 0.045) * 0.16 : Math.sin(time * 0.12) * 0.02;
    const yaw = turn.yaw + drift + mouse.sx * 0.05; const pitch = turn.pitch + mouse.sy * 0.025;
    if (view.inside || (leg && leg.inside)) { // standing still, looking round
      arm.copy(view.at).sub(view.from).applyAxisAngle(UP, -yaw); side.crossVectors(arm, UP).normalize(); arm.applyAxisAngle(side, clamp(-pitch, -0.5, 0.5));
      camera.position.copy(view.from); at.copy(view.from).add(arm);
    } else { // walking round what we look at
      arm.copy(view.from).sub(view.at).applyAxisAngle(UP, -yaw).multiplyScalar(zoom);
      const flat = Math.hypot(arm.x, arm.z); const lift = Math.atan2(arm.y, flat); const l = arm.length(); const up = clamp(lift + pitch, -1.2, 1.35);
      arm.set((arm.x / flat) * Math.cos(up) * l, Math.sin(up) * l, (arm.z / flat) * Math.cos(up) * l);
      camera.position.copy(view.at).add(arm);
      // Stay above the ground and the roofs when turning far from the starting place.
      camera.position.y = Math.max(camera.position.y + (1 - Math.cos(yaw)) * 24, 3.2, roofAt(camera.position, 3)); at.copy(view.at);
    }
    camera.lookAt(at);
    // Rooms are seen with a wider lens; passing through the glass is a blink.
    const wide = current.room && (view.inside || (leg && leg.inside)) ? 1 : 0; const was = lens; lens = Math.abs(wide - lens) < 0.003 ? wide : mix(lens, wide, k * 0.7);
    if (lens !== was || lens) { const base = camera.aspect < 0.8 ? 58 : 42; const fov = mix(base, camera.aspect < 0.8 ? 72 : 54, lens); if (Math.abs(fov - camera.fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); } }
    const glass = leg && leg.inside && current.room ? clamp((Math.abs(camera.position.z - 15.6) - 0.6) / 3.4) : 1; const now_ = Math.min(cut(dt), glass); if (now_ !== light) { light = now_; canvas.style.opacity = light; }
  };
  const roofAt = (p, reach) => { let h = 0; for (const [x0, x1, z0, z1, top] of city.solids) if (p.x > x0 - reach && p.x < x1 + reach && p.z > z0 - reach && p.z < z1 + reach && top > h) h = top; return h; };

  // --- Helicopter ------------------------------------------------------------------------
  const startFlight = () => {
    fly.pos.set(18, TOP + 9, 3); fly.yaw = Math.atan2(-(life.rings[0].position.z - 3), life.rings[0].position.x - 18); fly.v = 0; fly.vy = 0; fly.keys = {}; fly.got = 0; fly.cam.copy(camera.position); fly.look.copy(fly.pos);
    life.rings.forEach((r) => { r.visible = true; r.userData.done = false; r.scale.setScalar(1); }); onRing?.(0);
  };
  const pilot = (dt) => {
    const q = fly.keys; const go = (q.forward ? 1 : 0) - (q.back ? 0.6 : 0); const left = (q.left ? 1 : 0) - (q.right ? 1 : 0); const lift = (q.up ? 1 : 0) - (q.down ? 1 : 0);
    fly.v += (go * 34 - fly.v) * (1 - Math.exp(-dt * 1.3)); fly.vy += (lift * 17 - fly.vy) * (1 - Math.exp(-dt * 2.4)); fly.turn += (left * 1.25 - fly.turn) * (1 - Math.exp(-dt * 3.2));
    fly.yaw += fly.turn * dt; const dx = Math.cos(fly.yaw); const dz = -Math.sin(fly.yaw);
    const p = fly.pos; p.x += dx * fly.v * dt; p.z += dz * fly.v * dt; p.y += fly.vy * dt;
    // Soft walls: the tower, the podium, the roofs and the edge of the city.
    if (p.y < TOP + 7.7) { const ox = p.x - 16; const oz = p.z + 1; const d = Math.hypot(ox, oz); if (d < 27) { if (p.y > TOP + 2) p.y = TOP + 7.7; else { p.x = 16 + (ox / (d || 1)) * 27; p.z = -1 + (oz / (d || 1)) * 27; fly.v *= 0.9; } } }
    if (p.x > -52 && p.x < 0 && p.z > -20 && p.z < 30) p.y = Math.max(p.y, 33);
    p.y = clamp(p.y, Math.max(5, roofAt(p, 2)), 260); const far = Math.hypot(p.x, p.z); if (far > 560) { p.x *= 560 / far; p.z *= 560 / far; }
    life.heli.position.copy(p); life.heli.rotation.set(fly.turn * 0.32 * clamp(fly.v / 20, 0.25, 1), fly.yaw, -fly.v * 0.0085);
    life.rings.forEach((r) => {
      if (r.userData.done) { r.scale.multiplyScalar(1 + dt * 2.2); if (r.scale.x > 2.4) r.visible = false; return; }
      if (r.position.distanceTo(p) < 7.5) { r.userData.done = true; fly.got += 1; onRing?.(fly.got); }
    });
    const k = 1 - Math.exp(-dt * 2.6); arm.set(p.x - dx * 25, p.y + 8.5, p.z - dz * 25);
    if (arm.y < TOP + 6) { const ox = arm.x - 16; const oz = arm.z; const d = Math.hypot(ox, oz); if (d < 25) { arm.x = 16 + (ox / (d || 1)) * 25; arm.z = (oz / (d || 1)) * 25; } }
    arm.y = Math.max(arm.y, roofAt(arm, 2) + 2); fly.cam.lerp(arm, k); fly.look.lerp(at.set(p.x + dx * 10, p.y + 1.5, p.z + dz * 10), 1 - Math.exp(-dt * 5));
    camera.position.copy(fly.cam); camera.lookAt(fly.look);
  };
  const cruise = () => { // circling on its own
    const a = time * 0.11 + 2.2; const r = 92 + Math.sin(time * 0.07) * 14; const y = 86 + Math.sin(time * 0.13) * 16;
    life.heli.position.set(14 + Math.cos(a) * r, y, Math.sin(a) * r); life.heli.rotation.set(-0.16, -a - Math.PI / 2, -0.1);
  };

  // --- Input -------------------------------------------------------------------------------
  let drag = null;
  const awake = () => { lastTouch = performance.now(); if (!frame && !document.hidden && !gone && !isHeld()) { last = 0; loop(performance.now()); } };
  listen(canvas, 'pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture?.(e.pointerId); awake(); });
  listen(canvas, 'pointermove', (e) => {
    if (!drag) return;
    const s = view.inside ? -0.0035 : 0.0055; turn.wantYaw += (e.clientX - drag.x) * s; turn.wantPitch = clamp(turn.wantPitch + (e.clientY - drag.y) * 0.0035, -0.55, 0.95); drag = { x: e.clientX, y: e.clientY };
  });
  // Clicking a floor of the tower goes inside
  const ray = new THREE.Raycaster(); const point = new THREE.Vector2(); let marked = null; let pressed = null; let lookedAt = 0;
  const floorUnder = (e) => {
    if (mode !== 'visit' || view.inside || leg || cutting || trip.length) return null;
    const box = canvas.getBoundingClientRect(); point.set(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2); ray.setFromCamera(point, camera);
    const hit = ray.intersectObject(building.walls, false)[0]; return hit ? floorAt(hit.point.y) : null;
  };
  const markFloor = (floor, e) => { const id = floor?.id || null; if (id !== marked) { marked = id; building.mark(floor ? floor.level : null); canvas.parentElement.style.cursor = floor ? 'pointer' : ''; } onFloor?.(floor ? { floor, x: e.clientX, y: e.clientY } : null); };
  listen(canvas, 'pointermove', (e) => { if (drag || e.pointerType !== 'mouse' || performance.now() - lookedAt < 40) return; lookedAt = performance.now(); const floor = floorUnder(e); if (floor || marked) markFloor(floor, e); });
  listen(canvas, 'pointerleave', (e) => { if (marked) markFloor(null, e); });
  listen(canvas, 'pointerdown', (e) => { pressed = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  listen(canvas, 'pointerup', (e) => { const p = pressed; pressed = null; if (!p || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 7 || performance.now() - p.t > 500) return; const floor = floorUnder(e); if (floor) { markFloor(null, e); onPick?.(floor.id); } });
  ['pointerup', 'pointercancel'].forEach((n) => listen(canvas, n, () => { drag = null; }));
  listen(window, 'pointermove', (e) => { if (e.pointerType === 'mouse') { mouse.x = (e.clientX / window.innerWidth) * 2 - 1; mouse.y = (e.clientY / window.innerHeight) * 2 - 1; } awake(); }, { passive: true });
  listen(window, 'keydown', awake);
  listen(canvas, 'wheel', (e) => { if (mode === 'login') return; e.preventDefault(); wantedZoom = clamp(wantedZoom * (1 + Math.sign(e.deltaY) * 0.09), 0.5, 1.7); awake(); }, { passive: false });
  listen(document, 'visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(frame); clearTimeout(resting); frame = 0; } else awake(); });
  listen(canvas, 'webglcontextlost', (e) => { e.preventDefault(); if (!gone) onTooSlow?.(); });

  // --- The loop -----------------------------------------------------------------------------
  let last = 0; let measured = []; let settle = 0; let trial = [];
  const busy = () => mode !== 'login' || drag || leg || trip.length || Math.abs(wantedHour - sunHour) > 0.01 || performance.now() - lastTouch < 1500;
  const speedCheck = (ms) => {
    // Only judge smoothness while drawing every frame; ignore the first moments.
    settle += 1; if (settle < 25 || ms > 400) return;
    measured.push(ms); if (measured.length < 45) return;
    const middle = measured.sort((a, b) => a - b)[Math.floor(measured.length * 0.6)]; measured = [];
    if (middle > 24 && level > 0) { level -= middle > 45 ? 2 : 1; level = Math.max(0, level); settle = 0; resize(); } else if (middle > 60 && level === 0) onTooSlow?.();
  };
  const loop = (now) => {
    frame = 0; if (gone || isHeld()) return;
    const gap = last ? now - last : 16; const active = busy();
    // Nobody touching anything: half speed. After three minutes: rest until someone moves.
    if (!active && ready && now - lastTouch > 180000) return;
    if (ready && !active && gap < 30 && last) { frame = requestAnimationFrame(loop); return; }
    if (ready && active && lastActive && Math.abs(wantedHour - sunHour) < 0.01) speedCheck(gap);
    lastActive = active; last = now;
    const dt = Math.min(0.05, gap / 1000); time += dt; shared.time.value = time; sky.tick(time);
    let diff = wantedHour - sunHour; if (Math.abs(diff) > 12) diff -= Math.sign(diff) * 24;
    if (Math.abs(diff) > 0.004) {
      const step = clamp(diff * dt * 1.6, -dt * 5, dt * 5); const done = Math.abs(diff) < 0.03; sunHour = done ? wantedHour : (sunHour + step + 24) % 24; sky.setHour(sunHour, done); nightAt();
    }
    life.tick(dt, time); ethiopia.tick();
    if (mode === 'fly') pilot(dt); else { cruise(); aimCamera(dt); }
    offset = mix(offset, wantedOffset, 1 - Math.exp(-dt * 3)); const w = canvas.clientWidth; const h = canvas.clientHeight;
    down = mix(down, mode === 'visit' ? 0.07 : 0, 1 - Math.exp(-dt * 3)); if (Math.abs(offset) + down > 0.001) camera.setViewOffset(w, h, offset * w, down * h, w, h); else if (camera.view?.enabled) camera.clearViewOffset();
    const world = current.id === 'world' && mode === 'visit';
    const show = mode === 'fly' ? 1 : world ? 1 : mix(0.16, 0.5, sky.state.night); routesShown = mix(routesShown, show, 1 - Math.exp(-dt * 1.5));
    life.routeMat.uniforms.uShow.value = routesShown; life.routeMat.uniforms.uLit.value = mode === 'fly' ? fly.got : 99;
    life.globeMat.uniforms.uShow.value = clamp(routesShown * (world || (mode === 'fly' && fly.got === 8) ? 0.95 : 0.55));
    if (time - screenAt > 7) { screenAt = time; screenScene = { logo: party ? 'party' : 'world', party: 'world', world: 'clock', clock: 'logo' }[screenScene]; paintScreen(); }
    if (mode === 'fly') { let near = null; let best = 1e9; life.rings.forEach((r) => { const d = r.userData.done ? 1e9 : r.position.distanceTo(fly.pos); if (d < best) { best = d; near = r; } }); life.guide.visible = Boolean(near); if (near) { life.guide.position.copy(fly.pos); life.guide.position.y += 5; life.guide.lookAt(near.position); } life.rings.forEach((r) => { if (!r.userData.done) { r.material.color.set(r === near ? '#ffe08a' : '#c98a1c'); r.scale.setScalar(r === near ? 1 + Math.sin(time * 5) * 0.06 : 1); } }); }
    renderer.render(scene, camera);
    // Shown only after it has run well for a moment; the right sharpness is found while still hidden.
    if (!ready) {
      warm += 1; if (warm > 3 && gap < 400) trial.push(gap);
      if (trial.length >= 20) { const ms = trial.sort((a, b) => a - b)[12]; trial = []; if (ms > 24 && level > 0) { level -= 1; resize(); renderer.render(scene, camera); } else { ready = true; measured = []; settle = 0; lastTouch = performance.now(); onReady?.(); } }
    }
    frame = requestAnimationFrame(loop);
  };
  let lastActive = false;
  aimCamera(0.016); cruise();
  // Shaders and pictures reach the graphics card one object at a time, a few milliseconds each.
  const parts = [...scene.children].filter((o) => o.isMesh || o.isPoints || o.isGroup); const seen = parts.map((o) => o.visible); const flags = [];
  parts.forEach((o) => { o.visible = true; o.traverse((q) => { flags.push([q, q.frustumCulled]); q.frustumCulled = false; }); });
  renderer.shadowMap.needsUpdate = false;
  await caughtUp();
  for (const o of parts) { renderer.compile(o, camera, scene); await pause(); if (isStopped()) { dispose(); return null; } } // eslint-disable-line no-await-in-loop
  await renderer.compileAsync(scene, camera).catch(() => {});
  await caughtUp();
  parts.forEach((o) => { o.visible = false; });
  for (let k = 0; k < parts.length; k += 1) {
    if (k) parts[k - 1].visible = false; parts[k].visible = true; renderer.shadowMap.needsUpdate = Boolean(parts[k].castShadow); renderer.render(scene, camera);
    await (k % 8 ? pause() : caughtUp()); if (isStopped()) { dispose(); return null; } // eslint-disable-line no-await-in-loop
  }
  parts.forEach((o, k) => { o.visible = seen[k]; }); flags.forEach(([q, f]) => { q.frustumCulled = f; }); renderer.shadowMap.needsUpdate = true;
  shared.wake.value = 1; building.wake(1);
  frame = requestAnimationFrame(loop);

  return {
    dispose,
    wake: awake,
    setHour: (h) => { wantedHour = h; awake(); },
    setSecret: (on) => { if (on !== secret) { secret = on; paintScreen(); awake(); } },
    setOffset: (o) => { wantedOffset = o; },
    /** How many colleagues are online, or null when not known. */
    setOnline: (n) => { building.setOnline(n); awake(); },
    /** { text } while the company celebrates, or null. */
    setParty: (p) => { party = p; fireworks.visible = Boolean(p); net.setParty(Boolean(p)); screenScene = p ? 'party' : 'logo'; screenAt = time; paintScreen(); awake(); },
    /** login | visit | fly; `stop` is one of STOPS or FLOORS */
    setMode: (next, stop) => {
      const was = mode; mode = next; awake();
      if (marked) { marked = null; building.mark(null); canvas.parentElement.style.cursor = ''; onFloor?.(null); }
      if (next === 'fly') { if (current.room) { cutting = null; canvas.style.opacity = 1; light = 1; view.inside = false; lens = 0; resize(); openRoom(null); current = LOGIN_VIEW; } startFlight(); } else {
        if (was === 'fly') { life.rings.forEach((r) => { r.visible = false; }); life.guide.visible = false; view.from.copy(camera.position); view.at.copy(fly.look); view.inside = false; turn.yaw = 0; turn.pitch = 0; }
        go(next === 'login' ? LOGIN_VIEW : stop);
      }
    },
    setKeys: (keys) => { fly.keys = { ...fly.keys, ...keys }; awake(); },
  };
}
