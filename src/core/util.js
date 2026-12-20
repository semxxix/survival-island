// Small math / RNG / collision helpers.
export const PI = Math.PI, TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp01((v - a) / (b - a));
export const smoothstep = (t) => t * t * (3 - 2 * t);
export const mix = lerp;
export const sign = Math.sign;
export const deg = (d) => (d * Math.PI) / 180;
export const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
export const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** frame-rate independent exponential smoothing */
export function damp(current, target, lambda, dt) {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}
export function dampAngle(current, target, lambda, dt) {
  let d = ((target - current + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return current + d * (1 - Math.exp(-lambda * dt));
}
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeInOutQuint = (t) => (t < 0.5 ? 16 * t ** 5 : 1 - Math.pow(-2 * t + 2, 5) / 2);

/** deterministic PRNG (mulberry32) */
export function makeRNG(seed = 1) {
  let a = seed >>> 0;
  const rng = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rng.range = (a2, b2) => a2 + rng() * (b2 - a2);
  rng.int = (a2, b2) => Math.floor(rng.range(a2, b2 + 1));
  rng.pick = (arr) => arr[Math.floor(rng() * arr.length) % arr.length];
  rng.chance = (p) => rng() < p;
  rng.sign = () => (rng() < 0.5 ? -1 : 1);
  return rng;
}

/** ray vs axis aligned box. Returns {t, nx,ny,nz} or null */
export function rayAABB(ox, oy, oz, dx, dy, dz, min, max) {
  let tmin = -Infinity, tmax = Infinity, axis = 0, sgn = 1;
  // x
  if (Math.abs(dx) < 1e-8) { if (ox < min.x || ox > max.x) return null; }
  else {
    const inv = 1 / dx; let t1 = (min.x - ox) * inv, t2 = (max.x - ox) * inv, s = -1;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = 0; sgn = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (Math.abs(dy) < 1e-8) { if (oy < min.y || oy > max.y) return null; }
  else {
    const inv = 1 / dy; let t1 = (min.y - oy) * inv, t2 = (max.y - oy) * inv, s = -1;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = 1; sgn = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (Math.abs(dz) < 1e-8) { if (oz < min.z || oz > max.z) return null; }
  else {
    const inv = 1 / dz; let t1 = (min.z - oz) * inv, t2 = (max.z - oz) * inv, s = -1;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = 2; sgn = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (tmax < 0 || tmin < 0) return null;
  return { t: tmin, axis, nx: axis === 0 ? sgn : 0, ny: axis === 1 ? sgn : 0, nz: axis === 2 ? sgn : 0 };
}

/** ray vs vertical capsule (for soldiers) — returns distance or null */
export function rayCapsule(ox, oy, oz, dx, dy, dz, cx, cz, y0, y1, r) {
  // cheap: treat as AABB-ish cylinder, solve 2D circle then clamp height
  const px = ox - cx, pz = oz - cz;
  const a = dx * dx + dz * dz;
  if (a < 1e-8) return null;
  const b = 2 * (px * dx + pz * dz);
  const c = px * px + pz * pz - r * r;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  let t = (-b - sq) / (2 * a);
  if (t < 0) t = (-b + sq) / (2 * a);
  if (t < 0) return null;
  const y = oy + dy * t;
  if (y < y0 || y > y1) {
    // try intersection with the top cap disc horizontally (approximate)
    if (dy > 1e-6) {
      const tt = (y1 - oy) / dy;
      if (tt > 0) {
        const hx = ox + dx * tt - cx, hz = oz + dz * tt - cz;
        if (hx * hx + hz * hz <= r * r * 1.4) return tt;
      }
    }
    return null;
  }
  return t;
}

export function aabbOverlap(a, b, pad = 0) {
  return a.min.x - pad <= b.max.x && a.max.x + pad >= b.min.x &&
         a.min.y - pad <= b.max.y && a.max.y + pad >= b.min.y &&
         a.min.z - pad <= b.max.z && a.max.z + pad >= b.min.z;
}

export function pointAABB(x, y, z, b, pad = 0) {
  return x >= b.min.x - pad && x <= b.max.x + pad &&
         y >= b.min.y - pad && y <= b.max.y + pad &&
         z >= b.min.z - pad && z <= b.max.z + pad;
}

/** binary heap priority queue for A* */
export class MinHeap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(item, pri) {
    const a = this.a; a.push({ item, pri, i: a.length });
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].pri <= a[i].pri) break;
      [a[p], a[i]] = [a[i], a[p]]; a[p].i = p; a[i].i = i; i = p;
    }
  }
  pop() {
    const a = this.a; if (!a.length) return null;
    const top = a[0]; const last = a.pop();
    if (a.length) {
      a[0] = last; last.i = 0;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1; let m = i;
        if (l < a.length && a[l].pri < a[m].pri) m = l;
        if (r < a.length && a[r].pri < a[m].pri) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; a[m].i = m; a[i].i = i; i = m;
      }
    }
    return top.item;
  }
}

/** simple 2D value noise for procedural textures / placement */
export function makeValueNoise(seed = 7) {
  const rng = makeRNG(seed);
  const S = 256;
  const grid = new Float32Array(S * S);
  for (let i = 0; i < grid.length; i++) grid[i] = rng();
  const g = (x, y) => grid[((y & (S - 1)) * S + (x & (S - 1)))];
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = smoothstep(x - xi), yf = smoothstep(y - yi);
    const a = g(xi, yi), b = g(xi + 1, yi), c = g(xi, yi + 1), d = g(xi + 1, yi + 1);
    return lerp(lerp(a, b, xf), lerp(c, d, xf), yf);
  };
}

export function fbm2(noise, x, y, oct = 4, gain = 0.5, lac = 2) {
  let amp = 1, freq = 1, sum = 0, norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * noise(x * freq, y * freq);
    norm += amp; amp *= gain; freq *= lac;
  }
  return sum / norm;
}
