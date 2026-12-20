// Geometry accumulation toolkit: every prop is authored as boxes/cylinders and
// merged per material into a handful of draw calls. All placement is code.
import * as THREE from 'three';
import * as BGU from 'three/addons/utils/BufferGeometryUtils.js';
import { surface } from './textures.js';
import { makeRNG } from '../core/util.js';

export const TILE = 0.34; // metres per texture repeat

export function boxGeo(w, h, d, uv = TILE) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uvA = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    const [su, sv] = dims[f];
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uvA.setXY(idx, uvA.getX(idx) * Math.max(1, su * uv), uvA.getY(idx) * Math.max(1, sv * uv));
    }
  }
  return g;
}

export function cylGeo(rTop, rBot, h, seg = 10, uv = TILE) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, false);
  const uvA = g.attributes.uv;
  const circ = Math.PI * (rTop + rBot);
  for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * Math.max(1, circ * uv * 2), uvA.getY(i) * Math.max(1, h * uv * 2));
  return g;
}

const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);

export class Builder {
  constructor(theme, seed = 1) {
    this.theme = theme;
    this.rng = makeRNG(seed);
    this.parts = new Map(); // matName -> [geometry]
    this.colliders = [];
    this.lights = []; // {type,color,intensity,pos,dist,...}
    this.sprites = []; // {tex,pos,scale,color,opacity}
    this.materials = new Map();
    this.bounds = theme.bounds || { x0: -60, z0: -60, x1: 60, z1: 60 };
    this.noCollide = new Set(['glass', 'light', 'cloth', 'wire', 'lampGlow']);
  }

  mat(name) {
    if (this.materials.has(name)) return this.materials.get(name);
    let m;
    const tint = this.theme.tint?.[name];
    if (name === 'glass') {
      m = new THREE.MeshStandardMaterial({ color: 0x0b1418, roughness: 0.12, metalness: 0.75, envMapIntensity: 0.6 });
    } else if (name === 'glassBroken') {
      m = new THREE.MeshStandardMaterial({ color: 0x131c1e, roughness: 0.35, metalness: 0.4, transparent: true, opacity: 0.62, side: THREE.DoubleSide });
    } else if (name === 'warmGlow') {
      m = new THREE.MeshBasicMaterial({ color: tint || 0xffcf8a, transparent: true, opacity: 0.85, fog: true });
    } else if (name === 'redGlow' || name === 'greenGlow' || name === 'blueGlow') {
      const col = name === 'redGlow' ? 0xff3a22 : name === 'greenGlow' ? 0x54ff9b : 0x63c8ff;
      m = new THREE.MeshBasicMaterial({ color: tint || col, transparent: true, opacity: 0.9 });
    } else if (name === 'cloth') {
      m = new THREE.MeshStandardMaterial({ map: surface('canvasTarp').map, normalMap: surface('canvasTarp').normalMap, color: tint || 0x8d8a76, roughness: 0.95, side: THREE.DoubleSide });
    } else if (name === 'wire') {
      m = new THREE.MeshBasicMaterial({ color: tint || 0x1b1e1c });
    } else {
      const s = surface(name.startsWith('metal') || name.startsWith('rust') ? 'metal' : name);
      m = new THREE.MeshStandardMaterial({
        map: s.map, normalMap: s.normalMap, roughnessMap: s.roughnessMap,
        color: tint || 0xffffff, roughness: 1, metalness: name.startsWith('metal') || name === 'rust' ? 0.45 : 0.04,
        side: THREE.FrontSide,
      });
      if (name === 'metalRed') { m.map = surface('metalRed').map; m.normalMap = surface('metalRed').normalMap; m.roughnessMap = surface('metalRed').roughnessMap; }
      if (name === 'rust') { m.map = surface('rust').map; m.normalMap = surface('rust').normalMap; m.roughnessMap = surface('rust').roughnessMap; }
      if (name === 'metal') { m.map = surface('metal').map; m.normalMap = surface('metal').normalMap; m.roughnessMap = surface('metal').roughnessMap; }
    }
    m.name = name;
    this.materials.set(name, m);
    return m;
  }

  /* ---- primitives ---- */
  geo(mat, g, x, y, z, ry = 0, rx = 0, rz = 0, collide = true) {
    if (!mat) { console.error('Builder.geo: missing material name', new Error().stack); mat = 'concrete'; }
    _e.set(rx, ry, rz, 'YXZ');
    _q.setFromEuler(_e);
    _m4.compose(_v.set(x, y, z), _q, _s);
    g.applyMatrix4(_m4);
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(g);
    if (collide && !this.noCollide.has(mat)) {
      g.computeBoundingBox();
      const bb = g.boundingBox;
      this.colliders.push({ min: { x: bb.min.x, y: bb.min.y, z: bb.min.z }, max: { x: bb.max.x, y: bb.max.y, z: bb.max.z }, mat, bb });
    }
    return g;
  }

  /** box with y = bottom */
  boxB(mat, x, y, z, w, h, d, ry = 0, collide = true, uv = TILE) {
    if (!mat) { console.error('Builder.boxB: missing material', new Error().stack); mat = 'concrete'; }
    return this.geo(mat, boxGeo(w, h, d, uv), x, y + h / 2, z, ry, 0, 0, collide);
  }
  /** box with y = center */
  box(mat, x, y, z, w, h, d, ry = 0, collide = true, uv = TILE) {
    return this.geo(mat, boxGeo(w, h, d, uv), x, y, z, ry, 0, 0, collide);
  }
  cylB(mat, x, y, z, r, h, seg = 10, rx = 0, rz = 0, collide = true) {
    return this.geo(mat, cylGeo(r, r, h, seg), x, y + h / 2, z, 0, rx, rz, collide);
  }
  cyl(mat, x, y, z, rTop, rBot, h, seg = 10, rx = 0, rz = 0, ry = 0, collide = true) {
    return this.geo(mat, cylGeo(rTop, rBot, h, seg), x, y, z, ry, rx, rz, collide);
  }
  planeB(mat, x, y, z, w, d, ry = 0, collide = false) {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    const uvA = g.attributes.uv;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * w * TILE, uvA.getY(i) * d * TILE);
    return this.geo(mat, g, x, y, z, ry, 0, 0, collide);
  }
  /** vertical quad facing +z by default */
  quad(mat, x, y, z, w, h, ry = 0, collide = false, uv = TILE) {
    const g = new THREE.PlaneGeometry(w, h);
    const uvA = g.attributes.uv;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * w * uv, uvA.getY(i) * h * uv);
    return this.geo(mat, g, x, y, z, ry, 0, 0, collide);
  }
  /** tube following a polyline (wires, pipes) */
  tube(mat, pts, r = 0.03, seg = 8, collide = false) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    const g = new THREE.TubeGeometry(curve, Math.max(6, seg * 3), r, 4, false);
    return this.geo(mat, g, 0, 0, 0, 0, 0, 0, collide);
  }
  line(mat, pts) {
    // thin dark cable drawn as boxes between points (cheap, no line-width issues)
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const len = Math.hypot(dx, dy, dz);
      if (len < 0.02) continue;
      const g = boxGeo(0.035, 0.035, len, 2);
      const yaw = Math.atan2(dx, dz);
      const pitch = -Math.asin(dy / len);
      this.geo(mat, g, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, yaw, pitch, 0, false);
    }
  }

  /* ---- helpers ---- */
  randomInBounds(pad = 4) {
    const b = this.bounds;
    return { x: this.rng.range(b.x0 + pad, b.x1 - pad), z: this.rng.range(b.z0 + pad, b.z1 - pad) };
  }
  isFree(x, z, pad = 1.2) {
    for (const c of this.colliders) {
      if (x > c.min.x - pad && x < c.max.x + pad && z > c.min.z - pad && z < c.max.z + pad && c.max.y > 0.5) return false;
    }
    return true;
  }

  finish(castShadow = true) {
    const group = new THREE.Group();
    let tris = 0;
    for (const [mat, list] of this.parts) {
      if (!list.length) continue;
      const merged = BGU.mergeGeometries(list, false);
      if (!merged) continue;
      merged.computeBoundingSphere();
      tris += merged.attributes.position.count / 3;
      const mesh = new THREE.Mesh(merged, this.mat(mat));
      mesh.name = 'level_' + mat;
      mesh.castShadow = castShadow && !this.noCollide.has(mat) && mat !== 'glass';
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      list.length = 0;
    }
    return { group, tris, colliders: this.colliders };
  }
}
