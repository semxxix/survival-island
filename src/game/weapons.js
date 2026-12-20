// Weapon stats + procedural first-person view models and animation.
import * as THREE from 'three';
import { flashTexture } from '../world/textures.js';
import { damp, clamp, lerp, easeInOut } from '../core/util.js';

export const WEAPONS = {
  rifle: {
    id: 'rifle', name: 'ВЕПРЬ-12', mode: 'АВТО', mag: 30, reserve: 210, rpm: 620, dmg: 27, headMult: 2.6,
    reload: 3.4, ads: 0.27, spread: 0.0075, adsSpread: 0.0012, recoil: 0.0135, recoilSide: 0.0042,
    range: 190, auto: true, pellets: 1, zoom: 1.32, penetrate: 1,
  },
  pistol: {
    id: 'pistol', name: 'ОСА-9', mode: 'ОДИН', mag: 12, reserve: 84, rpm: 400, dmg: 38, headMult: 2.8,
    reload: 2.35, ads: 0.18, spread: 0.009, adsSpread: 0.003, recoil: 0.022, recoilSide: 0.005,
    range: 90, auto: false, pellets: 1, zoom: 1.16, penetrate: 0.6,
  },
  shotgun: {
    id: 'shotgun', name: 'ТАЙГА-12', mode: 'ПОМПА', mag: 8, reserve: 40, rpm: 85, dmg: 15, headMult: 2,
    reload: 4.2, ads: 0.32, spread: 0.04, adsSpread: 0.028, recoil: 0.04, recoilSide: 0.008,
    range: 45, auto: false, pellets: 8, zoom: 1.1, penetrate: 0.4,
  },
};

const MK = (color, rough, metal) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });

function buildRifle(mat, glowMat) {
  const g = new THREE.Group();
  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    g.add(mesh);
    return mesh;
  };
  // receiver (main body) — slightly slimmer so the silhouette reads
  add(new THREE.BoxGeometry(0.062, 0.095, 0.34), mat.metal, 0, 0, 0);
  // upper dust cover + rail
  add(new THREE.BoxGeometry(0.052, 0.028, 0.3), mat.dark, 0, 0.058, -0.01);
  // red dot sight housing
  add(new THREE.BoxGeometry(0.05, 0.03, 0.09), mat.dark, 0, 0.085, -0.02);
  add(new THREE.CylinderGeometry(0.024, 0.024, 0.075, 10), mat.dark, 0, 0.11, -0.02, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.019, 0.019, 0.006, 10), mat.glass, 0, 0.11, -0.058, Math.PI / 2);
  // handguard with vent slots
  add(new THREE.BoxGeometry(0.058, 0.072, 0.26), mat.polymer, 0, -0.004, -0.3);
  for (let i = 0; i < 4; i++) {
    add(new THREE.BoxGeometry(0.062, 0.014, 0.03), mat.dark, 0, -0.012, -0.2 - i * 0.055);
  }
  // barrel + muzzle device
  add(new THREE.CylinderGeometry(0.011, 0.011, 0.36, 8), mat.metal, 0, 0.012, -0.56, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.02, 0.022, 0.07, 8), mat.dark, 0, 0.012, -0.74, Math.PI / 2);
  // gas tube + front sight post
  add(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 6), mat.metal, 0, 0.046, -0.4, Math.PI / 2);
  add(new THREE.BoxGeometry(0.01, 0.05, 0.016), mat.dark, 0, 0.055, -0.55);
  add(new THREE.BoxGeometry(0.03, 0.012, 0.03), mat.dark, 0, 0.082, -0.55);
  // pistol grip
  add(new THREE.BoxGeometry(0.042, 0.135, 0.055), mat.polymer, 0, -0.098, 0.11, 0.3);
  // trigger guard
  add(new THREE.TorusGeometry(0.03, 0.005, 5, 8, Math.PI), mat.dark, 0, -0.06, 0.045, 0, 0, Math.PI);
  // magazine (animated)
  const mag = add(new THREE.BoxGeometry(0.042, 0.19, 0.085), mat.mag, 0, -0.14, -0.045, -0.18);
  // stock
  add(new THREE.BoxGeometry(0.045, 0.08, 0.24), mat.polymer, 0, -0.008, 0.3);
  add(new THREE.BoxGeometry(0.05, 0.11, 0.045), mat.dark, 0, -0.014, 0.43);
  // charging handle + ejection port
  const bolt = add(new THREE.BoxGeometry(0.028, 0.016, 0.05), mat.metal, 0.045, 0.03, 0.06);
  // muzzle flash (billboard sprite, radial falloff)
  const flash = new THREE.Sprite(glowMat);
  flash.position.set(0, 0.012, -0.8);
  flash.scale.setScalar(0.3);
  flash.visible = false;
  g.add(flash);
  // right hand on the grip, left hand under the handguard
  const handR = new THREE.Group();
  const hr = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.08, 0.1), mat.glove);
  hr.position.set(0.004, -0.115, 0.115);
  hr.rotation.x = 0.3;
  handR.add(hr);
  handR.position.set(0.02, 0, 0);
  g.add(handR);
  const handL = new THREE.Group();
  const hl = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.062, 0.115), mat.glove);
  hl.position.set(0.0, -0.055, 0);
  handL.add(hl);
  handL.position.set(-0.012, -0.005, -0.3);
  g.add(handL);
  return { group: g, mag, bolt, flash, handL, handR, muzzleOffset: new THREE.Vector3(0, 0.012, -0.79) };
}

function buildPistol(mat, glowMat) {
  const g = new THREE.Group();
  const add = (geo, m, x, y, z, rx = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rx;
    g.add(mesh);
    return mesh;
  };
  add(new THREE.BoxGeometry(0.042, 0.058, 0.23), mat.metal, 0, 0.03, -0.05);
  add(new THREE.BoxGeometry(0.04, 0.04, 0.2), mat.dark, 0, 0.0, -0.03);
  add(new THREE.BoxGeometry(0.038, 0.125, 0.06), mat.polymer, 0, -0.07, 0.055, 0.22);
  add(new THREE.CylinderGeometry(0.011, 0.011, 0.06, 8), mat.dark, 0, 0.03, -0.185, Math.PI / 2);
  add(new THREE.BoxGeometry(0.006, 0.014, 0.008), mat.dark, 0, 0.062, -0.15);
  add(new THREE.BoxGeometry(0.022, 0.012, 0.02), mat.dark, 0, 0.062, 0.045);
  const mag = add(new THREE.BoxGeometry(0.032, 0.1, 0.045), mat.mag, 0, -0.1, 0.055, 0.22);
  mag.visible = false;
  const bolt = new THREE.Group();
  g.add(bolt);
  const handR = new THREE.Group();
  const hr = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.105, 0.12), mat.glove);
  const armR = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.09, 0.26), mat.sleeve);
  armR.position.set(0.02, -0.09, 0.18);
  armR.rotation.x = -0.3;
  handR.add(hr, armR);
  handR.position.set(0.015, -0.055, 0.07);
  g.add(handR);
  const handL = new THREE.Group();
  const hl = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.13), mat.glove);
  handL.add(hl);
  handL.position.set(-0.035, -0.085, 0.02);
  handL.rotation.set(0.3, 0, 0.5);
  g.add(handL);
  const flash = new THREE.Sprite(glowMat);
  flash.position.set(0, 0.03, -0.24);
  flash.scale.setScalar(0.24);
  flash.visible = false;
  g.add(flash);
  return { group: g, mag, bolt, flash, handL, handR, muzzleOffset: new THREE.Vector3(0, 0.03, -0.22) };
}

function buildShotgun(mat, glowMat) {
  const g = new THREE.Group();
  const add = (geo, m, x, y, z, rx = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rx;
    g.add(mesh);
    return mesh;
  };
  add(new THREE.BoxGeometry(0.06, 0.1, 0.34), mat.metal, 0, 0, 0);
  add(new THREE.CylinderGeometry(0.019, 0.019, 0.62, 8), mat.metal, 0, 0.03, -0.46, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.016, 0.016, 0.46, 8), mat.dark, 0, -0.035, -0.38, Math.PI / 2);
  add(new THREE.BoxGeometry(0.058, 0.07, 0.18), mat.polymer, 0, -0.035, -0.3);
  add(new THREE.BoxGeometry(0.045, 0.13, 0.06), mat.polymer, 0, -0.09, 0.13, 0.3);
  add(new THREE.BoxGeometry(0.05, 0.09, 0.26), mat.polymer, 0, -0.01, 0.3);
  add(new THREE.BoxGeometry(0.055, 0.12, 0.05), mat.dark, 0, -0.02, 0.44);
  const mag = new THREE.Group(); g.add(mag);
  const handR = new THREE.Group();
  handR.add(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.105, 0.13), mat.glove));
  const armR = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.09, 0.26), mat.sleeve);
  armR.position.set(0.02, -0.09, 0.18); armR.rotation.x = -0.3;
  handR.add(armR);
  handR.position.set(0.02, -0.085, 0.14);
  g.add(handR);
  const handL = new THREE.Group();
  handL.add(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.09, 0.16), mat.glove));
  handL.position.set(-0.01, -0.05, -0.3);
  g.add(handL);
  const flash = new THREE.Sprite(glowMat);
  flash.position.set(0, 0.03, -0.84);
  flash.scale.setScalar(0.36);
  flash.visible = false;
  g.add(flash);
  return { group: g, mag, bolt: null, flash, handL, handR, muzzleOffset: new THREE.Vector3(0, 0.03, -0.82) };
}

export class WeaponRig {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.01, 8);
    this.scene.add(this.camera);
    const amb = new THREE.HemisphereLight(0xb3c6cc, 0x2a2f29, 0.85);
    this.scene.add(amb);
    this.key = new THREE.DirectionalLight(0xfff0d8, 0.62);
    this.key.position.set(-1, 2, 1.4);
    this.scene.add(this.key);
    this.rim = new THREE.DirectionalLight(0x7fa6c4, 0.9);
    this.rim.position.set(1.5, 0.5, -1);
    this.scene.add(this.rim);

    this.materials = {
      metal: MK(0x2b3033, 0.5, 0.45),
      dark: MK(0x1d2022, 0.62, 0.4),
      polymer: MK(0x262b25, 0.82, 0.06),
      mag: MK(0x32382f, 0.72, 0.25),
      glove: MK(0x201f1a, 0.96, 0.03),
      sleeve: MK(0x272d24, 0.98, 0.02),
      glass: new THREE.MeshBasicMaterial({ color: 0x2b4a4a, transparent: true, opacity: 0.65 }),
    };
    this.glowMat = new THREE.SpriteMaterial({ map: flashTexture(), color: 0xffd9a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
    this.cache = {};
    this.current = null;
    this.currentId = null;
    this.root = new THREE.Group();
    this.root.scale.setScalar(1);
    this.camera.add(this.root);
    this.hipPos = new THREE.Vector3(0.2, -0.235, -0.6);
    this.adsPos = new THREE.Vector3(0, -0.082, -0.4);
    this.hipRot = new THREE.Euler(0.06, 0.2, 0.04);
    this.state = { kick: 0, kickSide: 0, kickRot: 0, sway: new THREE.Vector2(), bob: 0, reloadT: 0, lowering: 0, flashT: 0 };
  }

  setWeapon(id) {
    if (this.currentId === id) return;
    this.currentId = id;
    if (this.current) this.root.remove(this.current.group);
    if (!this.cache[id]) {
      this.cache[id] = id === 'pistol' ? buildPistol(this.materials, this.glowMat)
        : id === 'shotgun' ? buildShotgun(this.materials, this.glowMat)
        : buildRifle(this.materials, this.glowMat);
      this.cache[id].group.visible = true;
      this.cache[id].group.traverse((o) => { o.frustumCulled = false; });
    }
    this.current = this.cache[id];
    this.root.add(this.current.group);
    this.state.reloadT = 0;
  }

  resize(aspect, fov) {
    this.camera.aspect = aspect;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  onFire() {
    this.state.kick = 1;
    this.state.kickSide = (Math.random() - 0.5) * 2;
    this.state.kickRot = 1;
    this.state.flashT = 0.055;
    if (this.current) {
      this.current.flash.visible = true;
      this.current.flash.rotation.z = Math.random() * 6.28;
      const s = 0.8 + Math.random() * 0.6;
      this.current.flash.scale.set(s * 1.25, s * 1.25, 1);
    }
    const d = WEAPONS[this.currentId];
    if (d && d.auto) {
      const b = this.current?.bolt;
      if (b) { b.position.z += 0.035; }
    }
  }

  /** returns current weapon pose parameters for camera recoil coupling */
  update(dt, { velocity, grounded, adsBlend, sprinting, reloadProgress, crouch, lookSpeed = 0, breath = 0 }) {
    if (!this.current) return null;
    const s = this.state;
    const w = this.currentId;
    const isPistol = w === 'pistol';
    // pose targets
    const target = new THREE.Vector3().copy(this.hipPos);
    if (isPistol) target.set(0.12, -0.17, -0.34);
    const adsT = adsBlend;
    const aimTarget = isPistol ? new THREE.Vector3(0, -0.042, -0.3) : new THREE.Vector3(0, -0.082, -0.4);
    target.lerp(aimTarget, adsT);
    // sprint / lowering
    const lower = sprinting ? 0.06 : 0;
    target.y -= lower;
    target.x += sprinting ? 0.06 : 0;
    target.z += sprinting ? 0.03 : 0;

    // movement bob & sway
    const speed = Math.hypot(velocity.x, velocity.z);
    s.bob += dt * speed * 2.2;
    const bobAmt = (1 - adsT * 0.72) * Math.min(1, speed / 4.6);
    target.x += Math.sin(s.bob) * 0.012 * bobAmt;
    target.y += Math.abs(Math.cos(s.bob)) * 0.009 * bobAmt - 0.004 * bobAmt;
    // breathing
    target.y += Math.sin(performance.now() * 0.0016 + breath) * (0.0022 + adsT * 0.0018);
    target.x += Math.cos(performance.now() * 0.0011 + breath) * 0.0016;
    // look sway
    s.sway.x = damp(s.sway.x, clamp(lookSpeed * 0.02, -0.02, 0.02), 6, dt);
    s.sway.y = damp(s.sway.y, clamp(lookSpeed * 0.014, -0.015, 0.015), 6, dt);
    target.x += s.sway.x;
    target.z += s.sway.y;

    // recoil springs
    s.kick = damp(s.kick, 0, 9, dt);
    s.kickSide = damp(s.kickSide, 0, 8, dt);
    s.kickRot = damp(s.kickRot, 0, 10, dt);
    const kickAmt = s.kick * (isPistol ? 0.05 : 0.035);
    target.z += kickAmt;
    target.y += s.kick * (isPistol ? 0.02 : 0.012);
    target.x += s.kickSide * 0.012 * s.kick;

    // reload animation
    let rotZ = 0, rotX = 0, magY = 0, magRot = 0;
    if (reloadProgress >= 0 && reloadProgress <= 1) {
      const t = reloadProgress;
      // dip the weapon, swap mag, charge
      const dip = Math.sin(clamp01(Math.min(t / 0.18, (1 - t) / 0.18))) ;
      rotZ = -0.34 * dip;
      rotX = 0.28 * dip - 0.06;
      target.z += 0.07 * dip;
      target.y -= 0.045 * dip;
      target.x -= 0.03 * dip;
      if (t > 0.18 && t < 0.42) {
        const k = (t - 0.18) / 0.24;
        magY = -0.34 * easeInOut(k);
        magRot = 0.3 * k;
      } else if (t >= 0.42 && t < 0.7) {
        const k = (t - 0.42) / 0.28;
        magY = -0.34 * (1 - easeInOut(k));
        magRot = 0.3 * (1 - k);
      }
      if (this.current.mag) {
        this.current.mag.position.y = basePos(this.current.mag, 'y') + magY;
        this.current.mag.rotation.z = basePos(this.current.mag, 'rz') + magRot;
      }
      // bolt pull at end
      if (t > 0.72 && t < 0.9 && this.current.bolt) {
        this.current.bolt.position.z = 0.05 + 0.05 * Math.sin(((t - 0.72) / 0.18) * Math.PI);
      }
    } else if (this.current.mag) {
      this.current.mag.position.y = basePos(this.current.mag, 'y');
      this.current.mag.rotation.z = basePos(this.current.mag, 'rz');
    }
    // flash fade
    if (s.flashT > 0) {
      s.flashT -= dt;
      this.glowMat.opacity = Math.max(0, s.flashT / 0.055);
      if (s.flashT <= 0 && this.current) this.current.flash.visible = false;
    } else this.glowMat.opacity = 0;

    // apply
    const g = this.current.group;
    g.position.lerp(target, 1 - Math.exp(-24 * dt));
    g.rotation.x = damp(g.rotation.x, rotX + this.hipRot.x * (1 - adsT) + (isPistol ? 0.02 : 0), 14, dt);
    g.rotation.y = damp(g.rotation.y, this.hipRot.y * (1 - adsT) + s.kickSide * 0.02 - adsT * 0.01, 12, dt);
    g.rotation.z = damp(g.rotation.z, rotZ + this.hipRot.z * (1 - adsT), 12, dt);
    g.visible = true;
    // weapon-specific details
    if (this.current.bolt && reloadProgress < 0) {
      this.current.bolt.position.z = damp(this.current.bolt.position.z, 0, 18, dt);
    }
    return target;
  }
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function basePos(obj, key) {
  if (!obj.userData.__base) {
    obj.userData.__base = { y: obj.position.y, rz: obj.rotation.z };
  }
  return obj.userData.__base[key];
}
