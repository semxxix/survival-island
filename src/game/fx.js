// Weapon & world effects: muzzle flashes, tracers, decals, casings, dust,
// blood, explosions. Everything pooled and instanced.
import * as THREE from 'three';
import { createSpritePool, puffTexture, flashTexture } from '../world/sky.js';
import { decalTexture } from '../world/textures.js';
import { makeRNG } from '../core/util.js';

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.dust = createSpritePool(scene, puffTexture(), 64, THREE.NormalBlending);
    this.spark = createSpritePool(scene, puffTexture(), 56, THREE.AdditiveBlending);
    this.flash = createSpritePool(scene, flashTexture(), 12, THREE.AdditiveBlending);
    this.blood = createSpritePool(scene, puffTexture(), 28, THREE.NormalBlending);
    this.smoke = createSpritePool(scene, puffTexture(), 40, THREE.NormalBlending);
    this.light = new THREE.PointLight(0xffc070, 0, 18, 2);
    this.light.position.set(0, -100, 0);
    scene.add(this.light);
    this.lightT = 0;
    this.explosionLight = new THREE.PointLight(0xffa040, 0, 40, 2);
    this.explosionLight.position.set(0, -100, 0);
    scene.add(this.explosionLight);
    this.expT = 0;
    this.cam = null;
    this.rng = makeRNG(99);

    // decals
    const dGeo = new THREE.PlaneGeometry(0.28, 0.28);
    const dMat = new THREE.MeshBasicMaterial({
      map: decalTexture(), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, opacity: 0.92,
    });
    this.decals = new THREE.InstancedMesh(dGeo, dMat, 180);
    this.decals.frustumCulled = false;
    this.decals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.decalIdx = 0;
    const dummy = new THREE.Object3D();
    dummy.position.set(0, -999, 0); dummy.updateMatrix();
    for (let i = 0; i < 180; i++) this.decals.setMatrixAt(i, dummy.matrix);
    scene.add(this.decals);

    // casings
    const cGeo = new THREE.BoxGeometry(0.016, 0.016, 0.055);
    const cMat = new THREE.MeshStandardMaterial({ color: 0xb08a3a, roughness: 0.35, metalness: 0.9 });
    this.casings = new THREE.InstancedMesh(cGeo, cMat, 56);
    this.casings.frustumCulled = false;
    this.casings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.casingData = [];
    for (let i = 0; i < 56; i++) {
      this.casingData.push({ alive: false, p: new THREE.Vector3(0, -999, 0), v: new THREE.Vector3(), rot: new THREE.Euler(), spin: new THREE.Vector3(), life: 0 });
      this.casings.setMatrixAt(i, dummy.matrix);
    }
    this.casingIdx = 0;
    scene.add(this.casings);

    // tracers
    const tGeo = new THREE.PlaneGeometry(1, 0.05);
    this.tracers = [];
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(tGeo, new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.visible = false;
      m.frustumCulled = false;
      m.renderOrder = 3;
      scene.add(m);
      this.tracers.push({ mesh: m, life: 0, max: 0.055 });
    }
    this.tracerIdx = 0;
  }

  setCamera(cam) { this.cam = cam; }

  decal(p, n) {
    const d = new THREE.Object3D();
    d.position.set(p.x + n.x * 0.012, p.y + n.y * 0.012, p.z + n.z * 0.012);
    // orient +Z along normal
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(n.x, n.y, n.z));
    d.quaternion.copy(q);
    const s = 0.75 + Math.random() * 0.6;
    d.scale.set(s, s, s);
    d.rotateZ(Math.random() * Math.PI * 2);
    d.updateMatrix();
    this.decals.setMatrixAt(this.decalIdx, d.matrix);
    this.decals.instanceMatrix.needsUpdate = true;
    this.decalIdx = (this.decalIdx + 1) % 180;
  }

  impact(p, n, mat = 'concrete') {
    const isMetal = mat === 'metal' || mat === 'rust' || mat === 'grate';
    const isSnow = mat === 'snow';
    const isGround = mat === 'ground';
    const col = isMetal ? 0xffc070 : isSnow ? 0xe8f0f4 : 0xb9b2a0;
    if (!isSnow) this.decal(p, n);
    // sparks for metal
    if (isMetal) {
      for (let i = 0; i < 5; i++) {
        this.spark.spawn({
          pos: [p.x, p.y, p.z],
          vel: [n.x * 2 + (Math.random() - 0.5) * 5, n.y * 2 + Math.random() * 4, n.z * 2 + (Math.random() - 0.5) * 5],
          life: 0.18 + Math.random() * 0.2, scale: 0.05 + Math.random() * 0.05, growth: 0, color: 0xffb055,
        });
      }
    }
    // dust puff
    const nP = isSnow ? 5 : 3;
    for (let i = 0; i < nP; i++) {
      this.dust.spawn({
        pos: [p.x + n.x * 0.08, p.y + n.y * 0.08, p.z + n.z * 0.08],
        vel: [n.x * 1.2 + (Math.random() - 0.5) * 1.4, n.y * 1.2 + Math.random() * 1.1, n.z * 1.2 + (Math.random() - 0.5) * 1.4],
        life: 0.5 + Math.random() * 0.6, scale: 0.16 + Math.random() * 0.22, growth: 1.7, color: isSnow ? 0xdfe9ee : isGround ? 0x9a9484 : 0xb8b1a0,
      });
    }
    // chips
    if (!isSnow && !isGround) {
      for (let i = 0; i < 3; i++) {
        this.spark.spawn({
          pos: [p.x, p.y, p.z],
          vel: [n.x * 1.5 + (Math.random() - 0.5) * 3, Math.random() * 3, n.z * 1.5 + (Math.random() - 0.5) * 3],
          life: 0.35, scale: 0.04, color: 0x555049,
        });
      }
    }
  }

  muzzle(pos, dir) {
    this.flash.spawn({ pos: [pos.x, pos.y, pos.z], vel: [0, 0, 0], life: 0.06, scale: 0.5, color: 0xffe2a8 });
    this.flash.spawn({ pos: [pos.x + dir.x * 0.15, pos.y + dir.y * 0.15, pos.z + dir.z * 0.15], vel: [0, 0, 0], life: 0.045, scale: 0.3, color: 0xfff4d0 });
    this.smoke.spawn({
      pos: [pos.x + dir.x * 0.4, pos.y + dir.y * 0.4, pos.z + dir.z * 0.4],
      vel: [dir.x * 1.2 + (Math.random() - 0.5) * 0.3, 0.5 + Math.random() * 0.3, dir.z * 1.2 + (Math.random() - 0.5) * 0.3],
      life: 0.55, scale: 0.16, growth: 2.4, color: 0x8d8a80,
    });
    this.light.position.set(pos.x + dir.x * 0.5, pos.y + dir.y * 0.5, pos.z + dir.z * 0.5);
    this.light.intensity = 34;
    this.lightT = 0.045;
  }

  tracer(from, to) {
    const t = this.tracers[this.tracerIdx];
    this.tracerIdx = (this.tracerIdx + 1) % this.tracers.length;
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.4) return;
    const m = t.mesh;
    m.visible = true;
    m.position.set((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
    m.scale.set(len, 1, 1);
    m.lookAt(to);
    m.material.opacity = 0.75;
    t.life = t.max;
  }

  shell(pos, dir, cam) {
    const c = this.casingData[this.casingIdx];
    this.casingIdx = (this.casingIdx + 1) % this.casingData.length;
    c.alive = true;
    c.life = 3.2;
    c.p.copy(pos);
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(cam ? cam.quaternion : new THREE.Quaternion());
    c.v.set(side.x * (1.6 + Math.random()) + dir.x * 0.4, 1.6 + Math.random() * 0.8, side.z * (1.6 + Math.random()) + dir.z * 0.4);
    c.rot.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    c.spin.set((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20);
  }

  bloodBurst(p, dir) {
    for (let i = 0; i < 6; i++) {
      this.blood.spawn({
        pos: [p.x, p.y, p.z],
        vel: [dir.x * 1.4 + (Math.random() - 0.5) * 1.5, Math.random() * 1.6, dir.z * 1.4 + (Math.random() - 0.5) * 1.5],
        life: 0.42 + Math.random() * 0.3, scale: 0.14 + Math.random() * 0.1, growth: 1.2, color: 0x6b1410,
      });
    }
    this.blood.spawn({ pos: [p.x, p.y, p.z], vel: [0, 0.5, 0], life: 0.26, scale: 0.3, growth: 1.5, color: 0x8a1a12 });
  }

  explosion(p, scale = 1) {
    this.explosionLight.position.set(p.x, p.y + 1, p.z);
    this.explosionLight.intensity = 260 * scale;
    this.expT = 0.32;
    for (let i = 0; i < 12; i++) {
      this.flash.spawn({
        pos: [p.x + (Math.random() - 0.5) * 1.5, p.y + 0.5 + Math.random() * 1.5, p.z + (Math.random() - 0.5) * 1.5],
        vel: [(Math.random() - 0.5) * 6, 2 + Math.random() * 6, (Math.random() - 0.5) * 6],
        life: 0.25 + Math.random() * 0.2, scale: 1.4 * scale, growth: 2.2, color: 0xffb060,
      });
    }
    for (let i = 0; i < 16; i++) {
      this.smoke.spawn({
        pos: [p.x + (Math.random() - 0.5) * 2, p.y + Math.random() * 1.6, p.z + (Math.random() - 0.5) * 2],
        vel: [(Math.random() - 0.5) * 3, 1 + Math.random() * 2.4, (Math.random() - 0.5) * 3],
        life: 1.8 + Math.random() * 1.4, scale: 1.4 * scale, growth: 2.6, color: 0x33322e,
      });
    }
    for (let i = 0; i < 20; i++) {
      this.spark.spawn({
        pos: [p.x, p.y + 0.4, p.z],
        vel: [(Math.random() - 0.5) * 22, Math.random() * 14, (Math.random() - 0.5) * 22],
        life: 0.5 + Math.random() * 0.5, scale: 0.08, color: 0xffc070,
      });
    }
    for (let i = 0; i < 12; i++) {
      this.dust.spawn({
        pos: [p.x + (Math.random() - 0.5) * 3, p.y + 0.2, p.z + (Math.random() - 0.5) * 3],
        vel: [(Math.random() - 0.5) * 8, 1 + Math.random() * 2, (Math.random() - 0.5) * 8],
        life: 1.2 + Math.random(), scale: 0.8, growth: 2.2, color: 0xa09a88,
      });
    }
  }

  update(dt) {
    const cam = this.cam;
    this.dust.update(dt, cam);
    this.spark.update(dt, cam);
    this.flash.update(dt, cam);
    this.blood.update(dt, cam);
    this.smoke.update(dt, cam);
    if (this.lightT > 0) {
      this.lightT -= dt;
      this.light.intensity = Math.max(0, this.light.intensity * (1 - dt * 22));
    } else this.light.intensity = 0;
    if (this.expT > 0) {
      this.expT -= dt;
      this.explosionLight.intensity *= 1 - Math.min(1, dt * 7);
    } else this.explosionLight.intensity = 0;

    // tracers fade
    for (const t of this.tracers) {
      if (t.life > 0) {
        t.life -= dt;
        t.mesh.material.opacity = Math.max(0, t.life / t.max) * 0.8;
        if (t.life <= 0) t.mesh.visible = false;
      }
    }
    // casings
    const dummy = new THREE.Object3D();
    let dirty = false;
    for (let i = 0; i < this.casingData.length; i++) {
      const c = this.casingData[i];
      if (!c.alive) continue;
      c.life -= dt;
      if (c.life <= 0) { c.alive = false; dummy.position.set(0, -999, 0); dummy.updateMatrix(); this.casings.setMatrixAt(i, dummy.matrix); dirty = true; continue; }
      c.v.y -= 18 * dt;
      c.p.addScaledVector(c.v, dt);
      if (c.p.y < 0.02) {
        c.p.y = 0.02;
        c.v.y = Math.abs(c.v.y) * 0.32;
        c.v.x *= 0.6; c.v.z *= 0.6;
        c.spin.multiplyScalar(0.5);
        if (Math.abs(c.v.y) < 0.25) { c.v.y = 0; c.spin.multiplyScalar(0.2); }
      }
      c.rot.x += c.spin.x * dt; c.rot.y += c.spin.y * dt; c.rot.z += c.spin.z * dt;
      dummy.position.copy(c.p);
      dummy.rotation.copy(c.rot);
      dummy.updateMatrix();
      this.casings.setMatrixAt(i, dummy.matrix);
      dirty = true;
    }
    if (dirty) this.casings.instanceMatrix.needsUpdate = true;
  }

  reset() {
    this.dust.clear(); this.spark.clear(); this.flash.clear(); this.blood.clear(); this.smoke.clear();
    const dummy = new THREE.Object3D();
    dummy.position.set(0, -999, 0); dummy.updateMatrix();
    for (let i = 0; i < 180; i++) this.decals.setMatrixAt(i, dummy.matrix);
    this.decals.instanceMatrix.needsUpdate = true;
    for (const t of this.tracers) { t.life = 0; t.mesh.visible = false; }
    for (const c of this.casingData) c.alive = false;
    for (let i = 0; i < 56; i++) { this.casings.setMatrixAt(i, dummy.matrix); }
    this.casings.instanceMatrix.needsUpdate = true;
  }
}
