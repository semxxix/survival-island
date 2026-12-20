// Assembles a mission space: sky, ground, perimeter, props, nav grid, lights.
import * as THREE from 'three';
import { Builder } from './build.js';
import { NavGrid } from './nav.js';
import { createSky, createWater, createWeather } from './sky.js';
import { surface, stainTexture } from './textures.js';
import * as P from './props.js';
import { makeRNG } from '../core/util.js';

const GROUND_MAT = {
  asphalt: 'asphaltWet', snow: 'snow', concrete: 'floorConcrete', dirt: 'rock', sand: 'sandbag',
};

export function buildLevel(mission, quality = 'med', renderer = null) {
  const theme = mission.theme;
  const b = new Builder(theme, mission.seed || 1234);
  const scene = new THREE.Scene();
  scene.name = 'level';

  // ── atmosphere ────────────────────────────────────────
  const fog = theme.fog || { color: 0x1b2428, density: 0.022 };
  scene.fog = new THREE.FogExp2(fog.color, fog.density);
  scene.background = new THREE.Color(theme.sky?.horizon ?? fog.color);
  const sky = createSky(theme);
  scene.add(sky);

  // image based lighting so metal and wet surfaces have something to reflect
  if (renderer && quality !== 'low') {
    try {
      const envTex = makeEnvEquirect(theme);
      const pmrem = new THREE.PMREMGenerator(renderer);
      const rt = pmrem.fromEquirectangular(envTex);
      scene.environment = rt.texture;
      scene.environmentIntensity = theme.envIntensity ?? 0.85;
      envTex.dispose();
      pmrem.dispose();
    } catch (err) { console.warn('env map failed', err); }
  }

  const hemi = new THREE.HemisphereLight(theme.hemi?.sky ?? 0x6f7f86, theme.hemi?.ground ?? 0x2a2b25, theme.hemi?.intensity ?? 0.55);
  scene.add(hemi);
  const nearFill = new THREE.PointLight(theme.fill?.near ?? 0xa9c0c8, theme.fill?.nearIntensity ?? 2.1, 19, 2);
  nearFill.position.set(0, 2, 0);
  scene.add(nearFill);
  const ambient = new THREE.AmbientLight(theme.ambient?.color ?? 0x38423f, theme.ambient?.intensity ?? 0.35);
  // low fill from the ground keeps silhouettes legible without flattening the scene
  const fill = new THREE.DirectionalLight(theme.fill?.color ?? 0x7d92a0, theme.fill?.intensity ?? 0.22);
  fill.position.set(-30, 22, -40);
  scene.add(fill);
  scene.add(ambient);

  let sun = null;
  if (theme.sun && theme.sun.intensity > 0) {
    sun = new THREE.DirectionalLight(theme.sun.color, theme.sun.intensity);
    const d = theme.sun.dir || [0.4, 0.75, 0.3];
    sun.position.set(d[0] * 80, d[1] * 80, d[2] * 80);
    sun.target.position.set(0, 0, 0);
    scene.add(sun.target);
    if (quality !== 'low' && theme.sun.shadow !== false) {
      sun.castShadow = true;
      const size = quality === 'high' ? 2048 : 1024;
      sun.shadow.mapSize.set(size, size);
      const ext = theme.sun.shadowExtent || 46;
      sun.shadow.camera.left = -ext; sun.shadow.camera.right = ext;
      sun.shadow.camera.top = ext; sun.shadow.camera.bottom = -ext;
      sun.shadow.camera.near = 1; sun.shadow.camera.far = 220;
      sun.shadow.bias = -0.0008;
      sun.shadow.normalBias = 0.04;
    }
    scene.add(sun);
  }

  // ── ground ────────────────────────────────────────────
  const B = mission.bounds;
  const gm = GROUND_MAT[theme.ground] || 'concrete';
  const gSize = Math.max(B.x1 - B.x0, B.z1 - B.z0) + 90;
  const groundGeo = new THREE.PlaneGeometry(gSize, gSize, 1, 1);
  groundGeo.rotateX(-Math.PI / 2);
  const gs = surface(gm);
  const groundMat = new THREE.MeshStandardMaterial({
    map: gs.map, normalMap: gs.normalMap, roughnessMap: gs.roughnessMap,
    color: theme.tint?.[gm] || 0xffffff,
    roughness: theme.groundWet ? 0.55 : 1, metalness: theme.groundWet ? 0.18 : 0.02,
  });
  groundMat.map.repeat.set(gSize / 3, gSize / 3);
  groundMat.normalMap.repeat.set(gSize / 3, gSize / 3);
  groundMat.roughnessMap.repeat.set(gSize / 3, gSize / 3);
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  ground.name = 'ground';
  ground.position.y = 0;
  scene.add(ground);

  // ground variation is baked into the surface textures; extra overlay planes
  // here cost a lot of fill-rate in software rendering, so none are added.
  const patches = [];
  const rng = makeRNG(mission.seed || 7);
  // puddles reflect the sky via low roughness
  if (theme.puddles) {
    const puddleMat = new THREE.MeshStandardMaterial({ color: theme.puddleColor || 0x24333a, roughness: 0.08, metalness: 0.72, transparent: true, opacity: 0.32, depthWrite: false });
    for (let i = 0; i < 34; i++) {
      const x = rng.range(B.x0 + 6, B.x1 - 6), z = rng.range(B.z0 + 6, B.z1 - 6);
      const r = rng.range(0.8, 3.4);
      const g = new THREE.CircleGeometry(r, 9);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, puddleMat);
      m.position.set(x, 0.035, z);
      m.scale.set(1, 1, rng.range(0.5, 1.3));
      m.rotation.y = rng() * 6.28;
      scene.add(m);
      patches.push(m);
    }
  }

  // ── perimeter ────────────────────────────────────────
  buildPerimeter(b, mission, theme);

  // ── mission specific layout ─────────────────────────
  if (mission.layout) mission.layout(b, mission);

  // ── ambient litter (never blocks anything) ──────────
  const litterN = theme.litter ?? 90;
  for (let i = 0; i < litterN; i++) {
    const x = rng.range(B.x0 + 3, B.x1 - 3), z = rng.range(B.z0 + 3, B.z1 - 3);
    if (!b.isFree(x, z, 0.3)) continue;
    const s = rng.range(0.05, 0.2);
    b.box(rng() < 0.3 ? 'rust' : 'concrete', x, s * 0.5, z, s, s * 0.5, s * 1.4, rng() * 6, false);
  }

  const { group, tris, colliders } = b.finish(quality !== 'low');
  scene.add(group);

  // floor collider (for bullets / explosions)
  colliders.push({ min: { x: B.x0 - 4, y: -1.2, z: B.z0 - 4 }, max: { x: B.x1 + 4, y: 0, z: B.z1 + 4 }, mat: 'ground' });

  // ── water / weather ─────────────────────────────────
  let water = null;
  if (theme.water) {
    water = createWater(theme, { y: theme.water.level ?? -0.6, size: 420 });
    scene.add(water);
  }
  const weather = theme.weather && theme.weather !== 'none' ? createWeather(theme.weather, theme.weatherOpts || {}) : null;
  if (weather) scene.add(weather);

  // ── navigation ──────────────────────────────────────
  const nav = new NavGrid(B, theme.navCell || 0.9);
  nav.build(colliders, 0.4);
  nav.coverPoints = nav.buildCoverPoints(colliders, 1100);

  // ── dynamic light pool ──────────────────────────────
  const lightPool = makeLightPool(scene, b.lights, quality);

  const level = {
    scene, group, nav, colliders, tris, sky, sun, hemi, ambient, water, weather, ground,
    bounds: B,
    glowSprites: b.sprites,
    update(dt, camera) {
      nearFill.position.set(camera.position.x, camera.position.y + 0.4, camera.position.z);
      if (weather) weather.userData.update(dt, camera.position);
      if (water) water.userData.update(dt, camera.position);
      lightPool.update(dt, camera.position);
      if (sun && sun.castShadow) {
        // keep the shadow frustum around the player
        const d = theme.sun.dir || [0.4, 0.75, 0.3];
        sun.position.set(camera.position.x + d[0] * 70, d[1] * 70, camera.position.z + d[2] * 70);
        sun.target.position.set(camera.position.x, 0, camera.position.z);
        sun.target.updateMatrixWorld();
      }
      sky.position.copy(camera.position);
    },
    lightsSpecs: b.lights,
  };

  // glow billboards for lamps/fires (static, additive)
  if (b.sprites.length) addGlowSprites(scene, b.sprites);

  return level;
}

function makeEnvEquirect(theme) {
  const s = theme.sky || {};
  const W = 256, H = 128;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const hex = (v) => '#' + new THREE.Color(v ?? 0x000000).getHexString();
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, hex(s.top ?? 0x141b22));
  g.addColorStop(0.52, hex(s.horizon ?? 0x2a343a));
  g.addColorStop(0.56, hex(theme.fog?.color ?? 0x22282a));
  g.addColorStop(1, hex(s.ground ?? 0x0a0d0e));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // sun / moon highlight
  const sd = s.sunDir || [0.3, 0.4, -0.8];
  const u = (Math.atan2(sd[0], -sd[2]) / (Math.PI * 2) + 0.5) % 1;
  const v = 0.5 - Math.asin(Math.max(-1, Math.min(1, sd[1]))) / Math.PI;
  const rg = ctx.createRadialGradient(u * W, v * H, 1, u * W, v * H, 26);
  rg.addColorStop(0, hex(s.sunColor ?? 0xffffff));
  rg.addColorStop(0.25, 'rgba(180,200,210,0.35)');
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, W, H);
  // warm lamps glow smeared on the horizon (night port vibe)
  for (let i = 0; i < 5; i++) {
    const x = (i / 5 + 0.07) * W, y = H * 0.55;
    const lg = ctx.createRadialGradient(x, y, 1, x, y, 22);
    lg.addColorStop(0, 'rgba(255,205,140,0.55)');
    lg.addColorStop(1, 'rgba(255,180,90,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, W, H);
  }
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildPerimeter(b, mission, theme) {
  const B = mission.bounds;
  const kind = mission.perimeter || 'fence';
  const h = mission.perimeterHeight || 3;
  const solids = [];
  const seg = (x0, z0, x1, z1) => solids.push([x0, z0, x1, z1]);

  const style = () => {
    if (kind === 'cliff' || kind === 'rock') {
      const rng = b.rng;
      const len = Math.hypot(segX1 - segX0, segZ1 - segZ0);
      const n = Math.max(3, Math.round(len / 5));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        P.rock(b, { x: segX0 + (segX1 - segX0) * t + rng.range(-1, 1), z: segZ0 + (segZ1 - segZ0) * t + rng.range(-1, 1), r: rng.range(2.4, 4.6), snow: theme.ground === 'snow' });
      }
    } else if (kind === 'wall') {
      const len = Math.hypot(segX1 - segX0, segZ1 - segZ0);
      const yaw = Math.atan2(segX1 - segX0, segZ1 - segZ0);
      b.boxB('concreteDark', (segX0 + segX1) / 2, 0, (segZ0 + segZ1) / 2, 0.4, h, len, yaw, true);
      b.boxB('concreteDark', (segX0 + segX1) / 2, h, (segZ0 + segZ1) / 2, 0.56, 0.16, len, yaw, false);
      P.barbedWire(b, { x0: segX0, z0: segZ0, x1: segX1, z1: segZ1, y: h + 0.5 });
    } else if (kind === 'fence') {
      P.fence(b, { x0: segX0, z0: segZ0, x1: segX1, z1: segZ1, h: Math.max(2.2, h) });
    } else if (kind === 'ruin') {
      const len = Math.hypot(segX1 - segX0, segZ1 - segZ0);
      const yaw = Math.atan2(segX1 - segX0, segZ1 - segZ0);
      const n = Math.round(len / 6);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const x = segX0 + (segX1 - segX0) * t, z = segZ0 + (segZ1 - segZ0) * t;
        b.boxB('concrete', x, 0, z, 1.2, h * b.rng.range(0.5, 1), len / n * 0.94, yaw, true);
        if (b.rng() < 0.4) P.rubblePile(b, { x: x + b.rng.range(-2, 2), z: z + b.rng.range(-2, 2), r: 2.2, n: 14 });
      }
    }
  };

  let segX0 = 0, segZ0 = 0, segX1 = 0, segZ1 = 0;
  // 4 sides, with the port keeping its north side open to water
  const sides = [
    { a: [B.x0, B.z0], c: [B.x1, B.z0], skip: mission.openSides?.includes('north'), name: 'north' },
    { a: [B.x1, B.z0], c: [B.x1, B.z1], skip: mission.openSides?.includes('east'), name: 'east' },
    { a: [B.x1, B.z1], c: [B.x0, B.z1], skip: mission.openSides?.includes('south'), name: 'south' },
    { a: [B.x0, B.z1], c: [B.x0, B.z0], skip: mission.openSides?.includes('west'), name: 'west' },
  ];
  for (const s of sides) {
    segX0 = s.a[0]; segZ0 = s.a[1]; segX1 = s.c[0]; segZ1 = s.c[1];
    if (!s.skip) style();
    // invisible hard boundary just outside, always
    const pad = 1.2;
    b.colliders.push({
      min: { x: Math.min(s.a[0], s.c[0]) - (s.name === 'north' || s.name === 'south' ? pad : 0), y: -1, z: Math.min(s.a[1], s.c[1]) - (s.name === 'east' || s.name === 'west' ? pad : 0) },
      max: { x: Math.max(s.a[0], s.c[0]) + (s.name === 'north' || s.name === 'south' ? pad : 0), y: 6, z: Math.max(s.a[1], s.c[1]) + (s.name === 'east' || s.name === 'west' ? pad : 0) },
      mat: 'metal', boundary: true,
    });
  }
}

function makeLightPool(scene, specs, quality) {
  const maxPoint = quality === 'low' ? 4 : quality === 'med' ? 5 : 7;
  const maxSpot = quality === 'low' ? 2 : quality === 'med' ? 3 : 4;
  const points = [], spots = [];
  for (let i = 0; i < maxPoint; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 10, 1.8);
    l.castShadow = false; scene.add(l); points.push({ light: l, spec: null });
  }
  for (let i = 0; i < maxSpot; i++) {
    const l = new THREE.SpotLight(0xffffff, 0, 10, 0.8, 0.6, 1.6);
    l.castShadow = false;
    l.target.position.set(0, -1, 0);
    scene.add(l); scene.add(l.target);
    spots.push({ light: l, spec: null });
  }
  const t0 = specs.filter((s) => s.type === 'point');
  const s0 = specs.filter((s) => s.type === 'spot');
  let acc = 0;
  const sortByDist = (arr, p) => arr.map((s) => ({ s, d: (s.pos[0] - p.x) ** 2 + (s.pos[2] - p.z) ** 2 })).sort((a, b) => a.d - b.d);
  return {
    update(dt, camPos) {
      acc += dt;
      if (acc > 0.35) {
        acc = 0;
        const nearP = sortByDist(t0, camPos).slice(0, points.length);
        const nearS = sortByDist(s0, camPos).slice(0, spots.length);
        points.forEach((slot, i) => {
          const e = nearP[i];
          slot.spec = e ? e.s : null;
          if (!e) slot.light.intensity = 0;
        });
        spots.forEach((slot, i) => {
          const e = nearS[i];
          slot.spec = e ? e.s : null;
          if (!e) slot.light.intensity = 0;
        });
      }
      for (const slot of points) {
        const s = slot.spec;
        if (!s) continue;
        const l = slot.light;
        l.position.set(s.pos[0], s.pos[1], s.pos[2]);
        l.color.setHex(s.color);
        const flick = s.flicker ? 0.75 + 0.25 * Math.sin(performance.now() * 0.013 + s.pos[0]) + 0.12 * Math.sin(performance.now() * 0.041) : 1;
        l.intensity = s.intensity * flick;
        l.distance = s.dist;
        l.decay = 1.8;
      }
      for (const slot of spots) {
        const s = slot.spec;
        if (!s) continue;
        const l = slot.light;
        l.position.set(s.pos[0], s.pos[1], s.pos[2]);
        l.target.position.set(s.target[0], s.target[1], s.target[2]);
        l.target.updateMatrixWorld();
        l.color.setHex(s.color);
        l.intensity = s.intensity;
        l.distance = s.dist;
        l.angle = s.angle ?? 0.8;
        l.penumbra = s.penumbra ?? 0.5;
      }
    },
  };
}

function addGlowSprites(scene, specs) {
  const geo = new THREE.PlaneGeometry(1, 1);
  const groups = new Map();
  for (const s of specs) {
    if (s.kind !== 'glow' && s.kind !== 'fire') continue;
    const key = s.kind;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  const meshes = [];
  for (const [kind, list] of groups) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: kind === 'fire' ? 0.5 : 0.24,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      map: glowTexture(kind),
    });
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    const d = new THREE.Object3D();
    list.forEach((s, i) => {
      d.position.set(s.pos[0], s.pos[1], s.pos[2]);
      d.scale.setScalar(s.scale || 2);
      d.updateMatrix();
      inst.setMatrixAt(i, d.matrix);
      inst.setColorAt?.(i, new THREE.Color(s.color || 0xffffff));
    });
    inst.frustumCulled = false;
    inst.name = 'glow_' + kind;
    scene.add(inst);
    meshes.push({ inst, list, kind });
  }
  return meshes;
}

let _glowTex = null;
function glowTexture(kind) {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.32)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  _glowTex = new THREE.CanvasTexture(c);
  return _glowTex;
}
