// Shapes for the vehicles; they face +x.
import * as THREE from 'three';
import { Kit } from './kit';

export const profile = (pts, width, bevel = 0.12) => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth: width, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 }).translate(0, 0, -width / 2);

export function wheels(kit, xs, half, r = 0.34) {
  xs.forEach((x) => [-1, 1].forEach((s) => { kit.add(new THREE.CylinderGeometry(r, r, 0.24, 9).rotateX(Math.PI / 2), '#08090b', { x, y: r, z: s * half }); kit.add(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.26, 6).rotateX(Math.PI / 2), '#8d9197', { x, y: r, z: s * half }); }));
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
