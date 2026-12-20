// Composite procedural props. Every prop takes the level Builder.
import * as THREE from 'three';
import { boxGeo, cylGeo } from './build.js';
import { makeRNG } from '../core/util.js';

const RI = Math.PI;

/* ───────────────────────────── buildings ───────────────────────────── */

export function building(b, { x, z, w, d, h, floors = 3, style = 'city', ruin = 0.25, ry = 0, lit = 0 }) {
  const rng = b.rng;
  b.boxB('concrete', x, 0, z, w, h, d);
  // plinth
  b.boxB('concreteDark', x, 0, z, w + 0.5, 0.45, d + 0.5);
  const fh = h / floors;
  const faces = [
    { nx: 0, nz: 1, len: w, off: d / 2 + 0.06, axis: 'z' },
    { nx: 0, nz: -1, len: w, off: d / 2 + 0.06, axis: 'z' },
    { nx: 1, nz: 0, len: d, off: w / 2 + 0.06, axis: 'x' },
    { nx: -1, nz: 0, len: d, off: w / 2 + 0.06, axis: 'x' },
  ];
  for (let fi = 0; fi < faces.length; fi++) {
    const f = faces[fi];
    if (fi >= 2 && rng() < 0.35) continue;
    const ry2 = Math.atan2(f.nx, f.nz);
    const cols = Math.max(1, Math.floor(f.len / 2.7));
    for (let floor = 0; floor < floors; floor++) {
      const wy = floor * fh + fh * 0.42 + 0.55;
      if (wy + 0.9 > h) continue;
      for (let c = 0; c < cols; c++) {
        const t = (c + 0.5) / cols - 0.5;
        const px = x + (f.axis === 'z' ? t * w : f.nx * f.off);
        const pz = z + (f.axis === 'z' ? f.nz * f.off : t * d);
        const ww = 1.25, wh = 1.55;
        const closed = rng() > ruin;
        if (closed) {
          b.quad('glass', px, wy, pz, ww, wh, ry2, false);
          b.quad('glassBroken', px + f.nx * 0.03, wy, pz + f.nz * 0.03, ww * 0.96, wh * 0.96, ry2, false);
        }
        // frame
        b.boxB('concreteDark', px + f.nx * 0.04, wy - wh / 2 - 0.12, pz + f.nz * 0.04, f.axis === 'z' ? ww + 0.36 : 0.1, 0.12, f.axis === 'z' ? 0.1 : ww + 0.36, 0, false);
        b.boxB('concreteDark', px + f.nx * 0.04, wy + wh / 2 + 0.02, pz + f.nz * 0.04, f.axis === 'z' ? ww + 0.36 : 0.1, 0.1, f.axis === 'z' ? 0.1 : ww + 0.36, 0, false);
        if (rng() < 0.14) { // boarded
          const bw = ww * 1.1;
          b.boxB('wood', px + f.nx * 0.1, wy - 0.2, pz + f.nz * 0.1, f.axis === 'z' ? bw : 0.07, 0.26, f.axis === 'z' ? 0.07 : bw, 0, false);
          b.boxB('wood', px + f.nx * 0.1, wy + 0.28, pz + f.nz * 0.1, f.axis === 'z' ? bw : 0.07, 0.22, f.axis === 'z' ? 0.07 : bw, 0, false);
        }
        if (lit > 0 && rng() < lit) {
          b.quad('warmGlow', px + f.nx * 0.02, wy, pz + f.nz * 0.02, ww * 0.9, wh * 0.9, ry2, false);
        }
      }
      // floor band
      if (floor > 0) {
        b.boxB('concreteDark', x, floor * fh - 0.07, z, w + 0.16, 0.14, d + 0.16, 0, false);
      }
    }
  }
  // roof parapet
  const ph = 0.9;
  b.boxB('concreteDark', x, h, z + d / 2 - 0.15, w, ph, 0.3, 0, false);
  b.boxB('concreteDark', x, h, z - d / 2 + 0.15, w, ph, 0.3, 0, false);
  b.boxB('concreteDark', x + w / 2 - 0.15, h, z, 0.3, ph, d, 0, false);
  b.boxB('concreteDark', x - w / 2 + 0.15, h, z, 0.3, ph, d, 0, false);
  // roof clutter
  const n = rng.int(1, 3);
  for (let i = 0; i < n; i++) {
    const rx = x + rng.range(-w / 2 + 1.2, w / 2 - 1.2);
    const rz = z + rng.range(-d / 2 + 1.2, d / 2 - 1.2);
    const kind = rng.int(0, 3);
    if (kind === 0) {
      b.boxB('metal', rx, h, rz, 1.2, 0.85, 0.9, 0, false);
      b.cylB('metal', rx, h + 0.85, rz, 0.16, 0.12, 6, 0, 0, false);
    } else if (kind === 1) {
      b.cylB('rust', rx, h, rz, 0.55, 1.4, 8, 0, 0, false);
      b.cylB('rust', rx, h + 1.4, rz, 0.12, 1.9, 5, 0, 0, false);
    } else if (kind === 2) {
      b.boxB('concreteDark', rx, h, rz, 1.6, 0.5, 1.1, rng.range(0, 3), false);
      b.cylB('metal', rx, h + 0.5, rz, 0.1, 2.6, 5, 0, 0, false);
      b.boxB('redGlow', rx, h + 3.1, rz, 0.14, 0.14, 0.14, 0, false);
    } else {
      b.cylB('metal', rx, h, rz, 0.4, 0.6, 7, 0, 0, false);
      b.tube('metal', [[rx - 0.3, h + 0.6, rz], [rx, h + 1.4, rz + 0.2], [rx + 0.5, h + 0.3, rz + 0.3]], 0.06, 4);
    }
  }
  // drainpipe + cable stub
  b.cylB('rust', x + w / 2 - 0.2, 0, z + d / 2 + 0.12, 0.09, h - 0.2, 6, 0, 0, false);
  if (rng() < 0.7) b.line('wire', [[x + w / 2, h - 0.6, z + d / 2], [x + w / 2 + 2.4, h - 1.5, z + d / 2 + 0.5], [x + w / 2 + 4, h - 3.2, z + d / 2 + 0.2]]);
  // doorway
  const dx = x + rng.range(-w / 3, w / 3);
  b.boxB('concreteDark', dx, 0, z + d / 2 + 0.03, 1.35, 2.35, 0.14, 0, false);
  return { x, z, w, d, h };
}

/** ruined shell: wall segments with holes, exposed rebar, rubble */
export function ruinBuilding(b, { x, z, w, d, h, floors = 3 }) {
  const rng = b.rng;
  const fh = 3.1;
  // slab base + broken floors
  b.boxB('concrete', x, 0, z, w, 0.3, d, 0, false);
  for (let f = 1; f < floors; f++) {
    if (rng() < 0.45) continue;
    const fw = w * rng.range(0.45, 1), fd = d * rng.range(0.45, 1);
    b.boxB('concrete', x + rng.range(-0.6, 0.6), f * fh, z + rng.range(-0.6, 0.6), fw, 0.24, fd, 0, false);
  }
  const wall = (wx, wz, ww, wd, wh, ry = 0) => {
    // carve holes by splitting the wall into vertical strips
    const strips = Math.max(2, Math.round((ry ? wd : ww) / 1.6));
    const segLen = (ry ? wd : ww) / strips;
    for (let i = 0; i < strips; i++) {
      const along = (i + 0.5) * segLen - (ry ? wd : ww) / 2;
      const hole = rng() < 0.22;
      const sh = hole ? wh * rng.range(0.25, 0.75) : wh;
      const px = wx + (ry ? 0 : along);
      const pz = wz + (ry ? along : 0);
      b.boxB(rng() < 0.3 ? 'concreteDark' : 'concrete', px, 0, pz, ry ? 0.34 : segLen, sh, ry ? segLen : 0.34, 0, true);
      if (hole && sh < wh - 0.6) b.boxB('concrete', px, wh - 0.4, pz, ry ? 0.34 : segLen, 0.4, ry ? segLen : 0.34, 0, true);
      if (hole) {
        for (let r = 0; r < 3; r++) {
          b.line('rust', [
            [px + rng.range(-0.4, 0.4), sh + 0.2 + r * 0.3, pz + rng.range(-0.4, 0.4)],
            [px + rng.range(-0.6, 0.6), sh + 0.8 + r * 0.4, pz + rng.range(-0.6, 0.6)],
          ]);
        }
      }
    }
  };
  wall(x, z + d / 2, w, d, h);
  wall(x, z - d / 2, w, d, h);
  wall(x + w / 2, z, w, d, h, 1);
  wall(x - w / 2, z, w, d, h, 1);
  // interior walls
  for (let i = 0; i < 2; i++) {
    const ix = x + rng.range(-w / 4, w / 4);
    b.boxB('concreteDark', ix, 0, z, 0.3, fh * rng.range(0.8, 1.05), d * rng.range(0.5, 0.9), 0, true);
  }
  // rubble skirt
  for (let i = 0; i < 22; i++) {
    const a = rng() * Math.PI * 2, r = Math.max(w, d) * rng.range(0.4, 0.72);
    const rx = x + Math.cos(a) * r, rz = z + Math.sin(a) * r;
    const s = rng.range(0.25, 1.1);
    b.box('concrete', rx, s * 0.35, rz, s, s * rng.range(0.4, 0.9), s * rng.range(0.6, 1.3), rng() * 3, false);
  }
  // collapsed corner column
  b.boxB('concreteDark', x - w / 2 + 0.4, 0, z + d / 2 - 0.4, 0.45, h * 0.5, 0.45);
  return { x, z, w, d, h };
}

/* ───────────────────────────── port / industry ───────────────────────────── */

export function container(b, { x, z, ry = 0, len = 6.1, colorIdx = 0, stack = 0 }) {
  const mats = ['metalRed', 'metal', 'rust'];
  const mat = mats[((colorIdx % mats.length) + mats.length) % mats.length];
  const H = 2.6, D = 2.44;
  for (let s = 0; s < stack; s++) {
    const y = s * (H + 0.02);
    b.boxB(mat, x, y, z, D, H, len, ry, true);
    // corner castings
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const c = Math.cos(ry), sn = Math.sin(ry);
      const lx = sx * (D / 2 - 0.1), lz = sz * (len / 2 - 0.1);
      b.boxB('rust', x + lx * c + lz * sn, y + H - 0.26, z - lx * sn + lz * c, 0.26, 0.26, 0.26, ry, false);
    }
    // door bars on one end
    b.boxB('rust', x, y + 0.1, z, D * 0.96, 0.12, len * 0.98, ry, false);
  }
  return { x, z, ry, len, D, H: H * (stack || 1) };
}

export function crane(b, { x, z, h = 26, jib = 20, ry = 0 }) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const seg = 3;
  const n = Math.floor(h / seg);
  for (let i = 0; i < n; i++) {
    const y = i * seg;
    for (const [ox, oz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) {
      b.boxB('metal', x + ox, y, z + oz, 0.16, seg, 0.16, ry, false);
    }
    b.boxB('metal', x, y, z + 0.9, 1.9, 0.1, 0.1, ry, false);
    b.boxB('metal', x, y, z - 0.9, 1.9, 0.1, 0.1, ry, false);
    b.boxB('metal', x + 0.9, y, z, 0.1, 0.1, 1.9, ry, false);
    b.boxB('metal', x - 0.9, y, z, 0.1, 0.1, 1.9, ry, false);
    // diagonal brace on two sides
    b.line('metal', [[x - 0.9, y, z - 0.9], [x + 0.9, y + seg, z - 0.9]]);
    b.line('metal', [[x + 0.9, y, z + 0.9], [x - 0.9, y + seg, z + 0.9]]);
  }
  // cab + jib
  b.boxB('metal', x, h, z, 2.4, 1.6, 2.6, ry, false);
  b.boxB('glass', x, h + 0.5, z, 2.42, 0.9, 2.2, ry, false);
  const jn = Math.floor(jib / seg);
  for (let i = 0; i < jn; i++) {
    const px = x + c * (i * seg + 1.5), pz = z - s * (i * seg + 1.5);
    b.boxB('metal', px, h + 0.4, pz, 0.14, 0.14, 0.14, ry, false);
    b.line('metal', [[px, h + 0.4, pz], [px + c * seg, h + 0.4, pz - s * seg]]);
    b.boxB('metal', px, h + 1.5, pz, 0.1, 1.1, 0.1, ry, false);
  }
  b.line('metal', [[x + c * jib, h + 1.5, z - s * jib], [x + c * jib * 0.4, h - 4.5, z - s * jib * 0.4]]);
  b.boxB('rust', x + c * jib * 0.4, h - 5.2, z - s * jib * 0.4, 0.7, 0.7, 0.7, ry, false);
  b.boxB('redGlow', x, h + 2.1, z, 0.18, 0.18, 0.18, 0, false);
  b.lights.push({ type: 'point', color: 0xff2b18, intensity: 6, dist: 12, pos: [x, h + 2.1, z] });
  return { x, z };
}

export function floodMast(b, { x, z, h = 12, on = true, color = 0xfff0cc }) {
  b.boxB('metal', x, 0, z, 0.5, 0.4, 0.5, 0, true);
  b.cylB('metal', x, 0.4, z, 0.16, h, 8, 0, 0, true);
  b.boxB('metal', x, h, z, 1.4, 0.5, 0.5, 0.3, false);
  if (on) {
    for (const ox of [-0.45, 0, 0.45]) {
      b.boxB('warmGlow', x + ox, h - 0.35, z + 0.28, 0.34, 0.34, 0.1, 0.3, false);
    }
    b.lights.push({ type: 'spot', color, intensity: 90, dist: 34, angle: 0.8, penumbra: 0.5, pos: [x, h - 0.4, z], target: [x, 0, z + 4] });
    b.sprites.push({ kind: 'glow', pos: [x, h - 0.5, z + 0.4], scale: 5, color, opacity: 0.35 });
  }
  return { x, z };
}

export function floodLightMount(b, { x, y, z, ry = 0, on = true, color = 0xfff0cc, intensity = 60 }) {
  b.boxB('metal', x, y, z, 0.9, 0.5, 0.35, ry, false);
  if (on) {
    b.boxB('warmGlow', x, y + 0.1, z, 0.8, 0.32, 0.08, ry, false);
    const dx = Math.sin(ry), dz = Math.cos(ry);
    b.lights.push({ type: 'spot', color, intensity, dist: 26, angle: 0.9, penumbra: 0.6, pos: [x, y, z], target: [x + dx * 6, y - 7, z + dz * 6] });
  }
}

export function watchtower(b, { x, z, h = 7, ry = 0 }) {
  for (const [ox, oz] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) {
    b.boxB('wood', x + ox, 0, z + oz, 0.22, h, 0.22, ry);
  }
  b.line('wood', [[x - 1.3, 0, z - 1.3], [x + 1.3, h, z - 1.3]]);
  b.line('wood', [[x + 1.3, 0, z + 1.3], [x - 1.3, h, z + 1.3]]);
  b.boxB('wood', x, h, z, 3.2, 0.24, 3.2, ry, true);
  // railing
  for (const [ox, oz] of [[-1.5, 0], [1.5, 0], [0, -1.5], [0, 1.5]]) {
    b.boxB('wood', x + ox, h + 0.24, z + oz, Math.abs(oz) ? 0.12 : 3.1, 1.0, Math.abs(ox) ? 0.12 : 3.1, ry, false);
  }
  // roof
  b.boxB('metal', x - 0.2, h + 2.6, z, 3.6, 0.16, 3.6, ry, false);
  for (const [ox, oz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) b.boxB('wood', x + ox, h + 1.2, z + oz, 0.16, 1.4, 0.16, ry, false);
  b.lights.push({ type: 'point', color: 0xffd9a0, intensity: 8, dist: 10, pos: [x, h + 2.2, z] });
  return { x, z, h };
}

export function tank(b, { x, z, r = 3, h = 7, ry = 0 }) {
  b.cylB('rust', x, 0, z, r, h, 14, 0, 0, true);
  b.cylB('metal', x, 0, z, r + 0.06, 0.5, 14, 0, 0, false);
  b.cylB('metal', x, h - 0.4, z, r * 0.5, 0.6, 12, 0, 0, false);
  // ladder
  b.boxB('rust', x + r + 0.12, 0, z, 0.08, h, 0.6, 0, false);
  for (let i = 0; i < Math.floor(h / 0.6); i++) b.boxB('rust', x + r + 0.12, 0.3 + i * 0.6, z, 0.06, 0.05, 0.55, 0, false);
  // pipes from tank
  b.tube('metal', [[x, h - 1, z + r], [x, h - 1, z + r + 2], [x + 2, 0.5, z + r + 2]], 0.14, 8);
  return { x, z, r };
}

export function pipeRun(b, { x, z, len = 20, ry = 0, y = 1.2, r = 0.26 }) {
  const dx = Math.sin(ry), dz = Math.cos(ry);
  b.cyl('rust', x, y, z, r, r, len, 9, Math.PI / 2, 0, ry, true);
  for (let i = -1; i <= 1; i += 2) {
    const px = x + dx * (len / 2) * i, pz = z + dz * (len / 2) * i;
    b.boxB('metal', px, y - r - 0.4, pz, 0.2, r + 0.4, 0.2, ry, false);
  }
  for (let i = 0; i < Math.floor(len / 6); i++) {
    const px = x + dx * (i * 6 - len / 2 + 3), pz = z + dz * (i * 6 - len / 2 + 3);
    b.cyl('metal', px, y, pz, r + 0.07, r + 0.07, 0.2, 9, Math.PI / 2, 0, ry, false);
    b.boxB('rust', px, y - r - 0.35, pz, 0.16, r + 0.35, 0.16, ry, false);
  }
}

/* ───────────────────────────── small props ───────────────────────────── */

export function crate(b, { x, z, y = 0, s = 1.1, ry = 0 }) {
  b.boxB('wood', x, y, z, s, s * 0.9, s, ry, true);
  b.boxB('rust', x, y + s * 0.38, z, s * 1.02, 0.05, s * 1.02, ry, false);
  b.boxB('wood', x, y + s * 0.88, z, s * 0.9, 0.06, s * 0.9, ry, false);
}

export function crateStack(b, { x, z, n = 3, ry = 0 }) {
  const rng = b.rng;
  let y = 0;
  for (let i = 0; i < n; i++) {
    const s = rng.range(0.8, 1.2);
    crate(b, { x: x + rng.range(-0.15, 0.15), z: z + rng.range(-0.15, 0.15), y, s, ry: ry + rng.range(-0.2, 0.2) });
    y += s * 0.9;
  }
}

export function barrel(b, { x, z, y = 0, col = 'rust' }) {
  b.cylB(col, x, y, z, 0.31, 0.88, 9);
  b.cylB('metal', x, y + 0.28, z, 0.325, 0.06, 9, 0, 0, false);
  b.cylB('metal', x, y + 0.6, z, 0.325, 0.06, 9, 0, 0, false);
}

export function barrelFire(b, { x, z }) {
  b.cylB('rust', x, 0, z, 0.36, 0.9, 9);
  b.lights.push({ type: 'point', color: 0xff7a2a, intensity: 16, dist: 14, pos: [x, 1.4, z], flicker: true });
  b.sprites.push({ kind: 'fire', pos: [x, 1.05, z], scale: 1.6, color: 0xffa040, opacity: 0.9 });
  for (let i = 0; i < 4; i++) barrel(b, { x: x + b.rng.range(-2, 2), z: z + b.rng.range(-2, 2), col: b.rng() < 0.5 ? 'metal' : 'rust' });
}

export function sandbagWall(b, { x, z, len = 4, ry = 0, layers = 3 }) {
  const bagW = 0.62, bagH = 0.28, bagD = 0.42;
  const n = Math.max(1, Math.round(len / bagW));
  const dx = Math.sin(ry), dz = Math.cos(ry);
  for (let l = 0; l < layers; l++) {
    const offset = (l % 2) * bagW * 0.5;
    for (let i = 0; i < n - (l % 2); i++) {
      const t = (i * bagW) - (len / 2) + bagW / 2 + offset;
      b.boxB('sandbag', x + dx * t, l * bagH, z + dz * t, 0.6, bagH, bagD, ry + b.rng.range(-0.06, 0.06), false);
    }
  }
  b.boxB('sandbag', x, 0, z, Math.abs(dz) * len + Math.abs(dx) * bagD, layers * bagH, Math.abs(dx) * len + Math.abs(dz) * bagD, 0, true);
}

export function jerseyBarrier(b, { x, z, len = 3, ry = 0 }) {
  b.boxB('concreteDark', x, 0, z, 0.6, 0.45, len, ry, true);
  b.boxB('concreteDark', x, 0.45, z, 0.36, 0.5, len * 0.98, ry, false);
  b.boxB('concreteDark', x, 0.95, z, 0.26, 0.12, len * 0.96, ry, false);
}

export function fence(b, { x0, z0, x1, z1, h = 2.2, post = 3 }) {
  const dx = x1 - x0, dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  const yaw = Math.atan2(dx, dz);
  const n = Math.max(1, Math.round(len / post));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    b.boxB('rust', x0 + dx * t, 0, z0 + dz * t, 0.09, h, 0.09, 0, false);
  }
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    const mx = x0 + dx * (t0 + t1) / 2, mz = z0 + dz * (t0 + t1) / 2;
    const seg = len / n;
    // grid hint: 3 horizontal wires + X braces
    for (let k = 0; k < 3; k++) b.boxB('wire', mx, 0.5 + k * (h - 0.8) / 2, mz, 0.02, 0.02, seg, yaw, false);
    b.line('wire', [[x0 + dx * t0, 0.2, z0 + dz * t0], [x0 + dx * t1, h - 0.2, z0 + dz * t1]]);
    b.line('wire', [[x0 + dx * t0, h - 0.2, z0 + dz * t0], [x0 + dx * t1, 0.2, z0 + dz * t1]]);
  }
  // solid blocker so AI treats it as a wall
  b.colliders.push({
    min: { x: Math.min(x0, x1) - 0.1, y: 0, z: Math.min(z0, z1) - 0.1 },
    max: { x: Math.max(x0, x1) + 0.1, y: h, z: Math.max(z0, z1) + 0.1 },
    mat: 'metal', thin: true,
  });
}

export function barbedWire(b, { x0, z0, x1, z1, y = 1.1 }) {
  const n = 24;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    const a = [x0 + (x1 - x0) * t0, y + Math.sin(i * 1.7) * 0.06, z0 + (z1 - z0) * t0];
    const c = [x0 + (x1 - x0) * t1, y + Math.sin((i + 1) * 1.7) * 0.06, z0 + (z1 - z0) * t1];
    b.line('wire', [a, c]);
    b.line('wire', [[c[0], c[1] - 0.12, c[2]], [c[0], c[1] + 0.12, c[2]]]);
  }
}

export function carWreck(b, { x, z, ry = 0, burnt = true }) {
  const body = burnt ? 'rust' : 'metal';
  b.boxB(body, x, 0.34, z, 1.86, 0.62, 4.3, ry, true);
  b.boxB(body, x, 0.96, z - 0.22, 1.7, 0.62, 2.3, ry, false);
  b.boxB('glass', x, 1.06, z - 0.22, 1.72, 0.42, 2.32, ry, false);
  // wheels
  const c = Math.cos(ry), s = Math.sin(ry);
  for (const [ox, oz] of [[-0.9, 1.45], [0.9, 1.45], [-0.9, -1.45], [0.9, -1.45]]) {
    b.cyl('wire', x + ox * c + oz * s, 0.32, z - ox * s + oz * c, 0.33, 0.33, 0.22, 10, 0, Math.PI / 2, ry, false);
  }
  b.lights.push({ type: 'point', color: 0xff5522, intensity: 3, dist: 5, pos: [x, 0.6, z] });
}

export function truck(b, { x, z, ry = 0 }) {
  b.boxB('metal', x, 0.5, z + 2.2, 2.3, 1.1, 2.0, ry, true);
  b.boxB('metalRed', x, 0.75, z - 1.4, 2.4, 2.3, 4.4, ry, true);
  b.boxB('glass', x, 1.55, z + 2.35, 2.2, 0.7, 1.9, ry, false);
  const c = Math.cos(ry), s = Math.sin(ry);
  for (const [ox, oz] of [[-1.1, 2.4], [1.1, 2.4], [-1.1, -2.2], [1.1, -2.2]]) {
    b.cyl('wire', x + ox * c + oz * s, 0.55, z - ox * s + oz * c, 0.55, 0.55, 0.36, 10, 0, Math.PI / 2, ry, false);
  }
}

export function tire(b, { x, z, ry = 0, y = 0 }) {
  b.cyl('wire', x, y + 0.12, z, 0.36, 0.36, 0.24, 10, Math.PI / 2, 0, ry, false);
}

export function rock(b, { x, z, r = 1.4, snow = false, ry = 0 }) {
  const g = new THREE.IcosahedronGeometry(r, 1);
  const pos = g.attributes.position;
  const rng = makeRNG(Math.floor(x * 91 + z * 17) + 3);
  for (let i = 0; i < pos.count; i++) {
    const sx = 1 + (rng() - 0.5) * 0.55, sy = 1 + (rng() - 0.5) * 0.4, sz = 1 + (rng() - 0.5) * 0.55;
    pos.setXYZ(i, pos.getX(i) * sx, Math.max(-r * 0.2, pos.getY(i) * sy), pos.getZ(i) * sz);
  }
  g.computeVertexNormals();
  b.geo('rock', g, x, r * 0.45, z, ry, 0, 0, true);
  if (snow) {
    const g2 = new THREE.SphereGeometry(r * 0.92, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.42);
    g2.scale(1, 0.4, 1);
    b.geo('snow', g2, x, r * 0.95, z, ry, 0, 0, false);
  }
}

export function treeBare(b, { x, z, h = 6, snow = false }) {
  const rng = makeRNG(Math.floor(x * 13 + z * 7) + 11);
  b.cyl('wood', x, h * 0.4, z, 0.1, 0.22, h * 0.8, 6, 0, 0, 0, true);
  b.colliders.push({ min: { x: x - 0.26, y: 0, z: z - 0.26 }, max: { x: x + 0.26, y: h * 0.5, z: z + 0.26 }, mat: 'wood' });
  const n = rng.int(4, 7);
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2;
    const y0 = h * rng.range(0.45, 0.8);
    const len = rng.range(1.2, 2.6);
    const tilt = rng.range(0.4, 1.0);
    b.line('wood', [[x, y0, z], [x + Math.cos(a) * len, y0 + Math.cos(tilt) * len, z + Math.sin(a) * len]]);
    if (rng() < 0.5) {
      b.line('wood', [
        [x + Math.cos(a) * len * 0.6, y0 + Math.cos(tilt) * len * 0.6, z + Math.sin(a) * len * 0.6],
        [x + Math.cos(a + 0.5) * len * 1.1, y0 + len * 0.9, z + Math.sin(a + 0.5) * len * 1.1],
      ]);
    }
  }
  if (snow) {
    for (let i = 0; i < 3; i++) {
      const a = rng() * 6.28;
      b.boxB('snow', x + Math.cos(a) * 0.4, h * rng.range(0.3, 0.6), z + Math.sin(a) * 0.4, 0.5, 0.08, 0.5, 0, false);
    }
  }
}

export function pineTree(b, { x, z, h = 7, snow = false }) {
  b.cylB('wood', x, 0, z, 0.16, h * 0.35, 6, 0, 0, false);
  // a pine is not a ghost: the trunk blocks the player
  b.colliders.push({ min: { x: x - 0.24, y: 0, z: z - 0.24 }, max: { x: x + 0.24, y: h * 0.5, z: z + 0.24 }, mat: 'wood' });
  const tiers = 3;
  for (let i = 0; i < tiers; i++) {
    const y = h * 0.2 + i * h * 0.24;
    const r = (1 - i * 0.24) * h * 0.22;
    b.cyl('wood', x, y + h * 0.13, z, 0, r, h * 0.28, 7, 0, 0, b.rng() * 3, false);
    if (snow) b.cyl('snow', x, y + h * 0.2, z, 0, r * 0.82, h * 0.2, 7, 0, 0, b.rng() * 3, false);
  }
}

export function debrisField(b, { x, z, r = 8, n = 40, snow = false }) {
  const rng = b.rng;
  const mat = snow ? 'concreteDark' : b.rng() < 0.4 ? 'brick' : 'concrete';
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * r;
    const s = rng.range(0.06, 0.4);
    b.box(mat, x + Math.cos(a) * d, s * 0.4, z + Math.sin(a) * d, s, s * rng.range(0.4, 1), s * rng.range(0.5, 1.6), rng() * 3, false);
  }
}

export function rubblePile(b, { x, z, r = 2.2, n = 26 }) {
  const rng = b.rng;
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * r;
    const s = rng.range(0.2, 0.9);
    b.box('concrete', x + Math.cos(a) * d, s * 0.3 + (1 - d / r) * 0.6, z + Math.sin(a) * d, s, s * 0.7, s * 1.2, rng() * 3, false);
  }
  for (let i = 0; i < 5; i++) {
    b.line('rust', [[x + rng.range(-r, r), 0.3, z + rng.range(-r, r)], [x + rng.range(-r, r), rng.range(0.9, 2.2), z + rng.range(-r, r)]]);
  }
}

export function powerPole(b, { x, z, h = 8, ry = 0 }) {
  b.cyl('wood', x, h / 2, z, 0.12, 0.18, h, 7, 0, 0, ry, true);
  b.boxB('wood', x, h - 0.6, z, 2.4, 0.12, 0.12, ry, false);
  b.boxB('wood', x, h - 1.4, z, 1.8, 0.1, 0.1, ry, false);
  for (const ox of [-1.1, 0, 1.1]) b.cylB('glass', x + ox, h - 0.5, z, 0.07, 0.16, 5, 0, 0, false);
}

export function wiresBetween(b, a, c, sag = 1.2) {
  const pts = [];
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([
      a[0] + (c[0] - a[0]) * t,
      a[1] + (c[1] - a[1]) * t - Math.sin(t * Math.PI) * sag,
      a[2] + (c[2] - a[2]) * t,
    ]);
  }
  b.line('wire', pts);
}

export function tarpPile(b, { x, z, w = 2, d = 1.6, h = 1.1, col = 0x6b6d58 }) {
  b.boxB('cloth', x, 0, z, w, h, d, b.rng() * 3, true);
  b.lights; // no-op
}

export function tent(b, { x, z, ry = 0, w = 3.4, d = 4.4, h = 2.2 }) {
  const g = new THREE.CylinderGeometry(w / 2, w / 2, d, 4, 1, false, Math.PI / 4);
  g.rotateX(Math.PI / 2);
  g.rotateY(ry);
  b.geo('cloth', g, x, h * 0.5, z, 0, 0, 0, true);
  b.boxB('cloth', x, 0, z + d / 2 + 0.02, 1.1, 1.7, 0.08, ry, false);
}

export function ladder(b, { x, y0, z, h = 4, ry = 0 }) {
  b.boxB('metal', x, y0, z, 0.07, h, 0.07, ry, false);
  b.boxB('metal', x + Math.cos(ry) * 0.5, y0, z - Math.sin(ry) * 0.5, 0.07, h, 0.07, ry, false);
  for (let i = 0; i < Math.floor(h / 0.35); i++) {
    b.boxB('metal', x + Math.cos(ry) * 0.25, y0 + i * 0.35, z - Math.sin(ry) * 0.25, 0.05, 0.05, 0.55, ry, false);
  }
}

export function stairs(b, { x, z, w = 2, steps = 8, rise = 0.24, run = 0.36, ry = 0 }) {
  const dx = Math.sin(ry), dz = Math.cos(ry);
  for (let i = 0; i < steps; i++) {
    b.boxB('concreteDark', x + dx * i * run, 0, z + dz * i * run, Math.abs(dz) ? w : run, (i + 1) * rise, Math.abs(dx) ? w : run, ry, true);
  }
}

export function catwalk(b, { x0, z0, x1, z1, y = 4, w = 1.6 }) {
  const dx = x1 - x0, dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  const yaw = Math.atan2(dx, dz);
  b.boxB('grate', (x0 + x1) / 2, y, (z0 + z1) / 2, w, 0.12, len, yaw, true);
  for (const side of [-1, 1]) {
    const ox = Math.cos(yaw) * side * w / 2, oz = -Math.sin(yaw) * side * w / 2;
    b.boxB('metal', (x0 + x1) / 2 + ox, y + 1.0, (z0 + z1) / 2 + oz, 0.06, 0.06, len, yaw, false);
    b.boxB('metal', (x0 + x1) / 2 + ox, y + 0.55, (z0 + z1) / 2 + oz, 0.04, 0.04, len, yaw, false);
    const n = Math.floor(len / 2);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      b.boxB('metal', x0 + dx * t + ox, y, z0 + dz * t + oz, 0.05, 1.05, 0.05, yaw, false);
    }
  }
}

export function signPost(b, { x, z, ry = 0, text = 0 }) {
  b.cylB('metal', x, 0, z, 0.04, 2.0, 5, 0, 0, false);
  b.boxB('metal', x, 1.6, z, 0.7, 0.45, 0.03, ry, false);
}

export function antenna(b, { x, z, h = 5 }) {
  b.cylB('metal', x, 0, z, 0.05, h, 5, 0, 0, false);
  for (let i = 0; i < 3; i++) b.boxB('metal', x, h * 0.4 + i * 0.7, z, 1.2 - i * 0.3, 0.04, 0.04, 0, false);
  b.boxB('redGlow', x, h, z, 0.1, 0.1, 0.1, 0, false);
}

export function satelliteDish(b, { x, y = 0, z, ry = 0, s = 1 }) {
  b.cylB('metal', x, y, z, 0.08, 1.6, 5, 0, 0, true);
  const g = new THREE.SphereGeometry(0.8 * s, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.4);
  g.rotateX(Math.PI * 0.62);
  b.geo('metal', g, x, y + 1.9, z, ry, 0, 0, false);
  b.line('metal', [[x, y + 1.85, z], [x + Math.sin(ry) * 0.7, y + 2.1, z + Math.cos(ry) * 0.7]]);
}

export function table(b, { x, z, ry = 0, w = 1.6, d = 0.8, h = 0.8 }) {
  b.boxB('wood', x, h, z, w, 0.08, d, ry);
  for (const [ox, oz] of [[-w / 2 + 0.1, -d / 2 + 0.1], [w / 2 - 0.1, -d / 2 + 0.1], [-w / 2 + 0.1, d / 2 - 0.1], [w / 2 - 0.1, d / 2 - 0.1]]) {
    b.boxB('metal', x + ox, 0, z + oz, 0.06, h, 0.06, ry, false);
  }
}

export function campChair(b, { x, z, ry = 0 }) {
  b.boxB('cloth', x, 0.42, z, 0.5, 0.06, 0.5, ry, false);
  b.boxB('cloth', x, 0.7, z + 0.24, 0.5, 0.5, 0.06, ry, false);
}

export function generator(b, { x, z, ry = 0 }) {
  b.boxB('metal', x, 0.1, z, 1.2, 0.9, 0.8, ry, true);
  b.cylB('rust', x, 0.9, z, 0.12, 0.7, 6, 0, 0, false);
  b.boxB('redGlow', x + 0.4, 0.75, z + 0.41, 0.08, 0.08, 0.02, ry, false);
}

export function sandbagNest(b, { x, z, ry = 0 }) {
  sandbagWall(b, { x, z, len: 3.2, ry, layers: 3 });
  sandbagWall(b, { x: x + Math.sin(ry + 1.57) * 1.4, z: z + Math.cos(ry + 1.57) * 1.4, len: 3.2, ry: ry + Math.PI / 2, layers: 3 });
  sandbagWall(b, { x: x - Math.sin(ry + 1.57) * 1.4, z: z - Math.cos(ry + 1.57) * 1.4, len: 3.2, ry: ry + Math.PI / 2, layers: 3 });
}

export function checkpointBarrier(b, { x, z, ry = 0 }) {
  b.boxB('concreteDark', x - 1.8, 0, z, 0.5, 0.2, 0.5, ry);
  b.boxB('concreteDark', x + 1.8, 0, z, 0.5, 0.2, 0.5, ry);
  b.boxB('metalRed', x, 1.0, z, 3.8, 0.18, 0.18, ry, false);
  b.boxB('metalRed', x, 1.35, z, 3.8, 0.1, 0.1, ry, false);
  for (let i = 0; i < 6; i++) b.boxB('metal', x - 1.7 + i * 0.7, 1.08, z, 0.12, 0.16, 0.2, ry, false);
}

export function helipad(b, { x, z, r = 7 }) {
  b.planeB('concreteDark', x, 0.02, z, r * 2, r * 2);
  b.cylinderRing;
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    b.boxB('warmGlow', x + Math.cos(a) * (r * 0.82), 0.03, z + Math.sin(a) * (r * 0.82), 0.3, 0.06, 0.3, 0, false);
  }
  for (const [ox, oz] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) {
    const horiz = ox !== 0;
    b.boxB('concreteDark', x + (horiz ? 0 : ox), 0.04, z + (horiz ? 0 : oz), horiz ? 0.5 : 3.2, 0.04, horiz ? 3.2 : 0.5, 0, false);
  }
}

export function spotlightTower(b, { x, z, h = 9, ry = 0 }) {
  b.boxB('metal', x, 0, z, 0.4, 0.4, 0.4);
  b.cylB('metal', x, 0.4, z, 0.15, h, 7);
  b.boxB('metal', x, h, z, 1.6, 0.6, 0.4, ry, false);
  for (let i = 0; i < 3; i++) {
    b.boxB('warmGlow', x - 0.5 + i * 0.5, h + 0.12, z + 0.21, 0.36, 0.36, 0.04, ry, false);
  }
  b.lights.push({ type: 'spot', color: 0xffe6bd, intensity: 70, dist: 40, angle: 0.6, penumbra: 0.7, pos: [x, h + 0.3, z], target: [x + Math.sin(ry) * 8, 0, z + Math.cos(ry) * 8] });
}

export function benchProps(b, { x, z, ry = 0 }) {
  // a little "lived-in" dressing: cup, papers, radio, ammo box
  const rng = b.rng;
  b.boxB('wood', x + rng.range(-0.3, 0.3), 0.82, z + rng.range(-0.2, 0.2), 0.3, 0.16, 0.24, ry + rng.range(-0.6, 0.6), false);
  b.boxB('metal', x + 0.4, 0.8, z - 0.1, 0.4, 0.18, 0.3, ry, false);
  b.boxB('wire', x - 0.4, 0.81, z + 0.1, 0.22, 0.04, 0.18, ry, false);
}

export function rubbleBeam(b, { x, z, len = 5, ry = 0, y = 0.2 }) {
  b.boxB('concreteDark', x, y, z, 0.4, 0.3, len, ry, true);
  for (let i = 0; i < 4; i++) {
    b.line('rust', [
      [x + Math.sin(ry) * (i * len / 4 - len / 2), y, z + Math.cos(ry) * (i * len / 4 - len / 2)],
      [x + Math.sin(ry) * (i * len / 4 - len / 2) + b.rng.range(-0.6, 0.6), y + b.rng.range(0.2, 0.9), z + b.rng.range(-0.6, 0.6)],
    ]);
  }
}
