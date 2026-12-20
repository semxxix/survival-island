// Spatial hash over level AABBs: raycasts for bullets & AI vision, capsule
// movement with step-up for the player and soldiers.
import { rayAABB, clamp } from '../core/util.js';

export class CollisionWorld {
  constructor(colliders, cell = 6) {
    this.cell = cell;
    this.colliders = colliders;
    this.map = new Map();
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const c of colliders) {
      x0 = Math.min(x0, c.min.x); z0 = Math.min(z0, c.min.z);
      x1 = Math.max(x1, c.max.x); z1 = Math.max(z1, c.max.z);
    }
    this.bounds = { x0: x0 - 4, z0: z0 - 4, x1: x1 + 4, z1: z1 + 4 };
    for (const c of colliders) this.insert(c);
  }
  key(ix, iz) { return ix * 73856093 ^ iz * 19349663; }
  insert(c) {
    const k = this.cell;
    const ax = Math.floor((c.min.x - this.bounds.x0) / k), bx = Math.floor((c.max.x - this.bounds.x0) / k);
    const az = Math.floor((c.min.z - this.bounds.z0) / k), bz = Math.floor((c.max.z - this.bounds.z0) / k);
    for (let ix = ax; ix <= bx; ix++) {
      for (let iz = az; iz <= bz; iz++) {
        const key = this.key(ix, iz);
        let list = this.map.get(key);
        if (!list) { list = []; this.map.set(key, list); }
        list.push(c);
      }
    }
  }
  query(x0, z0, x1, z1, out = []) {
    out.length = 0;
    const k = this.cell;
    const ax = Math.floor((Math.min(x0, x1) - this.bounds.x0) / k), bx = Math.floor((Math.max(x0, x1) - this.bounds.x0) / k);
    const az = Math.floor((Math.min(z0, z1) - this.bounds.z0) / k), bz = Math.floor((Math.max(z0, z1) - this.bounds.z0) / k);
    for (let ix = ax; ix <= bx; ix++) {
      for (let iz = az; iz <= bz; iz++) {
        const list = this.map.get(this.key(ix, iz));
        if (!list) continue;
        for (const c of list) if (!out.includes(c)) out.push(c);
      }
    }
    return out;
  }

  /** raycast against the level. Returns {t, x,y,z, nx,ny,nz, mat, collider} */
  raycast(ox, oy, oz, dx, dy, dz, maxDist = 200, ignoreGround = false) {
    const ex = ox + dx * maxDist, ez = oz + dz * maxDist;
    const list = [];
    this.query(ox, oz, ex, ez, list);
    let best = null;
    for (const c of list) {
      if (ignoreGround && c.mat === 'ground') continue;
      const hit = rayAABB(ox, oy, oz, dx, dy, dz, c.min, c.max);
      if (hit && hit.t <= maxDist && (!best || hit.t < best.t)) {
        best = { t: hit.t, nx: hit.nx, ny: hit.ny, nz: hit.nz, mat: c.mat, collider: c };
      }
    }
    if (!best) return null;
    best.x = ox + dx * best.t; best.y = oy + dy * best.t; best.z = oz + dz * best.t;
    return best;
  }

  /** true if nothing solid blocks the segment */
  lineOfSight(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const d = Math.hypot(dx, dy, dz);
    if (d < 0.01) return true;
    const hit = this.raycast(ax, ay, az, dx / d, dy / d, dz / d, d - 0.05, true);
    return !hit;
  }

  /** highest solid surface under (x,z) below `maxY` */
  groundAt(x, z, maxY = 4, radius = 0.28) {
    const list = [];
    this.query(x - radius, z - radius, x + radius, z + radius, list);
    let top = 0;
    for (const c of list) {
      if (c.mat === 'ground') continue;
      if (x > c.min.x - radius && x < c.max.x + radius && z > c.min.z - radius && z < c.max.z + radius) {
        if (c.max.y <= maxY + 0.02 && c.max.y > top) top = c.max.y;
      }
    }
    return top;
  }

  /**
   * Move a capsule horizontally with step-up + wall sliding.
   * pos: {x,y,z} mutated. Returns {hitX,hitZ,stepped}
   */
  moveCapsule(pos, radius, height, dx, dz, stepMax = 0.55) {
    const res = { stepped: false, hitX: false, hitZ: false };
    const list = [];
    const ax = pos.x - radius - Math.abs(dx) - 1;
    const az = pos.z - radius - Math.abs(dz) - 1;
    this.query(ax, az, pos.x + radius + Math.abs(dx) + 1, pos.z + radius + Math.abs(dz) + 1, list);

    const bodyLow = pos.y + 0.28;
    const bodyHigh = pos.y + height - 0.06;

    const tryAxis = (axis, delta) => {
      if (!delta) return;
      pos[axis] += delta;
      for (const c of list) {
        if (c.mat === 'ground') continue;
        // vertical overlap test
        if (bodyHigh <= c.min.y || bodyLow >= c.max.y) continue;
        if (pos.x + radius <= c.min.x || pos.x - radius >= c.max.x) continue;
        if (pos.z + radius <= c.min.z || pos.z - radius >= c.max.z) continue;
        // step up onto low ledges
        const step = c.max.y - pos.y;
        if (axis !== 'y' && step > 0 && step <= stepMax) {
          pos.y = c.max.y + 0.001;
          res.stepped = true;
          continue;
        }
        // push out
        if (axis === 'x') {
          pos.x = delta > 0 ? c.min.x - radius - 0.001 : c.max.x + radius + 0.001;
          res.hitX = true;
        } else {
          pos.z = delta > 0 ? c.min.z - radius - 0.001 : c.max.z + radius + 0.001;
          res.hitZ = true;
        }
        break;
      }
    };
    tryAxis('x', dx);
    tryAxis('z', dz);
    return res;
  }

  /** is this point inside geometry (used for spawn validation) */
  pointBlocked(x, y, z, pad = 0.3) {
    const list = [];
    this.query(x - pad, z - pad, x + pad, z + pad, list);
    for (const c of list) {
      if (c.mat === 'ground') continue;
      if (x > c.min.x - pad && x < c.max.x + pad && z > c.min.z - pad && z < c.max.z + pad && y + 1.6 > c.min.y && y < c.max.y) return true;
    }
    return false;
  }
}
