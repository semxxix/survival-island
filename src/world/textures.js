// Procedural surface painter: canvas-generated albedo / normal / roughness.
// No external image assets — everything is painted from noise at boot.
import * as THREE from 'three';
import { makeRNG, makeValueNoise, fbm2, clamp01, lerp } from '../core/util.js';

const cache = new Map();

function cnv(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

function toTexture(canvas, srgb, repeat = 1, aniso = 4) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** build a tangent-space normal map from a luminance source canvas */
function normalFrom(src, strength = 1.6) {
  const size = src.width;
  const sctx = src.getContext('2d');
  const data = sctx.getImageData(0, 0, size, size).data;
  const out = cnv(size);
  const octx = out.getContext('2d');
  const img = octx.createImageData(size, size);
  const h = (x, y) => {
    const xi = ((x % size) + size) % size, yi = ((y % size) + size) % size;
    const i = (yi * size + xi) * 4;
    return (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) / 255;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (h(x - 1, y) - h(x + 1, y)) * strength;
      const dy = (h(x, y - 1) - h(x, y + 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      img.data[i] = ((dx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}

/**
 * Paints a surface.
 * cfg: { base:[r,g,b], noise, grain, cracks, stains, speckles, planks, bricks,
 *        streaks, rivets, roughness:[lo,hi], normalStrength, size }
 */
function paint(name, cfg) {
  if (cache.has(name)) return cache.get(name);
  const size = cfg.size || 512;
  const rng = makeRNG(cfg.seed || name.length * 7919);
  const noise = makeValueNoise(cfg.seed || 13);
  const c = cnv(size), ctx = c.getContext('2d');
  const base = cfg.base || [120, 122, 114];
  ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
  ctx.fillRect(0, 0, size, size);

  // large scale mottling
  const img = ctx.getImageData(0, 0, size, size);
  const nScale = cfg.noiseScale || 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm2(noise, (x / size) * nScale, (y / size) * nScale, 5, 0.55);
      const n2 = fbm2(noise, (x / size) * nScale * 9 + 3, (y / size) * nScale * 9 + 7, 3, 0.5);
      const v = (n - 0.5) * (cfg.noise ?? 46) + (n2 - 0.5) * (cfg.grain ?? 18);
      const i = (y * size + x) * 4;
      img.data[i] = clamp01((img.data[i] + v) / 255) * 255;
      img.data[i + 1] = clamp01((img.data[i + 1] + v) / 255) * 255;
      img.data[i + 2] = clamp01((img.data[i + 2] + v) / 255) * 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // stains / damp patches
  if (cfg.stains) {
    for (let i = 0; i < cfg.stains; i++) {
      const x = rng() * size, y = rng() * size, r = rng.range(size * 0.05, size * 0.22);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const dark = rng() < 0.72;
      g.addColorStop(0, dark ? 'rgba(24,26,22,0.30)' : 'rgba(150,148,130,0.16)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }

  // bricks
  if (cfg.bricks) {
    const bh = size / cfg.bricks, bw = bh * 2.1, mortar = 2;
    for (let row = 0, y = 0; y < size; y += bh, row++) {
      const off = row % 2 ? bw / 2 : 0;
      for (let x = -bw; x < size + bw; x += bw) {
        const r = 96 + rng() * 40, g = 88 + rng() * 26, b = 78 + rng() * 20;
        ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
        ctx.fillRect(x + off + mortar, y + mortar, bw - mortar * 2, bh - mortar * 2);
      }
    }
    ctx.fillStyle = 'rgba(120,120,110,0.16)';
    for (let y = 0; y < size; y += bh) ctx.fillRect(0, y, size, 1.5);
  }

  // wooden planks
  if (cfg.planks) {
    const ph = size / cfg.planks;
    for (let i = 0; i < cfg.planks; i++) {
      const y = i * ph;
      const v = rng.range(-16, 16);
      ctx.fillStyle = `rgba(${cfg.planksTint || '92,76,56'},0.55)`;
      ctx.fillRect(0, y, size, ph - 1.2);
      ctx.fillStyle = `rgba(0,0,0,${0.05 + rng() * 0.08})`;
      ctx.fillRect(0, y + ph - 2, size, 2);
      for (let k = 0; k < 22; k++) {
        ctx.strokeStyle = `rgba(30,22,14,${rng.range(0.03, 0.1)})`;
        ctx.beginPath();
        const yy = y + rng() * ph;
        ctx.moveTo(0, yy);
        ctx.bezierCurveTo(size * 0.3, yy + v, size * 0.6, yy - v, size, yy + rng.range(-3, 3));
        ctx.stroke();
      }
    }
  }

  // vertical metal streaks / grime
  if (cfg.streaks) {
    for (let i = 0; i < cfg.streaks; i++) {
      const x = rng() * size, w = rng.range(1, 6), h = rng.range(size * 0.2, size);
      const g = ctx.createLinearGradient(0, 0, 0, h);
      const rust = rng() < 0.5;
      g.addColorStop(0, rust ? 'rgba(112,62,32,0.30)' : 'rgba(30,32,28,0.26)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, rng() * size * 0.5, w, h);
    }
  }

  // cracks
  if (cfg.cracks) {
    for (let i = 0; i < cfg.cracks; i++) {
      let x = rng() * size, y = rng() * size;
      let ang = rng() * Math.PI * 2;
      ctx.strokeStyle = `rgba(18,18,16,${rng.range(0.22, 0.5)})`;
      ctx.lineWidth = rng.range(0.7, 2.1);
      ctx.beginPath(); ctx.moveTo(x, y);
      const steps = rng.int(6, 22);
      for (let s = 0; s < steps; s++) {
        ang += rng.range(-0.7, 0.7);
        x += Math.cos(ang) * rng.range(4, 18);
        y += Math.sin(ang) * rng.range(4, 18);
        ctx.lineTo(x, y);
        if (rng() < 0.16) { // branch
          const bx = x, by = y;
          let ba = ang + rng.range(-1.3, 1.3);
          ctx.moveTo(bx, by);
          for (let b = 0; b < 5; b++) { ba += rng.range(-0.5, 0.5); ctx.lineTo(bx + Math.cos(ba) * b * 7, by + Math.sin(ba) * b * 7); }
          ctx.moveTo(bx, by);
        }
      }
      ctx.stroke();
    }
  }

  // speckles / dirt grains
  if (cfg.speckles) {
    for (let i = 0; i < cfg.speckles; i++) {
      const x = rng() * size, y = rng() * size, r = rng.range(0.5, 2.4);
      ctx.fillStyle = rng() < 0.5 ? `rgba(0,0,0,${rng.range(0.06, 0.24)})` : `rgba(210,206,186,${rng.range(0.05, 0.18)})`;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }

  // rivets / bolts
  if (cfg.rivets) {
    const step = size / cfg.rivets;
    for (let y = step / 2; y < size; y += step) {
      for (let x = step / 2; x < size; x += step) {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath(); ctx.arc(x + 1, y + 1, 2.1, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(180,178,164,0.24)';
        ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  // roughness map from luminance
  const rough = cnv(256);
  const rctx = rough.getContext('2d');
  rctx.drawImage(c, 0, 0, 256, 256);
  const rimg = rctx.getImageData(0, 0, 256, 256);
  const [rl, rh] = cfg.roughness || [0.62, 0.95];
  for (let i = 0; i < rimg.data.length; i += 4) {
    const lum = (rimg.data[i] * 0.3 + rimg.data[i + 1] * 0.59 + rimg.data[i + 2] * 0.11) / 255;
    const v = lerp(rl, rh, 1 - lum) * 255;
    rimg.data[i] = rimg.data[i + 1] = rimg.data[i + 2] = v;
  }
  rctx.putImageData(rimg, 0, 0);

  const result = {
    map: toTexture(c, true),
    normalMap: toTexture(normalFrom(c, cfg.normalStrength ?? 1.5), false),
    roughnessMap: toTexture(rough, false),
  };
  cache.set(name, result);
  return result;
}

export const SURFACES = {
  concrete: { base: [124, 126, 116], noise: 44, grain: 16, cracks: 26, stains: 26, speckles: 2600, roughness: [0.72, 0.98], normalStrength: 1.5, seed: 11 },
  concreteDark: { base: [86, 89, 83], noise: 38, grain: 14, cracks: 18, stains: 30, speckles: 2200, roughness: [0.7, 0.96], seed: 23 },
  asphalt: { base: [62, 64, 60], noise: 26, grain: 30, cracks: 34, stains: 18, speckles: 5200, roughness: [0.78, 1.0], normalStrength: 1.2, seed: 31 },
  asphaltWet: { base: [48, 52, 50], noise: 22, grain: 26, cracks: 26, stains: 22, speckles: 4600, roughness: [0.28, 0.72], normalStrength: 1.1, seed: 37 },
  brick: { base: [110, 98, 86], bricks: 10, noise: 24, grain: 10, cracks: 6, stains: 14, roughness: [0.78, 1.0], normalStrength: 2.0, seed: 41 },
  metal: { base: [104, 110, 106], streaks: 26, rivets: 8, noise: 18, grain: 8, roughness: [0.4, 0.8], normalStrength: 1.0, seed: 47 },
  metalRed: { base: [124, 66, 52], streaks: 30, rivets: 6, noise: 22, grain: 10, roughness: [0.5, 0.92], normalStrength: 1.2, seed: 53 },
  rust: { base: [106, 72, 48], streaks: 34, noise: 36, grain: 18, cracks: 8, speckles: 1800, roughness: [0.75, 1.0], seed: 59 },
  wood: { base: [92, 76, 56], planks: 8, noise: 18, grain: 12, speckles: 700, roughness: [0.7, 0.98], normalStrength: 1.6, seed: 61 },
  snow: { base: [214, 222, 226], noise: 14, grain: 12, speckles: 1800, roughness: [0.42, 0.88], normalStrength: 1.1, seed: 67 },
  rock: { base: [92, 94, 88], noise: 52, grain: 22, cracks: 14, speckles: 2600, roughness: [0.76, 1.0], normalStrength: 2.4, seed: 71 },
  sandbag: { base: [116, 110, 84], noise: 30, grain: 16, speckles: 900, roughness: [0.86, 1.0], normalStrength: 1.3, seed: 73 },
  floorConcrete: { base: [96, 99, 93], noise: 30, grain: 14, cracks: 16, stains: 24, speckles: 2400, roughness: [0.5, 0.9], normalStrength: 1.2, seed: 79 },
  grate: { base: [70, 72, 68], rivets: 12, streaks: 14, noise: 16, roughness: [0.45, 0.85], normalStrength: 1.4, seed: 83 },
  canvasTarp: { base: [104, 100, 82], noise: 34, grain: 20, stains: 16, roughness: [0.8, 1.0], normalStrength: 1.0, seed: 89 },
};

export function surface(name) {
  const cfg = SURFACES[name] || SURFACES.concrete;
  return paint(name, cfg);
}

/** bullet-hole decal texture (alpha) */
export function decalTexture() {
  if (cache.has('__decal')) return cache.get('__decal');
  const s = 128, c = cnv(s), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, s, s);
  const g = ctx.createRadialGradient(s / 2, s / 2, 1, s / 2, s / 2, s * 0.46);
  g.addColorStop(0, 'rgba(10,9,8,0.95)');
  g.addColorStop(0.35, 'rgba(18,16,14,0.78)');
  g.addColorStop(0.62, 'rgba(40,36,30,0.35)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(s / 2, s / 2, s * 0.46, 0, Math.PI * 2); ctx.fill();
  // radial cracks
  const rng = makeRNG(5);
  for (let i = 0; i < 9; i++) {
    const a = rng() * Math.PI * 2;
    ctx.strokeStyle = `rgba(10,10,8,${rng.range(0.25, 0.6)})`;
    ctx.lineWidth = rng.range(0.6, 1.6);
    ctx.beginPath();
    ctx.moveTo(s / 2 + Math.cos(a) * 4, s / 2 + Math.sin(a) * 4);
    let r = 4;
    for (let k = 0; k < 4; k++) {
      r += rng.range(4, 12);
      ctx.lineTo(s / 2 + Math.cos(a + rng.range(-0.3, 0.3)) * r, s / 2 + Math.sin(a + rng.range(-0.3, 0.3)) * r);
    }
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  cache.set('__decal', t);
  return t;
}

/** soft irregular dark stain used for ground variation */
export function stainTexture() {
  if (cache.has('__stain')) return cache.get('__stain');
  const s = 256, c = cnv(s), ctx = c.getContext('2d');
  const rng = makeRNG(17);
  ctx.clearRect(0, 0, s, s);
  for (let i = 0; i < 26; i++) {
    const x = s / 2 + (rng() - 0.5) * s * 0.5;
    const y = s / 2 + (rng() - 0.5) * s * 0.5;
    const r = s * (0.12 + rng() * 0.18);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.30)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  cache.set('__stain', t);
  return t;
}

/** soft round particle sprite */
export function puffTexture() {
  if (cache.has('__puff')) return cache.get('__puff');
  const s = 64, c = cnv(s), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.42)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  cache.set('__puff', t);
  return t;
}

/** flash sprite (radial star) */
export function flashTexture() {
  if (cache.has('__flash')) return cache.get('__flash');
  const s = 128, c = cnv(s), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,250,225,1)');
  g.addColorStop(0.22, 'rgba(255,214,140,0.85)');
  g.addColorStop(0.55, 'rgba(255,160,60,0.22)');
  g.addColorStop(1, 'rgba(255,140,40,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const lg = ctx.createLinearGradient(s / 2, s / 2, s / 2 + Math.cos(a) * s * 0.5, s / 2 + Math.sin(a) * s * 0.5);
    lg.addColorStop(0, 'rgba(255,240,200,0.7)');
    lg.addColorStop(1, 'rgba(255,180,80,0)');
    ctx.strokeStyle = lg; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(s / 2, s / 2); ctx.lineTo(s / 2 + Math.cos(a) * s * 0.5, s / 2 + Math.sin(a) * s * 0.5); ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  cache.set('__flash', t);
  return t;
}

export function disposeAll() { cache.clear(); }
