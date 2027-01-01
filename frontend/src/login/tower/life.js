// Everything that moves: cars that stop at red lights, trade trucks, people, aircraft,
// and the golden trade routes with the turning globe.
import * as THREE from 'three';
import { Kit, clamp, mix, seeded } from './kit';
import { AVENUE, STREET } from './city';
import { TOP } from './building';
import { mirrorsSky } from './sky';
import { LAND, POINTS } from './landDots';

const dummy = new THREE.Object3D();
const profile = (pts, width, bevel = 0.12) => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth: width, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 }).translate(0, 0, -width / 2);

function wheels(kit, xs, half, r = 0.34) {
  xs.forEach((x) => [-1, 1].forEach((s) => { kit.add(new THREE.CylinderGeometry(r, r, 0.24, 9).rotateX(Math.PI / 2), '#08090b', { x, y: r, z: s * half }); kit.add(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.26, 6).rotateX(Math.PI / 2), '#8d9197', { x, y: r, z: s * half }); }));
}
// Vehicles face +x.
function carKit() {
  const k = new Kit();
  k.add(profile([[-2.2, 0.42], [2.2, 0.42], [2.25, 0.72], [1.95, 0.88], [1.0, 0.98], [-1.75, 1.0], [-2.22, 0.92]], 1.6), '#ffffff');
  k.add(profile([[-1.7, 0.98], [1.05, 0.98], [0.35, 1.46], [-1.05, 1.48]], 1.38, 0.06), '#10161d');
  k.add(profile([[-1.0, 1.45], [0.32, 1.45], [0.1, 1.53], [-0.85, 1.54]], 1.3, 0.05), '#ffffff');
  wheels(k, [-1.38, 1.38], 0.84);
  return k;
}
export function truckKit() {
  const k = new Kit();
  k.add(profile([[3.7, 0.7], [5.9, 0.7], [5.95, 1.9], [5.6, 3.1], [3.7, 3.2]], 2.2), '#f4f4f1');
  k.add(profile([[5.0, 1.95], [6.03, 1.95], [5.72, 2.85], [5.0, 2.85]], 2.0, 0.05), '#121a22');
  k.box(-1.6, 0.75, 0, 10.4, 0.3, 2.3, '#2a2d33');
  k.box(-1.7, 1.05, 0, 9.8, 2.7, 2.44, '#ffffff');
  for (let x = -6.3; x < 3; x += 0.62) k.box(x, 1.1, 0, 0.16, 2.6, 2.52, '#e3e3e3');
  wheels(k, [-5.4, -4.2, 2.9, 5], 1.05, 0.5);
  return k;
}
function busKit() {
  const k = new Kit();
  k.add(profile([[-5.4, 0.5], [5.4, 0.5], [5.5, 1.4], [5.3, 3.0], [-5.4, 3.0]], 2.3), '#ffffff'); k.box(0, 1.5, 0, 10.2, 0.95, 2.6, '#131a22'); k.box(5.2, 1.3, 0, 0.7, 1.4, 2.1, '#131a22');
  wheels(k, [-3.6, 3.7], 1.12, 0.48);
  return k;
}
const lightKit = (front, rear, half, y) => { const k = new Kit(); [-1, 1].forEach((s) => { k.box(front, y, s * half, 0.12, 0.17, 0.38, '#fff6dd'); k.box(rear, y + 0.05, s * half, 0.12, 0.17, 0.38, '#ff2417'); }); return k; };

export async function createLife(scene, shared, city) {
  const rnd = seeded(99);
  const paint = mirrorsSky(new THREE.MeshLambertMaterial({ vertexColors: true }), shared.sky, 0.14);
  const lightsMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const beamMat = new THREE.MeshBasicMaterial({ map: shared.glow, color: '#ffe2ad', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
  const shadeMat = new THREE.MeshBasicMaterial({ map: shared.glow, color: '#000', transparent: true, depthWrite: false, opacity: 0.55 });

  // Lanes: a start point, a direction, a length and the stop lines on the way.
  const lanes = [];
  [4.1, 8.6, 13.1].forEach((o) => {
    lanes.push({ x: -640, z: AVENUE.z + o, dx: 1, dz: 0, len: 1280, stops: [-STREET.x, STREET.x].map((x) => x - 16 + 640), axis: 'x' });
    lanes.push({ x: 640, z: AVENUE.z - o, dx: -1, dz: 0, len: 1280, stops: [STREET.x, -STREET.x].map((x) => 640 - (x + 16)), axis: 'x' });
  });
  [-STREET.x, STREET.x].forEach((x) => {
    lanes.push({ x: x + 3.4, z: 420, dx: 0, dz: -1, len: 900, stops: [420 - (AVENUE.z + 23)], axis: 'z' });
    lanes.push({ x: x - 3.4, z: -480, dx: 0, dz: 1, len: 900, stops: [480 + AVENUE.z - 23], axis: 'z' });
  });
  const CARS = 64; const TRUCKS = 12; const BUSES = 4;
  const kinds = [{ kit: carKit(), n: CARS, len: 4.6, lights: lightKit(2.3, -2.3, 0.62, 0.66) }, { kit: truckKit(), n: TRUCKS, len: 13, lights: lightKit(6, -6.8, 0.9, 0.9) }, { kit: busKit(), n: BUSES, len: 11.4, lights: lightKit(5.6, -5.5, 0.9, 0.9) }];
  const colors = { 0: ['#f3f3f1', '#c9ccd0', '#17191d', '#8d1218', '#1d3f73', '#6f7680', '#e8e4d8', '#b88a2b'], 1: ['#0f2f5c', '#d9a025', '#f2efe7', '#0f2f5c', '#8f2f22'], 2: ['#e0a92c', '#2a6ba8', '#dfe3e6', '#e0a92c'] };
  const c = new THREE.Color();
  const cars = [];
  kinds.forEach((kind, type) => {
    kind.body = new THREE.InstancedMesh(kind.kit.geometry(), paint, kind.n); kind.glow = new THREE.InstancedMesh(kind.lights.geometry(), lightsMat, kind.n);
    [kind.body, kind.glow].forEach((m) => { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); });
    for (let k = 0; k < kind.n; k += 1) {
      kind.body.setColorAt(k, c.set(colors[type][Math.floor(rnd() * colors[type].length)]));
      // Trucks and buses keep to the avenue.
      cars.push({ type, k, len: kind.len, lane: lanes[type ? k % 6 : (k % 10)], s: 0, v: 9, top: (type ? 10 : 12) + rnd() * 4 });
    }
  });
  const total = cars.length;
  const flatGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const beams = new THREE.InstancedMesh(flatGeo, beamMat, total); const shades = new THREE.InstancedMesh(flatGeo, shadeMat, total);
  [beams, shades].forEach((m) => { m.frustumCulled = false; m.renderOrder = 16; scene.add(m); });
  lanes.forEach((lane) => { lane.cars = cars.filter((q) => q.lane === lane); lane.cars.forEach((q, k) => { q.s = ((k + rnd() * 0.5) / lane.cars.length) * lane.len; }); });

  let clock = 0;
  const drive = (dt) => {
    shared.traffic.t += dt; clock = (clock + dt) % 26; // 14 s for the avenue, 7 s for the side streets, with a pause between
    const green = clock < 14 ? 'x' : clock > 16.5 && clock < 23.5 ? 'z' : null;
    city.signals.forEach(({ m, axis }) => m.material.color.set(green === axis ? '#27e05a' : '#ff2d1f'));
    lanes.forEach((lane) => {
      const list = lane.cars.sort((a, b) => b.s - a.s);
      list.forEach((q, k) => {
        const next = list[(k + list.length - 1) % list.length];
        let gap = list.length > 1 ? (next.s - q.s + lane.len) % lane.len - (next.len + q.len) / 2 - 2.5 : 999;
        if (green !== lane.axis) lane.stops.forEach((stop) => { const d = stop - q.s - q.len / 2; if (d > -1.5 && d < 60) gap = Math.min(gap, d); });
        const want = clamp(gap * 0.75, 0, q.top);
        q.v += clamp(want - q.v, -9 * dt, 3.4 * dt); q.s = (q.s + Math.max(0, q.v) * dt) % lane.len;
      });
    });
    let i = 0;
    cars.forEach((q) => {
      const { lane } = q; const x = lane.x + lane.dx * q.s; const z = lane.z + lane.dz * q.s;
      dummy.position.set(x, 0.08, z); dummy.rotation.set(0, Math.atan2(-lane.dz, lane.dx), 0); dummy.scale.setScalar(1); dummy.updateMatrix();
      kinds[q.type].body.setMatrixAt(q.k, dummy.matrix); kinds[q.type].glow.setMatrixAt(q.k, dummy.matrix);
      dummy.position.y = 0.13; dummy.scale.set(q.len * 1.35, 1, 3.6); dummy.updateMatrix(); shades.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x + lane.dx * (q.len / 2 + 5), 0.16, z + lane.dz * (q.len / 2 + 5)); dummy.scale.set(14, 1, 6); dummy.updateMatrix(); beams.setMatrixAt(i, dummy.matrix); i += 1;
    });
    kinds.forEach((kind) => { kind.body.instanceMatrix.needsUpdate = true; kind.glow.instanceMatrix.needsUpdate = true; }); beams.instanceMatrix.needsUpdate = true; shades.instanceMatrix.needsUpdate = true;
  };

  await shared.breathe();
  // People walking across the plaza
  const pk = new Kit(); pk.add(new THREE.CapsuleGeometry(0.2, 0.62, 2, 6), '#ffffff', { y: 1.12 }); pk.add(new THREE.SphereGeometry(0.135, 6, 4), '#6b4630', { y: 1.72 }); pk.add(new THREE.SphereGeometry(0.142, 6, 3, 0, 6.3, 0, 1.5), '#120d0a', { y: 1.74 });
  [-0.09, 0.09].forEach((z) => pk.cyl(0, 0, z, 0.075, 0.85, '#20242c', 0.09));
  const routes = [[[-62, 47], [60, 47.4]], [[-60, 49], [62, 49.4]], [[16, 30], [-20, 36]], [[-30, 31], [-60, 30]], [[36, 38], [44, -40]], [[2, 29], [40, 29.6]], [[-62, -50], [-62, 44]], [[16, 24], [16, 14]]];
  const people = Array.from({ length: 44 }, (_, k) => ({ r: routes[k % routes.length], t: rnd() * 2, v: 1 + rnd() * 0.5, off: (rnd() - 0.5) * 2 }));
  const crowd = new THREE.InstancedMesh(pk.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true }), people.length); crowd.frustumCulled = false; scene.add(crowd);
  people.forEach((_, k) => crowd.setColorAt(k, c.set(['#f4f2ec', '#1f3f6e', '#c4423a', '#d9a025', '#3a3f48', '#6c8f5e', '#e6d8bd', '#7b5a8c'][k % 8])));
  const walk = (dt, time) => {
    people.forEach((p, k) => {
      const [[ax, az], [bx, bz]] = p.r; const l = Math.hypot(bx - ax, bz - az); p.t = (p.t + (p.v * dt) / l) % 2; const f = p.t < 1 ? p.t : 2 - p.t; const dir = p.t < 1 ? 1 : -1;
      dummy.position.set(mix(ax, bx, f) + p.off * 0.4, 0.2 + Math.abs(Math.sin(time * 5 * p.v + k)) * 0.05, mix(az, bz, f) + p.off); dummy.rotation.set(0, Math.atan2(-(bz - az) * dir, (bx - ax) * dir), 0); dummy.scale.setScalar(1); dummy.updateMatrix(); crowd.setMatrixAt(k, dummy.matrix);
    });
    crowd.instanceMatrix.needsUpdate = true;
  };

  // The company helicopter
  const hk = new Kit();
  hk.add(new THREE.SphereGeometry(1, 16, 12), '#f7f6f2', { sx: 2.5, sy: 1.25, sz: 1.2 }); hk.add(new THREE.SphereGeometry(1, 14, 10), '#0f1c2c', { x: 0.95, y: 0.2, sx: 1.62, sy: 1.02, sz: 1.08 });
  hk.add(new THREE.CylinderGeometry(0.8, 0.16, 5.4, 10).rotateZ(Math.PI / 2), '#f7f6f2', { x: -4.1, y: 0.3 }); hk.box(-3.6, 0.2, 0, 3.6, 0.16, 0.74, '#d9a025'); hk.box(-6.6, 0.3, 0, 0.9, 1.7, 0.12, '#0f2f5c'); hk.box(-0.4, 1.1, 0, 1.6, 0.5, 0.8, '#0f2f5c'); hk.cyl(-0.3, 1.4, 0, 0.08, 0.6, '#333');
  hk.box(0, -0.55, 0, 3.9, 0.22, 2.42, '#d9a025'); [-1, 1].forEach((s) => { hk.box(0.1, -1.75, s * 1.1, 4.2, 0.1, 0.1, '#333'); [-1, 1.1].forEach((x) => hk.box(x, -1.75, s * 1, 0.08, 1.1, 0.08, '#333')); });
  const heli = new THREE.Group(); heli.add(hk.mesh(paint));
  const rk = new Kit(); rk.box(0, 0, 0, 10.6, 0.05, 0.28, '#20242a'); rk.box(0, 0, 0, 0.28, 0.05, 10.6, '#20242a');
  const rotor = new THREE.Mesh(rk.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55 })); rotor.position.set(-0.3, 2, 0); heli.add(rotor);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 0.04), rotor.material); tail.position.set(-6.8, 0.9, 0.16); heli.add(tail);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.2, 6, 5), new THREE.MeshBasicMaterial({ color: '#ff3322' })); beacon.position.set(-6.7, 1.95, 0); heli.add(beacon);
  const guide = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2, 10).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffc648' })); guide.visible = false; scene.add(guide); // points at the next ring
  heli.rotation.order = 'YXZ'; scene.add(heli);

  // Cargo planes crossing far above
  const ak = new Kit(); ak.add(new THREE.CapsuleGeometry(1.9, 26, 5, 10).rotateZ(Math.PI / 2), '#f3f4f5');
  [-1, 1].forEach((s) => { ak.add(profile([[-3, 0], [3, 0], [-3.4, 15], [-5.4, 15]], 0.3, 0.05).rotateX(Math.PI / 2), '#dfe3e8', { z: 0, sz: s, x: 1 }); ak.cyl(0, 0, 0, 0.01, 0.01, '#fff'); ak.add(new THREE.CylinderGeometry(0.9, 0.9, 3.4, 10).rotateZ(Math.PI / 2), '#0f2f5c', { x: 1.6, y: -1.4, z: s * 6 }); ak.box(-13.5, 0.8, s * 3, 2.6, 0.2, 5.4, '#dfe3e8'); });
  ak.add(profile([[-15.5, 1], [-11, 1], [-14.4, 7.4], [-16.6, 7.4]], 0.4, 0.05), '#d9a025');
  const planeGeo = ak.geometry(); const planeMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const planes = [[-900, 330, -520, 0.2, 44], [1200, 400, -760, Math.PI + 0.25, 38]].map(([x, y, z, ry, v]) => { const m = new THREE.Mesh(planeGeo, planeMat); m.scale.setScalar(1.5); m.rotation.y = ry; m.position.set(x, y, z); scene.add(m); return { m, v, d: new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry)), s: 0, o: new THREE.Vector3(x, y, z) }; });

  await shared.breathe();
  // Golden routes from the tower to the horizon, with a light running along each one
  const routeMat = new THREE.ShaderMaterial({
    uniforms: { uTime: shared.time, uShow: { value: 0 }, uLit: { value: 99 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute float route; varying vec2 vUv; varying float vR; void main(){ vUv = uv; vR = route; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vUv; varying float vR; uniform float uTime, uShow, uLit; void main(){ if (vR > uLit - 0.5) discard; float p = fract(vUv.x - uTime * 0.085 - vR * 0.37); float head = smoothstep(0.86, 1.0, p); float a = (0.2 + head * 1.4) * uShow * smoothstep(0.0, 0.03, vUv.x) * smoothstep(1.0, 0.8, vUv.x); gl_FragColor = vec4(mix(vec3(1.0, 0.68, 0.2), vec3(1.0, 0.86, 0.5), head) * a, a); }',
  });
  const start = new THREE.Vector3(18, TOP + 8, 0); const rp = []; const ru = []; const rr = []; const ri = [];
  [-2.75, -2.2, -1.75, -1.3, -0.8, -0.35, 0.5, 2.6].forEach((a, k) => {
    const r = 1250 + (k % 3) * 260; const end = new THREE.Vector3(Math.cos(a) * r, 60, Math.sin(a) * r);
    const curve = new THREE.QuadraticBezierCurve3(start, start.clone().lerp(end, 0.42).setY(420 + (k % 3) * 110), end); const g = new THREE.TubeGeometry(curve, 48, 1.15, 5); const base = rp.length / 3;
    rp.push(...g.attributes.position.array); ru.push(...g.attributes.uv.array); for (let j = 0; j < g.attributes.position.count; j += 1) rr.push(k); g.index.array.forEach((q) => ri.push(q + base));
  });
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(ru, 2)); rg.setAttribute('route', new THREE.Float32BufferAttribute(rr, 1)); rg.setIndex(ri);
  const routesMesh = new THREE.Mesh(rg, routeMat); routesMesh.frustumCulled = false; routesMesh.renderOrder = 18; scene.add(routesMesh);

  await shared.breathe();
  // The globe of land dots, turning behind the hills
  const bits = Uint8Array.from(atob(LAND), (ch) => ch.charCodeAt(0)); const gp = []; const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < POINTS; i += 1) if (bits[i >> 3] & (1 << (i & 7))) { const y = 1 - (2 * (i + 0.5)) / POINTS; const r = Math.sqrt(1 - y * y); const lon = i * golden - Math.PI; gp.push(Math.cos(lon) * r, y, -Math.sin(lon) * r); }
  const globeMat = new THREE.ShaderMaterial({
    uniforms: { uShow: { value: 0 }, uScale: shared.pixels, uNight: shared.night }, transparent: true, depthWrite: false, blending: THREE.NormalBlending,
    vertexShader: 'uniform float uScale; varying float vF; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * position); vF = dot(n, normalize(-m.xyz)); gl_PointSize = clamp(uScale * 6.6 / -m.z, 1.4, 7.0); gl_Position = projectionMatrix * m; }',
    fragmentShader: 'uniform float uShow, uNight; varying float vF; void main(){ if (vF < 0.02) discard; float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(mix(vec3(1.0, 0.98, 0.9), vec3(1.0, 0.77, 0.36), uNight), uShow * smoothstep(0.02, 0.5, vF) * smoothstep(0.5, 0.2, d)); }',
  });
  const globe = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)), globeMat); globe.scale.setScalar(470); globe.position.set(80, 620, -1500); globe.rotation.set(0.16, 0, 0); globe.frustumCulled = false; globe.renderOrder = 12; scene.add(globe);
  const rimMat = new THREE.ShaderMaterial({
    uniforms: { uShow: globeMat.uniforms.uShow, uNight: shared.night }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying float vF; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.0); vF = dot(normalize(normalMatrix * normal), normalize(-m.xyz)); gl_Position = projectionMatrix * m; }',
    fragmentShader: 'uniform float uShow, uNight; varying float vF; void main(){ float r = pow(1.0 - clamp(vF, 0.0, 1.0), 3.2) * smoothstep(0.0, 0.16, vF); gl_FragColor = vec4(mix(vec3(0.75, 0.88, 1.0), vec3(0.35, 0.6, 1.0), uNight) * r * uShow * 0.75, 1.0); }',
  });
  const rim = new THREE.Mesh(new THREE.SphereGeometry(476, 36, 24), rimMat); rim.position.copy(globe.position); rim.renderOrder = 11; scene.add(rim);

  // Rings to fly through in the helicopter game: each one opens a trade route
  const ringGeo = new THREE.TorusGeometry(6.5, 0.42, 8, 40);
  const rings = Array.from({ length: 8 }, (_, k) => { const a = 1.15 - k * 0.8; const r = 64 + (k % 2) * 10; const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ffc648' })); m.position.set(12 + Math.cos(a) * r, 114 - k * 9.5, 4 + Math.sin(a) * r); m.rotation.y = k ? -a : Math.atan2(m.position.x - 18, m.position.z - 3); m.visible = false; scene.add(m); return m; });

  return {
    heli, guide, rings, routeMat, globe, globeMat,
    setNight(n) { beamMat.opacity = n * 0.5; beams.visible = n > 0.03; lightsMat.color.setScalar(mix(0.75, 1.7, n)); },
    tick(dt, time) {
      drive(dt); walk(dt, time);
      rotor.rotation.y = time * 31; tail.rotation.z = time * 37; beacon.visible = time % 1.2 < 0.6; globe.rotation.y = -1.95 + Math.sin(time * 0.07) * 0.75;
      planes.forEach((p) => { p.s = (p.s + p.v * dt) % 2600; p.m.position.copy(p.o).addScaledVector(p.d, p.s); });
    },
  };
}
