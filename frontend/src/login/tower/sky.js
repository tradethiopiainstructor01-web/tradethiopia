// The sky, the sun and moon, and how strong the light is at each hour in Addis Ababa.
import * as THREE from 'three';
import { clamp, mix, seeded, smooth } from './kit';
import { cloudTexture } from './textures';

// hour, high sky, low sky, glow near the sun, light colour, light, fill, night, brightness
const KEYS = [
  [0, '#071230', '#1f3a68', '#1b3158', '#a9c0ee', 1.15, 0.62, 1, 1.1],
  [5, '#0a1a3d', '#2a4676', '#3b4a6e', '#a9c0ee', 0.9, 0.62, 1, 1.1],
  [6, '#2f5492', '#e8b08c', '#ffb070', '#ffb988', 0.6, 1, 0.72, 1.06],
  [7, '#4a84c6', '#ffd9a6', '#ffd394', '#ffd7a4', 3.4, 1.15, 0.12, 1.04],
  [9.5, '#2f74c4', '#b9d8ee', '#fff0cf', '#fff0d8', 3.3, 1.02, 0, 0.98],
  [13, '#2268bd', '#a9cfec', '#ffffff', '#fff7ea', 3.5, 1.05, 0, 0.98],
  [16, '#2b6dbb', '#c6d9e4', '#ffeec4', '#ffe9c4', 3.1, 0.98, 0, 1],
  [17.6, '#4377ba', '#ffc27d', '#ffc36b', '#ffc585', 3.6, 1.0, 0.3, 1.04],
  [18.4, '#35569b', '#ff9d5c', '#ff9447', '#ffb27c', 2.2, 1.1, 0.78, 1.08],
  [19.4, '#10214c', '#51517e', '#7a5470', '#a9c0ee', 0.6, 0.62, 1, 1.1],
  [20.5, '#071230', '#1f3a68', '#1b3158', '#a9c0ee', 1.15, 0.62, 1, 1.1],
  [24, '#071230', '#1f3a68', '#1b3158', '#a9c0ee', 1.15, 0.62, 1, 1.1],
].map(([h, top, low, glow, light, ...rest]) => ({ h, top: new THREE.Color(top), low: new THREE.Color(low), glow: new THREE.Color(glow), light: new THREE.Color(light), n: rest }));

const skyVertex = 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }';
const skyFragment = `
varying vec3 vDir;
uniform vec3 uTop, uLow, uGlow, uSun, uMoon, uGround;
uniform float uNight, uTime;
uniform sampler2D uClouds;
void main(){
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  float s = max(dot(d, uSun), 0.0);
  vec3 c = mix(uLow, uTop, pow(up, mix(0.85, 0.48, smoothstep(0.1, 0.6, uSun.y) + uNight * 0.6)));
  float day = smoothstep(-0.16, 0.05, uSun.y);
  c += uGlow * (pow(s, 6.0) * 0.28 + pow(s, 48.0) * 0.4) * day * (1.0 - 0.55 * smoothstep(0.2, 0.8, uSun.y));
  c += vec3(1.0, 0.93, 0.78) * smoothstep(0.99955, 0.9998, s) * 6.0 * day;
  float m = dot(d, uMoon);
  float disc = smoothstep(0.99972, 0.99982, m);
  float bite = smoothstep(0.99972, 0.99984, dot(d, normalize(uMoon + vec3(0.012, 0.006, 0.0))));
  c += vec3(1.0, 0.96, 0.86) * (disc * (1.0 - bite) * 1.3 + pow(max(m, 0.0), 700.0) * 0.12) * uNight;
  if (up > 0.015) {
    vec2 q = d.xz / (up + 0.16);
    float n = texture2D(uClouds, q * 0.055 + vec2(uTime * 0.0011, 0.0)).r * 0.65 + texture2D(uClouds, q * 0.16 + vec2(uTime * 0.002, 0.3)).r * 0.35;
    float k = smoothstep(0.49, 0.67, n) * smoothstep(0.015, 0.16, up);
    vec3 lit = mix(uLow * 1.05, vec3(1.0), 0.62 * (1.0 - uNight)) + uGlow * pow(s, 4.0) * 0.45 * day;
    c = mix(c, lit * mix(1.0, 0.34, uNight), k * mix(0.8, 0.4, uNight));
  }
  c = mix(c, uGround, smoothstep(0.0, -0.05, d.y));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const WHITE = new THREE.Color('#ffffff');

/**
 * Makes a simple material mirror the sky. Worked out in the shader from the same colours as the
 * sky itself, so there are no reflection pictures to prepare. `amount` is how much it mirrors
 * seen straight on; glancing views always mirror more.
 */
export function mirrorsSky(material, sky, amount, extra, name = 'plain') {
  material.onBeforeCompile = (s) => {
    const { uTop, uLow, uGlow, uSun, uNight } = sky.uniforms;
    Object.assign(s.uniforms, { mTop: uTop, mLow: uLow, mGlow: uGlow, mSun: uSun, mNight: uNight, mAmount: { value: amount } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 mN; varying vec3 mV;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        mat4 mM = modelMatrix;
        #ifdef USE_INSTANCING
          mM = modelMatrix * instanceMatrix;
        #endif
        mN = mat3(mM) * objectNormal; mV = (mM * vec4(position, 1.0)).xyz - cameraPosition;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 mN; varying vec3 mV; uniform vec3 mTop, mLow, mGlow, mSun; uniform float mNight, mAmount;')
      .replace('#include <opaque_fragment>', `
        vec3 mE = normalize(mV); vec3 mW = normalize(mN); mW *= dot(mE, mW) > 0.0 ? -1.0 : 1.0; vec3 mR = reflect(mE, mW);
        vec3 mC = mix(mLow, mTop, pow(max(mR.y, 0.0), 0.5));
        float mCity = 0.05 + 0.05 * fract(sin(floor(atan(mR.z, mR.x) * 22.0) * 12.9898) * 43758.5453);
        mC = mix(mC, mLow * 0.42, smoothstep(mCity + 0.012, mCity - 0.012, mR.y));
        float mS = max(dot(mR, mSun), 0.0) * step(0.0, mSun.y);
        mC += mGlow * (pow(mS, 24.0) * 0.35 + pow(mS, 400.0) * 1.6) * (1.0 - mNight);
        float mF = pow(1.0 - clamp(dot(-mE, mW), 0.0, 1.0), 4.0);
        outgoingLight = mix(outgoingLight, mC, mAmount + (0.92 - mAmount) * mF);
        #include <opaque_fragment>`);
    extra?.(s);
  };
  material.customProgramCacheKey = () => `mirror-${name}`;
  return material;
}

export function createSky(scene, renderer) {
  const uniforms = {
    uTop: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uGround: { value: new THREE.Color() },
    uSun: { value: new THREE.Vector3(0, 1, 0) }, uMoon: { value: new THREE.Vector3(-0.42, 0.3, -0.86).normalize() },
    uNight: { value: 0 }, uTime: { value: 0 }, uClouds: { value: cloudTexture() },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: skyVertex, fragmentShader: skyFragment, side: THREE.BackSide, depthWrite: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), material);
  dome.frustumCulled = false; dome.renderOrder = 10; scene.add(dome);

  // Stars: one small cloud of points.
  const rnd = seeded(42); const pos = [];
  while (pos.length < 700 * 3) { const y = rnd(); const a = rnd() * 6.283; const r = Math.sqrt(1 - y * y); if (y > 0.05) pos.push(Math.cos(a) * r * 2800, y * 2800, Math.sin(a) * r * 2800); }
  const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)),
    new THREE.PointsMaterial({ color: '#dfe9ff', size: 1.7, sizeAttenuation: false, transparent: true, depthWrite: false, fog: false }));
  stars.renderOrder = 11; stars.frustumCulled = false; scene.add(stars);

  const sun = new THREE.DirectionalLight('#fff', 3);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.5;
  Object.assign(sun.shadow.camera, { left: -150, right: 150, top: 150, bottom: -150, near: 20, far: 700 });
  sun.target.position.set(0, 25, 10);
  const fill = new THREE.HemisphereLight('#fff', '#8a7f70', 1);
  scene.add(sun, sun.target, fill);
  scene.fog = new THREE.FogExp2('#b9d8ee', 0.0003);

  let shadowHour = -99;
  const state = { night: 0 };
  const setHour = (hour, settled) => {
    const h = ((hour % 24) + 24) % 24;
    let k = 1; while (KEYS[k].h < h) k += 1;
    const a = KEYS[k - 1]; const b = KEYS[k]; const t = (h - a.h) / (b.h - a.h);
    uniforms.uTop.value.lerpColors(a.top, b.top, t); uniforms.uLow.value.lerpColors(a.low, b.low, t); uniforms.uGlow.value.lerpColors(a.glow, b.glow, t);
    const [light, ambient, night, bright] = a.n.map((n, j) => mix(n, b.n[j], t));
    const angle = ((h - 6.2) / 12.1) * Math.PI;
    const up = Math.sin(angle);
    uniforms.uSun.value.set(Math.cos(angle) * 0.92, up * 0.95, 0.42 + 0.3 * smooth(0.1, 0.75, up)).normalize();
    uniforms.uNight.value = night; state.night = night;
    const moonlit = up < 0.02;
    const from = moonlit ? new THREE.Vector3(-0.55, 0.75, 0.5).normalize() : uniforms.uSun.value.clone().setY(Math.max(0.16, uniforms.uSun.value.y)).normalize();
    sun.position.copy(from).multiplyScalar(330).add(sun.target.position);
    sun.color.lerpColors(a.light, b.light, t); sun.intensity = light * (moonlit ? smooth(0.02, -0.12, up) : smooth(0.02, 0.12, up));
    // The shade side stays bluish at sunset, and street lights warm the city from below at night.
    fill.color.copy(uniforms.uTop.value).lerp(uniforms.uLow.value, 0.3).lerp(WHITE, mix(0.5, 0.16, night)); fill.intensity = ambient * 1.45;
    fill.groundColor.set('#a3937c').lerp(new THREE.Color('#a86c38'), night).multiplyScalar(mix(0.8, 0.5, night));
    uniforms.uGround.value.copy(uniforms.uLow.value).multiplyScalar(0.42);
    scene.fog.color.copy(uniforms.uLow.value).lerp(uniforms.uTop.value, 0.22);
    stars.material.opacity = clamp((night - 0.55) * 2); stars.visible = night > 0.55;
    renderer.toneMappingExposure = bright;
    // Shadows are only redrawn when the sun has really moved.
    if (Math.abs(h - shadowHour) > 0.35 || (settled && Math.abs(h - shadowHour) > 0.02)) { shadowHour = h; renderer.shadowMap.needsUpdate = true; }
  };
  return { state, uniforms, sun, fill, setHour, tick: (time) => { uniforms.uTime.value = time; } };
}
