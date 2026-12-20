// Soldiers: shared humanoid rig, cover-based combat AI, wounded states,
// squad-mates that follow, shoot, call out and never block the player.
import * as THREE from 'three';
import { clamp, clamp01, damp, dampAngle, lerp, makeRNG, rayCapsule } from '../core/util.js';

const GEO = {};
function geo(key, make) { if (!GEO[key]) GEO[key] = make(); return GEO[key]; }

const MATS = {
  enemy: {
    body: new THREE.MeshStandardMaterial({ color: 0x5d5e49, roughness: 0.92, emissive: 0x191914, emissiveIntensity: 1 }),
    vest: new THREE.MeshStandardMaterial({ color: 0x6d6043, roughness: 0.85, emissive: 0x161208, emissiveIntensity: 1 }),
    head: new THREE.MeshStandardMaterial({ color: 0x8a6f57, roughness: 0.8 }),
    helmet: new THREE.MeshStandardMaterial({ color: 0x33382f, roughness: 0.62, metalness: 0.2 }),
    gear: new THREE.MeshStandardMaterial({ color: 0x2a2d26, roughness: 0.7 }),
    mark: new THREE.MeshStandardMaterial({ color: 0xb2402c, emissive: 0x7a1a0c, emissiveIntensity: 1.1, roughness: 0.6 }),
    gun: new THREE.MeshStandardMaterial({ color: 0x2a2e30, roughness: 0.5, metalness: 0.6 }),
  },
  ally: {
    body: new THREE.MeshStandardMaterial({ color: 0x4a5a53, roughness: 0.9, emissive: 0x0f1411, emissiveIntensity: 1 }),
    vest: new THREE.MeshStandardMaterial({ color: 0x606a5f, roughness: 0.82, emissive: 0x0d100d, emissiveIntensity: 1 }),
    head: new THREE.MeshStandardMaterial({ color: 0x9a7d63, roughness: 0.8 }),
    helmet: new THREE.MeshStandardMaterial({ color: 0x4a544d, roughness: 0.6, metalness: 0.2 }),
    gear: new THREE.MeshStandardMaterial({ color: 0x272c28, roughness: 0.7 }),
    mark: new THREE.MeshStandardMaterial({ color: 0x5fc8d8, emissive: 0x1e6a75, emissiveIntensity: 1.2, roughness: 0.6 }),
    gun: new THREE.MeshStandardMaterial({ color: 0x2a2e30, roughness: 0.5, metalness: 0.6 }),
  },
};

function meshes(team, isLeader) {
  const M = MATS[team];
  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 0;
  root.add(hips);

  const torso = new THREE.Mesh(geo('torso', () => new THREE.BoxGeometry(0.44, 0.56, 0.25)), M.body);
  torso.position.y = 1.24;
  hips.add(torso);
  const vest = new THREE.Mesh(geo('vest', () => new THREE.BoxGeometry(0.49, 0.4, 0.32)), M.vest);
  vest.position.y = 1.26;
  hips.add(vest);
  // pouches
  for (let i = -1; i <= 1; i++) {
    const p = new THREE.Mesh(geo('pouch', () => new THREE.BoxGeometry(0.11, 0.13, 0.06)), M.gear);
    p.position.set(i * 0.14, 1.18, 0.18);
    hips.add(p);
  }
  const neck = new THREE.Mesh(geo('neck', () => new THREE.BoxGeometry(0.11, 0.09, 0.11)), M.head);
  neck.position.y = 1.55;
  hips.add(neck);
  const head = new THREE.Mesh(geo('head', () => new THREE.BoxGeometry(0.19, 0.21, 0.19)), M.head);
  head.position.y = 1.66;
  hips.add(head);
  const helmet = new THREE.Mesh(geo('helmet', () => new THREE.BoxGeometry(0.24, 0.12, 0.25)), M.helmet);
  helmet.position.y = 1.755;
  hips.add(helmet);
  const brim = new THREE.Mesh(geo('brim', () => new THREE.BoxGeometry(0.25, 0.03, 0.07)), M.helmet);
  brim.position.set(0, 1.7, -0.13);
  hips.add(brim);
  // chest rig: straps, mag pouches and a radio — reads at close range
  const rig = new THREE.Mesh(geo('rig', () => new THREE.BoxGeometry(0.3, 0.2, 0.06)), M.gear);
  rig.position.set(0, 1.24, 0.17);
  hips.add(rig);
  for (const sx of [-1, 1]) {
    const strap = new THREE.Mesh(geo('strap', () => new THREE.BoxGeometry(0.07, 0.42, 0.04)), M.gear);
    strap.position.set(sx * 0.15, 1.36, 0.15);
    strap.rotation.z = sx * 0.08;
    hips.add(strap);
    const pad = new THREE.Mesh(geo('knee', () => new THREE.BoxGeometry(0.15, 0.14, 0.09)), M.gear);
    pad.position.set(sx * 0.12, 0.5, -0.06);
    hips.add(pad);
  }
  const radio = new THREE.Mesh(geo('radio', () => new THREE.BoxGeometry(0.08, 0.13, 0.05)), M.gear);
  radio.position.set(0.19, 1.36, 0.1);
  hips.add(radio);

  // shoulder marker for readability at distance
  const mark = new THREE.Mesh(geo('mark', () => new THREE.BoxGeometry(0.055, 0.16, 0.02)), M.mark);
  mark.position.set(0.245, 1.3, 0.02);
  hips.add(mark);
  if (team === 'enemy') {
    const mark2 = mark.clone();
    mark2.position.x = -0.245;
    hips.add(mark2);
  }
  // backpack for allies
  if (team === 'ally') {
    const pack = new THREE.Mesh(geo('pack', () => new THREE.BoxGeometry(0.34, 0.36, 0.18)), M.gear);
    pack.position.set(0, 1.26, 0.22);
    hips.add(pack);
    if (isLeader) {
      const ant = new THREE.Mesh(geo('ant', () => new THREE.CylinderGeometry(0.008, 0.008, 0.42, 4)), M.gear);
      ant.position.set(0.14, 1.62, 0.24);
      hips.add(ant);
    }
  }

  // legs
  const legs = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.12, 0.92, 0);
    const thigh = new THREE.Mesh(geo('thigh', () => new THREE.BoxGeometry(0.15, 0.42, 0.17)), M.body);
    thigh.position.y = -0.21;
    const shin = new THREE.Mesh(geo('shin', () => new THREE.BoxGeometry(0.13, 0.4, 0.15)), M.body);
    shin.position.y = -0.6;
    const boot = new THREE.Mesh(geo('boot', () => new THREE.BoxGeometry(0.15, 0.12, 0.27)), M.gear);
    boot.position.set(0, -0.86, -0.04);
    pivot.add(thigh, shin, boot);
    hips.add(pivot);
    legs.push(pivot);
  }
  // arms
  const arms = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.27, 1.45, 0);
    const upper = new THREE.Mesh(geo('upper', () => new THREE.BoxGeometry(0.1, 0.32, 0.11)), M.body);
    upper.position.y = -0.16;
    const fore = new THREE.Mesh(geo('fore', () => new THREE.BoxGeometry(0.09, 0.3, 0.1)), M.body);
    fore.position.y = -0.45;
    const glove = new THREE.Mesh(geo('glove', () => new THREE.BoxGeometry(0.09, 0.1, 0.11)), M.gear);
    glove.position.y = -0.62;
    pivot.add(upper, fore, glove);
    hips.add(pivot);
    arms.push(pivot);
  }

  // weapon held in front
  const weapon = new THREE.Group();
  const recv = new THREE.Mesh(geo('recv', () => new THREE.BoxGeometry(0.05, 0.08, 0.34)), M.gun);
  const barrel = new THREE.Mesh(geo('barrel', () => new THREE.CylinderGeometry(0.012, 0.012, 0.36, 6)), M.gun);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = -0.32;
  const stock = new THREE.Mesh(geo('stock', () => new THREE.BoxGeometry(0.04, 0.07, 0.2)), M.gun);
  stock.position.z = 0.26;
  const mag = new THREE.Mesh(geo('mag', () => new THREE.BoxGeometry(0.035, 0.16, 0.06)), M.gun);
  mag.position.set(0, -0.12, 0.02);
  weapon.add(recv, barrel, stock, mag);
  weapon.position.set(0.1, 1.22, -0.3);
  weapon.rotation.x = 0.02;
  hips.add(weapon);

  root.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = true; }
  });
  return { root, hips, legs, arms, weapon, head, mark };
}

let _uid = 0;

export class Soldier {
  constructor(game, opts) {
    this.game = game;
    this.id = ++_uid;
    this.team = opts.team || 'enemy';
    this.name = opts.name || (this.team === 'enemy' ? 'БОЕЦ' : 'СОЮЗНИК');
    this.isLeader = opts.isLeader ?? this.team === 'ally';
    this.pos = new THREE.Vector3(opts.pos.x, 0, opts.pos.z);
    this.spawnPos = this.pos.clone();
    this.yaw = opts.yaw ?? Math.random() * Math.PI * 2;
    this.health = opts.health ?? 100;
    this.maxHealth = this.health;
    this.skill = opts.skill ?? 0.5;
    this.weaponId = opts.weapon || 'rifle';
    this.alive = true;
    this.state = this.team === 'ally' ? 'follow' : opts.patrol ? 'patrol' : 'idle';
    this.wounded = false;
    this.stance = 'stand';
    this.target = null;
    this.seesTarget = false;
    this.lastSeen = new THREE.Vector3();
    this.hasSeenEver = false;
    this.alert = 0;
    this.think = Math.random() * 0.2;
    this.path = null;
    this.pathIdx = 0;
    this.pathTimer = 0;
    this.moveTarget = null;
    this.cover = null;
    this.coverTimer = Math.random() * 2;
    this.coverHold = 0;
    this.reactionT = 0;
    this.fireT = 0;
    this.burst = 0;
    this.burstPause = 0;
    this.reloadT = 0;
    this.reloading = false;
    this.reloadDur = this.weaponId === 'shotgun' ? 3.4 : 2.7;
    this.ammo = this.weaponId === 'shotgun' ? 6 : 30;
    this.magSize = this.ammo;
    this.walkPhase = Math.random() * 6;
    this.speed = 0;
    this.crouchT = 0;
    this.deadT = 0;
    this.woundT = 0;
    this.bloodT = 0;
    this.animT = 0;
    this.barkCd = {};
    this.home = this.pos.clone();
    this.patrolDir = Math.random() * Math.PI * 2;
    this.patrolT = 0;
    this.muzzleT = 0;
    this.suppress = 0;
    this.meleeT = 0;
    this.deathRoll = (Math.random() - 0.5) * 0.8;
    this.scripted = false;
    this.damageTaken = 0;
    this.lastHitDir = new THREE.Vector3();

    const m = meshes(this.team, this.isLeader);
    Object.assign(this, { mesh: m.root, hips: m.hips, legs: m.legs, arms: m.arms, weaponMesh: m.weapon, headMesh: m.head, markMesh: m.mark });
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = this.yaw;
    game.scene.add(this.mesh);
    // readability glint: tiny light-less emissive is enough, plus a faint sprite for allies
  }

  get eyePos() {
    const h = this.stance === 'crouch' ? 1.0 : 1.56;
    return new THREE.Vector3(this.pos.x, this.pos.y + h, this.pos.z);
  }
  get chestPos() {
    const h = this.stance === 'crouch' ? 0.75 : 1.2;
    return new THREE.Vector3(this.pos.x, this.pos.y + h, this.pos.z);
  }
  muzzleWorld() {
    const f = this.forwardVec();
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    return new THREE.Vector3(this.pos.x, this.pos.y + 1.24, this.pos.z)
      .addScaledVector(f, 0.55).addScaledVector(right, 0.12);
  }
  forwardVec() { return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }

  bark(kind, text, who = this.name) {
    if (this.barkCd[kind] && this.game.time < this.barkCd[kind]) return;
    this.barkCd[kind] = this.game.time + 6 + Math.random() * 4;
    this.game.director?.bark(this, kind, text ?? kind, who);
  }

  /* ───────────────────────── damage ───────────────────────── */
  takeDamage(amount, info = {}) {
    if (!this.alive) return;
    if (this.scripted) return;
    if (this.game.godMode && this.team === 'ally') { /* allies still take scripted damage only */ }
    this.damageTaken += amount;
    this.health -= amount;
    this.suppress = Math.min(1.2, this.suppress + 0.4);
    if (info.dir) this.lastHitDir.copy(info.dir);
    if (this.team === 'ally') {
      // allies are never killed by stray fire — they go down to a wound floor
      if (this.health < 28) this.health = 28;
      if (Math.random() < 0.3) this.bark('hit', this.pick(['Ранен!', 'Зацепило!', 'Меня задело!']));
      this.game.director?.onAllyHurt?.(this, amount);
      return;
    }
    const head = !!info.head;
    if (this.health <= 0) {
      if (!head && !this.wounded && Math.random() < 0.5) this.goWounded(info);
      else this.die(info);
      return;
    }
    if (Math.random() < 0.22) this.bark('hit', this.pick(['Контакт!', 'Огонь!', 'Вижу его!']));
  }

  pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  goWounded(info) {
    this.wounded = true;
    this.health = Math.max(12, this.health);
    this.state = 'wounded';
    this.woundT = 16 + Math.random() * 8;
    this.stance = 'prone';
    this.bark('wounded', this.pick(['Помогите! Я ранен!', 'Медик! Медик!', 'Не могу встать…']));
    this.game.director?.onEnemyWounded?.(this);
  }

  die(info = {}) {
    if (!this.alive) return;
    this.alive = false;
    this.state = 'dead';
    this.deadT = 0;
    this.target = null;
    if (this.team === 'enemy') {
      this.game.player.stats.kills++;
      this.game.hud?.killfeed(`${info.head ? 'В ГОЛОВУ' : 'УНИЧТОЖЕН'} · ${this.name}`);
      this.game.director?.onEnemyKilled?.(this, info);
    } else {
      this.game.director?.onAllyDown?.(this);
    }
  }

  scriptedDeath(kind = 'shot') {
    this.alive = false;
    this.scripted = true;
    this.state = 'dead';
    this.deadT = 0;
    if (this.mesh) {
      this.weaponMesh.visible = false;
    }
    this.game.fx.bloodBurst(this.chestPos, new THREE.Vector3(0, 0, 1));
  }

  /* ───────────────────────── main update ───────────────────────── */
  update(dt) {
    if (!this.alive) {
      this.updateDead(dt);
      return;
    }
    if (this.state === 'wounded') {
      this.updateWounded(dt);
      return;
    }
    this.animT += dt;
    this.think -= dt;
    this.pathTimer -= dt;
    this.suppress = Math.max(0, this.suppress - dt * 1.4);
    if (this.reloading) {
      this.reloadT += dt;
      if (this.reloadT >= this.reloadDur) {
        this.reloading = false;
        this.reloadT = 0;
        this.ammo = this.magSize;
      }
    }
    if (this.fireT > 0) this.fireT -= dt;
    if (this.coverTimer > 0) this.coverTimer -= dt;

    if (this.think <= 0) {
      this.think = this.team === 'ally' ? 0.2 : 0.26 + Math.random() * 0.12;
      this.perceive();
      this.decide(dt);
    }
    this.move(dt);
    this.aimAndShoot(dt);
    this.animate(dt);
  }

  /* ───── perception ───── */
  perceive() {
    const g = this.game;
    const eye = this.eyePos;
    const viewRange = this.team === 'ally' ? 62 : 48;
    let best = null, bestScore = Infinity;
    const candidates = [];
    if (this.team === 'enemy') {
      if (g.player.alive) candidates.push({ obj: g.player, pos: g.player.eye, weight: 1 });
      for (const a of g.ai.soldiers) if (a.team === 'ally' && a.alive) candidates.push({ obj: a, pos: a.chestPos, weight: 0.55 });
    } else {
      for (const e of g.ai.soldiers) if (e.team === 'enemy' && e.alive) candidates.push({ obj: e, pos: e.chestPos, weight: 1 });
    }
    for (const c of candidates) {
      const d = eye.distanceTo(c.pos);
      if (d > viewRange) continue;
      const to = c.pos.clone().sub(eye).normalize();
      const fwd = this.forwardVec();
      const dot = to.x * fwd.x + to.y * fwd.y + to.z * fwd.z;
      const inFov = dot > (this.team === 'ally' ? 0.2 : this.alert > 0.1 ? -0.2 : 0.55);
      if (!inFov && this.alert < 0.5) continue;
      // LOS
      if (!g.world.lineOfSight(eye.x, eye.y, eye.z, c.pos.x, c.pos.y, c.pos.z)) continue;
      const score = d * c.weight;
      if (score < bestScore) { bestScore = score; best = c.obj; }
    }
    if (best) {
      if (!this.seesTarget || this.target !== best) {
        if (this.team === 'enemy' && !this.hasSeenEver) {
          this.hasSeenEver = true;
          this.bark('contact', this.pick(['Контакт! Справа!', 'Вижу цель!', 'Вон он! За укрытием!']));
          g.director?.onSpotted?.(this);
        }
      }
      this.target = best;
      this.seesTarget = true;
      this.alert = 1;
      this.lastSeen.copy(best.pos ? best.pos : best.posVector || best.pos);
      if (best === g.player) this.lastSeen.copy(g.player.pos);
      else if (best.pos) this.lastSeen.copy(best.pos);
    } else {
      this.seesTarget = false;
      this.alert = Math.max(0, this.alert - 0.06);
    }
  }

  /* ───── decisions ───── */
  decide(dt = 0.016) {
    const g = this.game;
    if (this.team === 'ally') return this.decideAlly(dt);
    if (this.reloading) return;
    if (this.seesTarget) {
      this.state = 'combat';
      // keep a firing position with LOS; prefer cover
      if (!this.cover || this.coverTimer <= 0 || !this.hasLosFrom(this.cover)) {
        this.coverTimer = 2.2 + Math.random() * 1.6;
        this.cover = this.pickCover(true);
        if (this.cover) {
          const d = Math.hypot(this.cover.x - this.pos.x, this.cover.z - this.pos.z);
          if (d > 2.2) this.setPath(this.cover.x, this.cover.z);
        }
      }
      this.stance = this.cover && this.cover.h < 1.2 ? 'crouch' : 'stand';
    } else if (this.alert > 0.25 || this.hasSeenEver) {
      this.state = 'search';
      const d = Math.hypot(this.lastSeen.x - this.pos.x, this.lastSeen.z - this.pos.z);
      if (d > 4) this.setPath(this.lastSeen.x, this.lastSeen.z);
      else {
        // sweep around last known position
        const a = Math.random() * Math.PI * 2;
        this.setPath(this.lastSeen.x + Math.cos(a) * 4, this.lastSeen.z + Math.sin(a) * 4);
      }
      this.stance = 'stand';
    } else {
      this.state = 'patrol';
      this.patrolT -= 0.26;
      if (this.patrolT <= 0) {
        this.patrolT = 4 + Math.random() * 5;
        const a = Math.random() * Math.PI * 2;
        const r = 4 + Math.random() * 8;
        this.setPath(this.home.x + Math.cos(a) * r, this.home.z + Math.sin(a) * r);
      }
    }
  }

  /** true when this soldier stands in the player's line of sight */
  blockingPlayer() {
    const p = this.game.player;
    const dx = this.pos.x - p.pos.x, dz = this.pos.z - p.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 2.3 || d < 0.01) return false;
    const f = p.forward();
    const dot = (dx / d) * f.x + (dz / d) * f.z;
    return dot > 0.25;
  }

  /** step out of the way: sideways and slightly back from the player */
  clearPlayerLine() {
    const p = this.game.player;
    const f = p.forward();
    const right = new THREE.Vector3(-f.z, 0, f.x).normalize();
    const side = (this.id % 2 === 0) ? 1 : -1;
    const tx = p.pos.x + right.x * side * 2.6 - f.x * 1.4;
    const tz = p.pos.z + right.z * side * 2.6 - f.z * 1.4;
    const nf = this.game.level.nav.nearestFree(tx, tz, 5);
    this.setPath(nf.x, nf.z);
    this.stance = 'stand';
    this.pathTimer = 1.2;
  }

  decideAlly(dt = 0.016) {
    const g = this.game;
    const p = g.player;
    if (!p.alive) { this.stance = 'crouch'; return; }
    // a squad-mate must never occupy the same space as the operator
    if (this.avoidPlayer(dt)) return;
    // never stand in front of the operator's muzzle
    if (this.blockingPlayer() && this.state !== 'wounded') {
      this.clearPlayerLine();
      return;
    }
    if (this.seesTarget) {
      this.state = 'combat';
      // find cover near the player with LOS to the enemy
      if (!this.cover || this.coverTimer <= 0) {
        this.coverTimer = 2.6 + Math.random();
        this.cover = this.pickCover(true, 10);
        if (this.cover) {
          const d = Math.hypot(this.cover.x - p.pos.x, this.cover.z - p.pos.z);
          if (d > 9) this.cover = null;
        }
      }
      if (this.cover) {
        const d = Math.hypot(this.cover.x - this.pos.x, this.cover.z - this.pos.z);
        if (d > 1.6) this.setPath(this.cover.x, this.cover.z);
      } else {
        // hold close to the player
        const off = this.formationOffset();
        const tx = p.pos.x + off.x, tz = p.pos.z + off.z;
        if (Math.hypot(tx - this.pos.x, tz - this.pos.z) > 2.4) this.setPath(tx, tz);
      }
      this.stance = 'stand';
    } else {
      this.state = 'follow';
      const off = this.formationOffset();
      const tx = p.pos.x + off.x, tz = p.pos.z + off.z;
      const d = Math.hypot(tx - this.pos.x, tz - this.pos.z);
      if (d > 2.2) {
        if (this.pathTimer <= 0 || !this.path) this.setPath(tx, tz);
      } else {
        this.path = null;
        this.stance = 'stand';
        // face where the player looks
        this.yaw = dampAngle(this.yaw, p.yaw + (this.name === 'ЛИС' ? 0.25 : -0.3), 3, 0.016);
      }
    }
  }

  avoidPlayer(dt) {
    const p = this.game.player;
    const dx = this.pos.x - p.pos.x, dz = this.pos.z - p.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 1.15 || d < 0.001) return false;
    // pick the side the player is less likely to walk into
    const f = p.forward();
    const right = new THREE.Vector3(-f.z, 0, f.x);
    const sign = (dx * right.x + dz * right.z) >= 0 ? 1 : -1;
    const push = 2.4 * dt;
    const nx = right.x * sign * push + (dx / d) * push;
    const nz = right.z * sign * push + (dz / d) * push;
    const free = this.game.level.nav.nearestFree(this.pos.x + nx * 4, this.pos.z + nz * 4, 3);
    this.pos.x += nx; this.pos.z += nz;
    this.speed = 0;
    this.path = null;
    return true;
  }

  formationOffset() {
    const p = this.game.player;
    const idx = this.game.ai.soldiers.filter((s) => s.team === 'ally').indexOf(this);
    const side = idx % 2 === 0 ? -1 : 1;
    const back = 1.9 + Math.floor(idx / 2) * 1.6;
    const f = p.forward();
    const right = new THREE.Vector3(-f.z, 0, f.x).normalize();
    return { x: -f.x * back + right.x * side * 2.3, z: -f.z * back + right.z * side * 2.3 };
  }

  hasLosFrom(pt) {
    if (!this.target) return false;
    const t = this.target === this.game.player ? this.game.player.eye : (this.target.chestPos || this.target.pos);
    return this.game.world.lineOfSight(pt.x, pt.y + 1.4, pt.z, t.x, t.y, t.z);
  }

  pickCover(wantLos = true, maxRange = 26) {
    const g = this.game;
    const pts = g.level.nav.coverPoints;
    if (!pts || !pts.length) return null;
    const target = this.target === g.player ? g.player.pos : (this.target?.pos || this.lastSeen);
    let best = null, bestScore = -Infinity;
    const samples = Math.min(pts.length, 46);
    for (let i = 0; i < samples; i++) {
      const p = pts[(Math.random() * pts.length) | 0];
      const dSelf = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
      if (dSelf < 1.0 || dSelf > maxRange) continue;
      const dTarget = Math.hypot(p.x - target.x, p.z - target.z);
      if (dTarget < 4.5 || dTarget > 46) continue;
      // don't crowd other soldiers
      let crowd = 0;
      for (const s of g.ai.soldiers) {
        if (s === this || !s.alive) continue;
        const dd = Math.hypot(s.pos.x - p.x, s.pos.z - p.z);
        if (dd < 2.2) crowd += 6;
        else if (dd < 4) crowd += 1.5;
      }
      const los = g.world.lineOfSight(p.x, 1.55, p.z, target.x, target.y + 1.2, target.z);
      let score = -dSelf * 0.9 - dTarget * 0.25 - crowd;
      if (wantLos) score += los ? 3.2 : -1.4;
      else score += los ? -2 : 1.5;
      // prefer sides around the player, spreading the squad
      score += Math.abs(dTarget - 14) * 0.06;
      if (score > bestScore) { bestScore = score; best = p; }
    }
    return best;
  }

  setPath(x, z) {
    const g = this.game;
    if (this.pathTimer > 0.4 && this.path && Math.hypot(this._lastPX - x, this._lastPZ - z) < 2) return;
    this._lastPX = x; this._lastPZ = z;
    const p = g.level.nav.findPath(this.pos.x, this.pos.z, x, z);
    this.path = p;
    this.pathIdx = 0;
    this.pathTimer = 1.0 + Math.random() * 1.2;
    if (!p) this.moveTarget = null;
  }

  /* ───── movement ───── */
  move(dt) {
    const g = this.game;
    let tx = null, tz = null;
    if (this.path && this.path.length) {
      const wp = this.path[this.pathIdx];
      if (!wp) { this.path = null; }
      else {
        tx = wp.x; tz = wp.z;
        if (Math.hypot(tx - this.pos.x, tz - this.pos.z) < 0.55) {
          this.pathIdx++;
          if (this.pathIdx >= this.path.length) this.path = null;
        }
      }
    }
    if (tx == null) { this.speed = damp(this.speed, 0, 10, dt); return; }
    const dx = tx - this.pos.x, dz = tz - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) { this.speed = damp(this.speed, 0, 10, dt); return; }
    const combat = this.state === 'combat';
    const base = this.team === 'ally' ? 4.9 : combat ? 3.5 : 2.3;
    const want = Math.min(base, d * 1.8);
    this.speed = damp(this.speed, want, 6, dt);
    const nx = dx / d, nz = dz / d;
    // face movement direction unless in combat with a target
    const targetYaw = Math.atan2(-nx, -nz);
    if (!(combat && this.seesTarget)) this.yaw = dampAngle(this.yaw, targetYaw, 7, dt);
    const res = g.world.moveCapsule(this.pos, 0.33, this.height || 1.78, nx * this.speed * dt, nz * this.speed * dt, 0.5);
    // vertical follow ground
    const ground = g.world.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.55, 0.3);
    this.pos.y = damp(this.pos.y, ground, 18, dt);
    if (res.hitX || res.hitZ) {
      this.pathTimer = 0;
      this.think = Math.min(this.think, 0.3);
      if (Math.random() < 0.2) this.path = null;
    }
    // soft separation from the player so allies never block doorways
    const p = this.game.player;
    const dp = Math.hypot(this.pos.x - p.pos.x, this.pos.z - p.pos.z);
    if (dp < 1.15 && p.alive) {
      const ax = (this.pos.x - p.pos.x) / (dp || 1), az = (this.pos.z - p.pos.z) / (dp || 1);
      g.world.moveCapsule(this.pos, 0.33, 1.78, ax * 2.4 * dt, az * 2.4 * dt, 0.5);
    }
    this.moveDist = (this.moveDist || 0) + this.speed * dt;
  }

  /* ───── shooting ───── */
  aimAndShoot(dt) {
    if (!this.seesTarget || !this.target) {
      if (this.target && !this.target.alive) this.target = null;
      return;
    }
    const g = this.game;
    const target = this.target;
    if (target.alive === false) { this.target = null; this.seesTarget = false; return; }
    const tp = target === g.player ? g.player.chestPos() : (target.chestPos || target.chestPos);
    if (!tp) return;
    // face target
    const dx = tp.x - this.pos.x, dz = tp.z - this.pos.z;
    const wantYaw = Math.atan2(-dx, -dz);
    this.yaw = dampAngle(this.yaw, wantYaw, this.team === 'ally' ? 9 : 6, dt);

    if (this.reloading) return;
    if (this.fireT > 0) return;
    if (this.ammo <= 0) { this.startReload(); return; }
    // reaction delay before opening fire
    this.reactionT += dt;
    const dist = Math.hypot(dx, dz);
    const needed = (this.team === 'ally' ? 0.16 : 0.5) / Math.max(0.4, this.skill);
    if (this.reactionT < needed) return;
    const los = g.world.lineOfSight(this.eyePos.x, this.eyePos.y, this.eyePos.z, tp.x, tp.y, tp.z);
    if (!los) { this.seesTarget = false; this.reactionT = 0; return; }

    // burst control
    if (this.burst <= 0) {
      this.burstPause -= dt;
      if (this.burstPause > 0) return;
      this.burst = this.weaponId === 'shotgun' ? 1 : 2 + Math.floor(Math.random() * 4);
      this.burstPause = 0;
    }
    this.shoot(tp, dist);
    this.burst--;
    const interval = this.weaponId === 'shotgun' ? 0.85 : 60 / (this.team === 'ally' ? 520 : 430);
    this.fireT = interval * (0.9 + Math.random() * 0.35);
    if (this.burst <= 0) this.burstPause = (this.team === 'ally' ? 0.32 : 0.55) + Math.random() * 0.7 + this.suppress * 0.5;
  }

  shoot(tp, dist) {
    const g = this.game;
    this.ammo--;
    this.muzzleT = 0.05;
    const from = this.muzzleWorld();
    const dir = tp.clone().sub(from).normalize();
    // aim error: skill, movement, suppression, distance
    const spread = (1 - this.skill) * (this.team === 'enemy' ? 0.1 : 0.055) + (this.suppress * 0.05) + (this.speed > 0.5 ? 0.014 : 0) + dist * 0.00045;
    const ang = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * spread;
    const up = new THREE.Vector3(0, 1, 0);
    const rightV = new THREE.Vector3().crossVectors(dir, up).normalize();
    const upV = new THREE.Vector3().crossVectors(rightV, dir).normalize();
    dir.addScaledVector(rightV, Math.cos(ang) * rad).addScaledVector(upV, Math.sin(ang) * rad).normalize();

    const maxD = 90;
    const worldHit = g.world.raycast(from.x, from.y, from.z, dir.x, dir.y, dir.z, maxD, false);
    let hitT = worldHit ? worldHit.t : maxD;
    let hitSomething = worldHit ? 'world' : null;

    if (this.team === 'enemy') {
      // player capsule
      const p = g.player;
      if (p.alive) {
        const t = rayCapsule(from.x, from.y, from.z, dir.x, dir.y, dir.z, p.pos.x, p.pos.z, p.pos.y + 0.25, p.pos.y + 1.68, 0.35);
        if (t != null && t < hitT) {
          hitT = t;
          hitSomething = 'player';
        }
        // near-miss suppression
        if (hitSomething !== 'player') {
          const closest = pointSegmentDist(p.eye, from, from.clone().addScaledVector(dir, Math.min(hitT, maxD)));
          if (closest < 1.6) {
            g.player.shake = Math.min(1.1, g.player.shake + 0.28 * (1 - closest / 1.6));
            if (Math.random() < 0.5) g.audio.whizz(clamp((Math.random() - 0.5) * 1.2, -1, 1));
          }
        }
      }
    } else {
      for (const e of g.ai.soldiers) {
        if (e.team !== 'enemy' || !e.alive) continue;
        const t = rayCapsule(from.x, from.y, from.z, dir.x, dir.y, dir.z, e.pos.x, e.pos.z, e.pos.y + 0.25, e.pos.y + 1.52, 0.35);
        if (t != null && t < hitT) { hitT = t; hitSomething = e; }
      }
    }
    const end = from.clone().addScaledVector(dir, hitT);
    g.fx.tracer(from, end);
    g.fx.muzzle(from, dir);
    if (this.team === 'enemy') g.audio.shot(this.weaponId, { dist: from.distanceTo(g.player.pos), pan: this.panTo() });
    else g.audio.shot(this.weaponId, { dist: from.distanceTo(g.player.pos) * 0.7, pan: this.panTo() });

    if (hitSomething === 'player') {
      const dmg = (this.weaponId === 'shotgun' ? 2.4 : 3.0 + Math.random() * 2.6) * (0.7 + this.skill * 0.6) * (dist > 30 ? 0.8 : 1);
      g.player.damage(dmg, from);
      g.fx.impact(end, new THREE.Vector3(0, 1, 0), 'cloth');
    } else if (hitSomething === 'world') {
      g.fx.impact(end, new THREE.Vector3(worldHit.nx, worldHit.ny, worldHit.nz), worldHit.mat);
    } else if (hitSomething && hitSomething.takeDamage) {
      hitSomething.takeDamage((this.weaponId === 'shotgun' ? 9 : 13) * (0.8 + this.skill * 0.5), { from, source: 'ally' });
      g.fx.bloodBurst(end, dir);
    }
    if (this.ammo <= 0) this.startReload();
    if (this.team === 'enemy' && Math.random() < 0.12) {
      this.bark('reload', this.pick(['Перезаряжаюсь!', 'Прикрой меня!', 'Магазин!']));
    }
  }

  panTo() {
    const p = this.game.player;
    const dx = this.pos.x - p.pos.x, dz = this.pos.z - p.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    const f = p.forward();
    const rightX = -f.z, rightZ = f.x;
    return clamp((dx / d) * rightX + (dz / d) * rightZ, -1, 1) * 0.85;
  }

  startReload() {
    if (this.reloading) return;
    this.reloading = true;
    this.reloadT = 0;
    if (this.team === 'enemy' && Math.random() < 0.5) this.bark('reload', this.pick(['Перезаряжаюсь!', 'Смена магазина!']));
  }

  /* ───── wounded / dead ───── */
  updateWounded(dt) {
    this.animT += dt;
    this.woundT -= dt;
    this.health -= dt * 2.2;
    if (this.health <= 0 || this.woundT <= 0) { this.die({ head: false }); return; }
    // crawl toward cover / away from the player
    if (this.pathTimer <= 0) {
      this.pathTimer = 1.6;
      const away = new THREE.Vector3(this.pos.x - this.game.player.pos.x, 0, this.pos.z - this.game.player.pos.z).normalize();
      const tx = this.pos.x + away.x * 3 + (Math.random() - 0.5) * 3;
      const tz = this.pos.z + away.z * 3 + (Math.random() - 0.5) * 3;
      this.path = this.game.level.nav.findPath(this.pos.x, this.pos.z, tx, tz);
      this.pathIdx = 0;
    }
    if (this.path && this.path.length) {
      const wp = this.path[Math.min(this.pathIdx, this.path.length - 1)];
      const dx = wp.x - this.pos.x, dz = wp.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.5) this.pathIdx++;
      else {
        const s = 0.55;
        this.game.world.moveCapsule(this.pos, 0.33, 0.9, (dx / d) * s * dt, (dz / d) * s * dt, 0.3);
        this.yaw = dampAngle(this.yaw, Math.atan2(-dx / d, -dz / d), 2, dt);
      }
    }
    if (Math.random() < dt * 0.25) this.bark('wounded', this.pick(['Помогите…', 'Я ещё живой…', 'Медик…']));
    this.pos.y = damp(this.pos.y, this.game.world.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.5, 0.3), 10, dt);
    this.animateWounded(dt);
  }

  updateDead(dt) {
    this.deadT += dt;
    const t = Math.min(1, this.deadT / 0.55);
    this.hips.rotation.x = -t * Math.PI * 0.48;
    this.hips.position.y = -t * 0.62 + (this.wounded ? -0.55 : 0);
    this.hips.rotation.z = this.deathRoll * t;
    this.weaponMesh.visible = this.deadT > 0.5 ? false : true;
    if (this.weaponMesh.visible) this.weaponMesh.position.y = lerp(1.22, 0.3, t);
  }

  animateWounded(dt) {
    this.hips.rotation.x = damp(this.hips.rotation.x, -1.32, 6, dt);
    this.hips.position.y = damp(this.hips.position.y, -0.62, 6, dt);
    const crawl = Math.sin(this.animT * 3.2);
    this.arms[0].rotation.x = -0.9 + crawl * 0.4;
    this.arms[1].rotation.x = -0.9 - crawl * 0.4;
    this.legs[0].rotation.x = 0.3 + crawl * 0.12;
    this.legs[1].rotation.x = 0.3 - crawl * 0.12;
    this.weaponMesh.visible = false;
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = this.yaw;
  }

  /* ───── animation ───── */
  animate(dt) {
    const speed = this.speed || 0;
    this.walkPhase += dt * (2.2 + speed * 1.85);
    const amp = Math.min(1, speed / 3.2);
    const s = Math.sin(this.walkPhase * 2);
    const crouchTarget = this.stance === 'crouch' ? 1 : 0;
    this.crouchT = damp(this.crouchT, crouchTarget, 8, dt);

    this.legs[0].rotation.x = s * 0.62 * amp;
    this.legs[1].rotation.x = -s * 0.62 * amp;
    this.hips.position.y = -this.crouchT * 0.42 + Math.abs(Math.cos(this.walkPhase)) * 0.03 * amp;
    this.hips.rotation.x = this.crouchT * 0.22 + amp * 0.06;
    this.hips.rotation.z = 0;

    const aiming = this.seesTarget && this.target;
    if (aiming) {
      this.arms[0].rotation.x = -1.32;
      this.arms[0].rotation.z = 0.12;
      this.arms[1].rotation.x = -1.5;
      this.arms[1].rotation.z = -0.28;
      this.weaponMesh.position.set(0.08, this.crouchT > 0.5 ? 0.98 : 1.18, -0.33);
      this.weaponMesh.rotation.set(0.02, 0.06, 0.02);
    } else {
      this.arms[0].rotation.x = -0.1 - s * 0.25 * amp;
      this.arms[1].rotation.x = -0.1 + s * 0.25 * amp;
      this.arms[0].rotation.z = 0.1;
      this.arms[1].rotation.z = -0.1;
      this.weaponMesh.position.set(0.14, this.crouchT > 0.5 ? 0.96 : 1.14, -0.2);
      this.weaponMesh.rotation.set(-0.35, 0.25, 0);
    }
    // reload animation
    if (this.reloading) {
      const t = this.reloadT / this.reloadDur;
      this.weaponMesh.position.y -= 0.14 * Math.sin(Math.min(1, t * 1.4) * Math.PI);
      this.weaponMesh.rotation.z = 0.35 * Math.sin(Math.min(1, t * 1.2) * Math.PI);
      this.arms[1].rotation.x = -0.7;
    }
    if (this.muzzleT > 0) this.muzzleT -= dt;

    this.mesh.position.lerp(this.pos, 1 - Math.exp(-22 * dt));
    this.mesh.rotation.y = this.yaw;
  }
}

/* ───────────────────────── manager ───────────────────────── */
export class AISystem {
  constructor(game) {
    this.game = game;
    this.soldiers = [];
    this.nextBark = 0;
  }
  reset() {
    for (const s of this.soldiers) { this.game.scene.remove(s.mesh); }
    this.soldiers.length = 0;
  }
  spawn(opts) {
    const s = new Soldier(this.game, opts);
    // never spawn inside geometry
    const nf = this.game.level.nav.nearestFree(s.pos.x, s.pos.z, 10);
    s.pos.x = nf.x; s.pos.z = nf.z;
    s.mesh.position.copy(s.pos);
    this.soldiers.push(s);
    return s;
  }
  spawnGroup({ pos, count, team = 'enemy', skill = 0.5, spread = 5, weapon = 'rifle', names = null }) {
    const out = [];
    for (let i = 0; i < count; i++) {
      const a = (i / Math.max(1, count)) * Math.PI * 2 + Math.random();
      const r = spread * Math.sqrt(Math.random());
      const x = pos.x + Math.cos(a) * r, z = pos.z + Math.sin(a) * r;
      out.push(this.spawn({ team, pos: { x, z }, skill: skill * (0.85 + Math.random() * 0.3), weapon, name: names ? names[i % names.length] : undefined }));
    }
    return out;
  }
  alertNoise(pos, radius) {
    for (const s of this.soldiers) {
      if (s.team !== 'enemy' || !s.alive) continue;
      const d = Math.hypot(s.pos.x - pos.x, s.pos.z - pos.z);
      if (d < radius) {
        s.alert = Math.min(1.4, s.alert + 0.9);
        if (!s.hasSeenEver) {
          s.lastSeen.copy(pos);
          s.hasSeenEver = true;
          s.think = 0;
          s.state = 'search';
          if (Math.random() < 0.35) s.bark('noise', s.pick(['Что это было?', 'Слышал?', 'Там кто-то есть.']));
        }
      }
    }
  }
  enemiesInRadius(pos, r) {
    return this.soldiers.filter((s) => s.team === 'enemy' && s.alive && Math.hypot(s.pos.x - pos.x, s.pos.z - pos.z) < r).length;
  }
  allies() { return this.soldiers.filter((s) => s.team === 'ally'); }
  enemies() { return this.soldiers.filter((s) => s.team === 'enemy' && s.alive); }
  removeDeadAfter(seconds = 9999) {
    for (let i = this.soldiers.length - 1; i >= 0; i--) {
      const s = this.soldiers[i];
      if (!s.alive && s.deadT > seconds) {
        this.game.scene.remove(s.mesh);
        this.soldiers.splice(i, 1);
      }
    }
  }
  update(dt) {
    for (const s of this.soldiers) s.update(dt);
    this.removeDeadAfter(40);
    // combat intensity for the score
    const enemies = this.enemies();
    const near = enemies.filter((s) => s.seesTarget && Math.hypot(s.pos.x - this.game.player.pos.x, s.pos.z - this.game.player.pos.z) < 40).length;
    this.game.audio?.setIntensity(clamp01(near / 3));
  }
}

function pointSegmentDist(p, a, b) {
  const ab = b.clone().sub(a);
  const t = clamp(p.clone().sub(a).dot(ab) / (ab.lengthSq() || 1), 0, 1);
  return p.distanceTo(a.clone().addScaledVector(ab, t));
}
