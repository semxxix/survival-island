// Procedural sky dome, weather particles, water and atmosphere.
import * as THREE from 'three';
import { flashTexture, puffTexture } from './textures.js';

const SKY_VERT = `
varying vec3 vDir;
void main(){
  vDir = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w; // push to far plane
}`;

const SKY_FRAG = `
precision highp float;
varying vec3 vDir;
uniform vec3 topColor;
uniform vec3 horizonColor;
uniform vec3 groundColor;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform float sunSize;
uniform float stars;
uniform float clouds;
uniform float haze;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for(int i=0;i<5;i++){ v += a*noise(p); p *= 2.03; a *= 0.5; }
  return v;
}
void main(){
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -1.0, 1.0);
  vec3 col = mix(horizonColor, topColor, pow(clamp(h,0.0,1.0), 0.55));
  col = mix(col, groundColor, smoothstep(0.0, -0.25, h));
  // sun / moon glow
  float sd = max(dot(d, normalize(sunDir)), 0.0);
  float disc = smoothstep(1.0 - sunSize, 1.0 - sunSize * 0.82, sd);
  col += sunColor * (pow(sd, 5200.0) * 0.5 + pow(sd, 120.0) * 0.045 + disc * 1.35);
  // stars
  if (stars > 0.01 && h > 0.0) {
    vec2 sp = floor(d.xz / max(0.012, 0.0001 + 1.0/h) * 40.0);
    float st = step(0.9965, hash(sp)) * stars * smoothstep(0.02, 0.4, h);
    col += vec3(st) * (0.7 + 0.3 * sin(sp.x * 31.0));
  }
  // cloud bands
  if (clouds > 0.01) {
    vec2 cp = d.xz / max(0.08, h + 0.22) * 0.55;
    float c = fbm(cp * 1.7 + vec2(3.1, 7.7));
    float m = smoothstep(0.42, 0.86, c) * smoothstep(-0.02, 0.35, h);
    col = mix(col, mix(horizonColor, topColor, 0.35) * 0.82 + sunColor * pow(sd, 4.0) * 0.25, m * clouds);
  }
  // horizon dust haze
  col = mix(col, horizonColor * 1.06, smoothstep(0.22, -0.04, h) * haze);
  // subtle dither to kill banding
  col += (hash(gl_FragCoord.xy) - 0.5) * 0.012;
  gl_FragColor = vec4(col, 1.0);
}`;

export function createSky(theme) {
  const s = theme.sky || {};
  const geo = new THREE.SphereGeometry(400, 24, 16);
  const mat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(s.top ?? 0x1a2430) },
      horizonColor: { value: new THREE.Color(s.horizon ?? 0x39424a) },
      groundColor: { value: new THREE.Color(s.ground ?? 0x0b0f10) },
      sunDir: { value: new THREE.Vector3(...(s.sunDir ?? [0.3, 0.4, -0.86])) },
      sunColor: { value: new THREE.Color(s.sunColor ?? 0x9fb4c4) },
      sunSize: { value: s.sunSize ?? 0.06 },
      stars: { value: s.stars ?? 0 },
      clouds: { value: s.clouds ?? 0.4 },
      haze: { value: s.haze ?? 0.4 },
    },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  mesh.name = 'sky';
  return mesh;
}

const WEATHER_FRAG = `
precision mediump float;
varying float vAlpha;
varying vec3 vTint;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = smoothstep(0.5, 0.05, d) * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vTint, a);
}`;

export function createWeather(type, opts = {}) {
  const kinds = {
    snow: { count: 2600, size: 0.09, speed: 2.4, sway: 1.1, color: 0xdfe8ee, alpha: 0.85 },
    rain: { count: 2600, size: 0.085, speed: 26, sway: 0.25, color: 0xa9bcc6, alpha: 0.34, streak: 3.4 },
    dust: { count: 1800, size: 0.12, speed: 0.7, sway: 2.4, color: 0xbfa98c, alpha: 0.4 },
    embers: { count: 700, size: 0.07, speed: 1.1, sway: 1.8, color: 0xff8b3a, alpha: 0.85 },
    ash: { count: 1600, size: 0.08, speed: 1.2, sway: 1.4, color: 0x9a9a92, alpha: 0.55 },
    none: null,
  };
  const cfg = Object.assign({}, kinds[type] || kinds.none || {}, opts);
  if (!cfg.count) return null;

  const pos = new Float32Array(cfg.count * 3);
  const seed = new Float32Array(cfg.count);
  const R = 42, H = 26;
  const rng = Math.random;
  for (let i = 0; i < cfg.count; i++) {
    pos[i * 3] = (rng() - 0.5) * R * 2;
    pos[i * 3 + 1] = rng() * H;
    pos[i * 3 + 2] = (rng() - 0.5) * R * 2;
    seed[i] = rng();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: type === 'embers' ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uCam: { value: new THREE.Vector3() },
      uSpeed: { value: cfg.speed },
      uSway: { value: cfg.sway },
      uSize: { value: cfg.size },
      uAlpha: { value: cfg.alpha },
      uColor: { value: new THREE.Color(cfg.color) },
      uHeight: { value: H },
      uRadius: { value: R },
      uStreak: { value: cfg.streak || 1 },
      uShape: { value: cfg.streak && cfg.streak > 2 ? 1 : 0 },
    },
    vertexShader: `
      attribute float aSeed;
      uniform float uTime, uSpeed, uSway, uSize, uHeight, uRadius, uStreak;
      uniform vec3 uCam;
      varying float vAlpha;
      varying vec3 vTint;
      void main(){
        vec3 p = position;
        p.y = mod(p.y - uTime * uSpeed * (0.6 + aSeed), uHeight);
        p.x += sin(uTime * 0.9 + aSeed * 12.0) * uSway;
        p.z += cos(uTime * 0.7 + aSeed * 9.0) * uSway * 0.7;
        // wrap around camera
        p.x = mod(p.x - uCam.x + uRadius, uRadius * 2.0) - uRadius + uCam.x;
        p.z = mod(p.z - uCam.z + uRadius, uRadius * 2.0) - uRadius + uCam.z;
        p.y += uCam.y - 8.0;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float dist = -mv.z;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = max(1.0, uSize * 700.0 / max(2.0, dist)) * uStreak;
        vAlpha = 1.0 - smoothstep(10.0, 46.0, dist);
        vTint = vec3(1.0);
        gl_PointSize *= 1.0;
      }`,
    fragmentShader: WEATHER_FRAG,
  });
  mat.uniforms.uColor.value.convertSRGBToLinear?.();
  // tint through varying would need attribute; bake color into fragment via uniform
  mat.fragmentShader = `
    precision mediump float;
    uniform vec3 uColor;
    uniform float uShape;
    varying float vAlpha;
    varying vec3 vTint;
    void main(){
      vec2 c = gl_PointCoord - 0.5;
      float a;
      if (uShape > 0.5) {
        // rain streak: thin vertical dash
        float line = smoothstep(0.10, 0.0, abs(c.x)) * smoothstep(0.5, 0.18, abs(c.y));
        float head = smoothstep(0.6, 0.0, length(vec2(c.x * 2.4, c.y - 0.42)));
        a = max(line * 0.65, head * 0.5) * vAlpha;
      } else {
        float d = length(c);
        a = smoothstep(0.5, 0.03, d) * vAlpha;
      }
      if (a < 0.01) discard;
      gl_FragColor = vec4(uColor, a);
    }`;
  mat.uniforms.uColor.value = new THREE.Color(cfg.color);
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 5;
  pts.name = 'weather';
  pts.userData.update = (dt, camPos) => {
    mat.uniforms.uTime.value += dt;
    mat.uniforms.uCam.value.copy(camPos);
  };
  return pts;
}

export function createWater(theme, { y = -0.6, size = 400 } = {}) {
  const geo = new THREE.PlaneGeometry(size, size, 40, 40);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color(theme.water?.deep ?? 0x081216) },
      uShallow: { value: new THREE.Color(theme.water?.shallow ?? 0x183338) },
      uSky: { value: new THREE.Color(theme.water?.sky ?? 0x2b3b42) },
      uFogColor: { value: new THREE.Color(theme.fog?.color ?? 0x1a2226) },
      uFogDensity: { value: theme.fog?.density ?? 0.02 },
      uCam: { value: new THREE.Vector3() },
      uLightDir: { value: new THREE.Vector3(0.3, 0.5, -0.8) },
      uLightCol: { value: new THREE.Color(theme.water?.spec ?? 0x9fb6c0) },
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorld;
      varying vec3 vNrm;
      void main(){
        vec3 p = position;
        float w = sin(p.x * 0.35 + uTime * 0.9) * 0.09 + sin(p.z * 0.27 - uTime * 1.2) * 0.07 + sin((p.x+p.z)*0.11 + uTime*0.4)*0.12;
        p.y += w;
        float dx = cos(p.x * 0.35 + uTime * 0.9) * 0.09 * 0.35 + cos((p.x+p.z)*0.11+uTime*0.4)*0.12*0.11;
        float dz = cos(p.z * 0.27 - uTime * 1.2) * 0.07 * 0.27 + cos((p.x+p.z)*0.11+uTime*0.4)*0.12*0.11;
        vNrm = normalize(vec3(-dx, 1.0, -dz));
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform vec3 uDeep, uShallow, uSky, uFogColor, uLightCol, uCam;
      uniform vec3 uLightDir;
      uniform float uFogDensity;
      varying vec3 vWorld;
      varying vec3 vNrm;
      void main(){
        vec3 V = normalize(uCam - vWorld);
        float fres = pow(1.0 - clamp(dot(V, vNrm), 0.0, 1.0), 3.0);
        vec3 col = mix(uDeep, uShallow, fres);
        col = mix(col, uSky, fres * 0.65);
        vec3 H = normalize(normalize(uLightDir) + V);
        float spec = pow(max(dot(vNrm, H), 0.0), 90.0);
        col += uLightCol * spec * 1.4;
        float d = length(uCam - vWorld);
        float fog = 1.0 - exp(-pow(d * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fog, 0.0, 1.0));
        gl_FragColor = vec4(col, 0.94);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = y;
  mesh.name = 'water';
  mesh.userData.update = (dt, cam) => {
    mat.uniforms.uTime.value += dt;
    mat.uniforms.uCam.value.copy(cam);
  };
  return mesh;
}

/** pooled billboard sprites: muzzle flashes, fire, glow, smoke */
export function createSpritePool(scene, texture, count = 48, blending = THREE.AdditiveBlending) {
  const geo = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, blending, fog: true });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = count;
  const dummy = new THREE.Object3D();
  const items = [];
  for (let i = 0; i < count; i++) {
    items.push({ alive: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, max: 1, scale: 1, growth: 0, color: new THREE.Color(1, 1, 1), billboard: true });
    dummy.position.set(0, -9999, 0); dummy.scale.setScalar(0.001); dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, new THREE.Color(0, 0, 0));
  }
  mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);
  let cursor = 0;
  const tmpColor = new THREE.Color();
  return {
    mesh,
    spawn({ pos, vel = [0, 0, 0], life = 0.1, scale = 0.5, growth = 0, color = 0xffffff, billboard = true }) {
      const it = items[cursor];
      cursor = (cursor + 1) % count;
      it.alive = true; it.life = 0; it.max = life; it.scale = scale; it.growth = growth;
      it.pos.set(pos[0], pos[1], pos[2]);
      it.vel.set(vel[0], vel[1], vel[2]);
      it.color.set(color);
      it.billboard = billboard;
      return it;
    },
    update(dt, cam) {
      for (let i = 0; i < count; i++) {
        const it = items[i];
        if (!it.alive) continue;
        it.life += dt;
        if (it.life >= it.max) { it.alive = false; dummy.position.set(0, -9999, 0); dummy.scale.setScalar(0.001); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); continue; }
        const t = it.life / it.max;
        it.pos.addScaledVector(it.vel, dt);
        it.vel.multiplyScalar(1 - Math.min(1, dt * 2.5));
        it.vel.y += dt * 0.4;
        dummy.position.copy(it.pos);
        if (cam) dummy.quaternion.copy(cam.quaternion);
        let s = it.scale * (1 + it.growth * it.life);
        s = Math.min(s, 2.6);
        if (cam) {
          // a sprite that wraps the camera reads as a wall: fade it out up close
          const dCam = it.pos.distanceTo(cam.position);
          if (dCam < 1.1) s *= Math.max(0, (dCam - 0.35) / 0.75);
          dummy.position.set(it.pos.x, it.pos.y, it.pos.z);
          if (dCam < 1.1 && s <= 0.002) { dummy.scale.setScalar(0.001); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); continue; }
        }
        dummy.scale.setScalar(Math.max(0.001, s));
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        const fade = 1 - t;
        tmpColor.copy(it.color).multiplyScalar(fade);
        mesh.setColorAt(i, tmpColor);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    clear() {
      for (const it of items) it.alive = false;
      for (let i = 0; i < count; i++) { dummy.position.set(0, -9999, 0); dummy.scale.setScalar(0.001); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

export { flashTexture, puffTexture };
