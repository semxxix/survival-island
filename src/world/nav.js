// Walkability grid + A* used by every AI soldier (enemies and allies).
import { MinHeap, clamp } from '../core/util.js';

export class NavGrid {
  constructor(bounds, cell = 0.9) {
    this.bounds = bounds;
    this.cell = cell;
    this.w = Math.ceil((bounds.x1 - bounds.x0) / cell);
    this.h = Math.ceil((bounds.z1 - bounds.z0) / cell);
    this.blocked = new Uint8Array(this.w * this.h);
    this.g = new Float32Array(this.w * this.h);
    this.came = new Int32Array(this.w * this.h);
    this.stamp = new Int32Array(this.w * this.h);
    this.closed = new Uint8Array(this.w * this.h);
    this.gen = 0;
    this.coverPoints = [];
  }

  idx(cx, cz) { return cz * this.w + cx; }
  cellOf(x, z) {
    const cx = clamp(Math.floor((x - this.bounds.x0) / this.cell), 0, this.w - 1);
    const cz = clamp(Math.floor((z - this.bounds.z0) / this.cell), 0, this.h - 1);
    return { cx, cz };
  }
  center(cx, cz) {
    return { x: this.bounds.x0 + (cx + 0.5) * this.cell, z: this.bounds.z0 + (cz + 0.5) * this.cell };
  }
  isBlocked(cx, cz) {
    if (cx < 0 || cz < 0 || cx >= this.w || cz >= this.h) return true;
    return this.blocked[this.idx(cx, cz)] === 1;
  }
  blockedAt(x, z) {
    const c = this.cellOf(x, z);
    return this.isBlocked(c.cx, c.cz);
  }

  /** rasterize an AABB grown by `pad` (agent radius) */
  blockBox(min, max, pad = 0.35) {
    const a = this.cellOf(min.x - pad, min.z - pad);
    const b = this.cellOf(max.x + pad, max.z + pad);
    for (let cz = a.cz; cz <= b.cz; cz++) {
      for (let cx = a.cx; cx <= b.cx; cx++) {
        if (cx < 0 || cz < 0 || cx >= this.w || cz >= this.h) continue;
        const p = this.center(cx, cz);
        if (p.x > min.x - pad && p.x < max.x + pad && p.z > min.z - pad && p.z < max.z + pad) this.blocked[this.idx(cx, cz)] = 1;
      }
    }
  }

  build(colliders, agentRadius = 0.38) {
    this.blocked.fill(0);
    for (let x = 0; x < this.w; x++) {
      this.blocked[this.idx(x, 0)] = 1;
      this.blocked[this.idx(x, this.h - 1)] = 1;
    }
    for (let z = 0; z < this.h; z++) {
      this.blocked[this.idx(0, z)] = 1;
      this.blocked[this.idx(this.w - 1, z)] = 1;
    }
    for (const c of colliders) {
      if (c.max.y < 0.42) continue;       // flat debris: walk over
      if (c.min.y > 1.85) continue;       // overhead beams / catwalks
      this.blockBox(c.min, c.max, agentRadius);
    }
    return this;
  }

  nearestFree(x, z, maxR = 14) {
    const start = this.cellOf(x, z);
    if (!this.isBlocked(start.cx, start.cz)) return { x, z };
    for (let r = 1; r <= maxR; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const cx = start.cx + dx, cz = start.cz + dz;
          if (!this.isBlocked(cx, cz)) { const p = this.center(cx, cz); return p; }
        }
      }
    }
    return { x, z };
  }

  /** A* on 8-connected grid, returns smoothed waypoints */
  findPath(sx, sz, tx, tz, maxNodes = 9000) {
    const s = this.cellOf(sx, sz);
    let t = this.cellOf(tx, tz);
    if (this.isBlocked(t.cx, t.cz)) {
      const nf = this.nearestFree(tx, tz, 8);
      t = this.cellOf(nf.x, nf.z);
    }
    const si = this.idx(s.cx, s.cz), ti = this.idx(t.cx, t.cz);
    if (si === ti) return [{ x: tx, z: tz }];
    this.gen++;
    const gen = this.gen;
    const open = new MinHeap();
    const h = (cx, cz) => {
      const dx = Math.abs(cx - t.cx), dz = Math.abs(cz - t.cz);
      return (dx + dz) + (Math.SQRT2 - 2) * Math.min(dx, dz);
    };
    this.g[si] = 0; this.came[si] = -1; this.stamp[si] = gen; this.closed[si] = 0;
    open.push(si, h(s.cx, s.cz));
    let nodes = 0;
    let found = false;
    while (open.size && nodes++ < maxNodes) {
      const cur = open.pop();
      if (cur === ti) { found = true; break; }
      if (this.closed[cur] === 1 && this.stamp[cur] === gen) continue;
      this.closed[cur] = 1;
      const cx = cur % this.w, cz = (cur / this.w) | 0;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const nx = cx + dx, nz = cz + dz;
          if (this.isBlocked(nx, nz)) continue;
          if (dx && dz && (this.isBlocked(cx + dx, cz) || this.isBlocked(cx, cz + dz))) continue;
          const ni = this.idx(nx, nz);
          const step = dx && dz ? Math.SQRT2 : 1;
          const ng = this.g[cur] + step;
          if (this.stamp[ni] !== gen || ng < this.g[ni]) {
            this.stamp[ni] = gen; this.g[ni] = ng; this.came[ni] = cur; this.closed[ni] = 0;
            open.push(ni, ng + h(nx, nz) * 1.02);
          }
        }
      }
    }
    if (!found) return null;
    const raw = [];
    let cur = ti;
    let guard = 0;
    while (cur !== -1 && guard++ < 4000) {
      const p = this.center(cur % this.w, (cur / this.w) | 0);
      raw.push(p);
      cur = this.came[cur];
    }
    raw.reverse();
    // string pulling
    const out = [];
    let i = 0;
    while (i < raw.length - 1) {
      let j = Math.min(raw.length - 1, i + 12);
      while (j > i + 1 && !this.lineClear(raw[i].x, raw[i].z, raw[j].x, raw[j].z, 0.5)) j--;
      out.push(raw[j]);
      i = j;
    }
    if (!out.length) out.push({ x: tx, z: tz });
    out[out.length - 1] = { x: tx, z: tz };
    return out;
  }

  lineClear(x0, z0, x1, z1, step = 0.45) {
    const d = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.ceil(d / step));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      if (this.blockedAt(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t)) return false;
    }
    return true;
  }

  /** sample cover positions hugging colliders — used by AI to pick firing spots */
  buildCoverPoints(colliders, limit = 900) {
    const pts = [];
    for (const c of colliders) {
      if (c.max.y < 1.0 || c.max.y > 3.4) continue;
      if (c.thin) continue;
      const w = c.max.x - c.min.x, d = c.max.z - c.min.z;
      if (w < 0.5 || d < 0.5 || w > 26 || d > 26) continue;
      const cx = (c.min.x + c.max.x) / 2, cz = (c.min.z + c.max.z) / 2;
      const sides = [
        { x: cx, z: c.min.z - 0.85, nx: 0, nz: 1, len: w },
        { x: cx, z: c.max.z + 0.85, nx: 0, nz: -1, len: w },
        { x: c.min.x - 0.85, z: cz, nx: 1, nz: 0, len: d },
        { x: c.max.x + 0.85, z: cz, nx: -1, nz: 0, len: d },
      ];
      for (const s of sides) {
        const n = clamp(Math.round(s.len / 2.2), 1, 4);
        for (let i = 0; i < n; i++) {
          const off = (i + 0.5) / n - 0.5;
          const px = s.x + (s.nz !== 0 ? off * s.len : 0) + s.nx * 0;
          const pz = s.z + (s.nx !== 0 ? off * s.len : 0) + s.nz * 0;
          if (this.isBlocked(this.cellOf(px, pz).cx, this.cellOf(px, pz).cz)) continue;
          pts.push({ x: px, z: pz, nx: s.nx, nz: s.nz, h: Math.min(c.max.y, 1.4) });
          if (pts.length >= limit) return pts;
        }
      }
    }
    return pts;
  }
}
