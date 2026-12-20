// First-person operator controller: weighted aim, recoil, real reload timing,
// capsule collision with step-up, hitscan weapons, grenades, damage & regen.
import * as THREE from 'three';
import { clamp, clamp01, damp, lerp, smoothstep, rayCapsule } from '../core/util.js';
import { WEAPONS } from './weapons.js';

const EYE_STAND = 1.66;
const EYE_CROUCH = 1.1;
const HEIGHT_STAND = 1.8;
const HEIGHT_CROUCH = 1.22;

export class Player {
  constructor(game) {
    this.game = game;
    this.pos = new THREE.Vector3(0, 0, 0);
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.radius = 0.34;
    this.height = HEIGHT_STAND;
    this.crouchT = 0;
    this.health = 100;
    this.maxHealth = 100;
    this.alive = true;
    this.grounded = true;
    this.sprinting = false;
    this.stamina = 1;
    this.adsBlend = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.shake = 0;
    this.shakeT = 0;
    this.landDip = 0;
    this.bobPhase = 0;
    this.bobAmt = 0;
    this.lastDamage = -99;
    this.stepAcc = 0;
    this.baseFov = 78;
    this.currentFov = 78;
    this.flashlightOn = false;
    this.flashlight = null;
    this.weapons = {
      rifle: { id: 'rifle', mag: WEAPONS.rifle.mag, reserve: WEAPONS.rifle.reserve },
      pistol: { id: 'pistol', mag: WEAPONS.pistol.mag, reserve: WEAPONS.pistol.reserve },
    };
    this.order = ['rifle', 'pistol'];
    this.weaponIndex = 0;
    this.reloading = false;
    this.reloadT = 0;
    this.reloadDuration = 3.4;
    this.fireCooldown = 0;
    this.switchT = 0;
    this.spreadBloom = 0;
    this.grenades = 3;
    this.grenadeCooldown = 0;
    this.throwables = [];
    this.aimPoint = new THREE.Vector3();
    this.hitPoint = new THREE.Vector3();
    this.lookSpeed = 0;
    this.breath = Math.random() * 10;
    this.stats = { shots: 0, hits: 0, headshots: 0, kills: 0 };
    this.deathHandled = false;
    this.lastSurface = 'concrete';
    this._tmpV = new THREE.Vector3();
  }

  get weapon() { return this.weapons[this.order[this.weaponIndex]]; }
  get weaponDef() { return WEAPONS[this.weapon.id]; }
  get eye() { return new THREE.Vector3(this.pos.x, this.pos.y + this.height - 0.14, this.pos.z); }
  chestPos() { return new THREE.Vector3(this.pos.x, this.pos.y + this.height * 0.62, this.pos.z); }

  spawn(pos, yaw = 0, { flashlight = false } = {}) {
    this.pos.set(pos.x, 0, pos.z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.health = this.maxHealth;
    this.alive = true;
    this.deathHandled = false;
    this.adsBlend = 0;
    this.reloading = false;
    this.reloadT = 0;
    this.fireCooldown = 0;
    this.grenades = 3;
    this.crouchT = 0;
    this.height = HEIGHT_STAND;
    this.weaponIndex = 0;
    this.weapons.rifle.mag = WEAPONS.rifle.mag;
    this.weapons.rifle.reserve = WEAPONS.rifle.reserve;
    this.weapons.pistol.mag = WEAPONS.pistol.mag;
    this.weapons.pistol.reserve = WEAPONS.pistol.reserve;
    this.flashlightOn = flashlight;
    this.spreadBloom = 0;
    this.game.rig.setWeapon(this.weapon.id);
    if (!this.flashlight) {
      this.flashlight = new THREE.SpotLight(0xfff2dd, 0, 40, 0.62, 0.5, 1.3);
      this.flashlight.castShadow = false;
      this.game.scene.add(this.flashlight);
      this.game.scene.add(this.flashlight.target);
    }
    this.flashlight.intensity = flashlight ? 18 : 0;
  }

  toggleFlashlight() {
    this.flashlightOn = !this.flashlightOn;
    this.flashlight.intensity = this.flashlightOn ? 18 : 0;
    this.game.audio?.click(0.2, 1200);
  }

  /* ───────────────────────── update ───────────────────────── */
  update(dt, input) {
    if (!this.alive) return;
    const g = this.game;
    const world = g.world;
    const def = this.weaponDef;

    // ── look ──
    const look = input.lookDelta();
    const aimFactor = lerp(1, 1 / def.zoom, this.adsBlend);
    this.yaw += look.yaw * aimFactor;
    if (this.yaw > Math.PI) this.yaw -= Math.PI * 2;
    else if (this.yaw < -Math.PI) this.yaw += Math.PI * 2;
    this.pitch = clamp(this.pitch + look.pitch * aimFactor, -1.25, 1.25);
    this.lookSpeed = damp(this.lookSpeed, Math.abs(look.yaw + look.pitch) * 60, 8, dt);

    // ── stance ──
    const wantCrouch = input.down('ControlLeft') || input.down('KeyC');
    this.crouchT = damp(this.crouchT, wantCrouch ? 1 : 0, 9, dt);
    this.height = lerp(HEIGHT_STAND, HEIGHT_CROUCH, this.crouchT);

    // ── movement intent ──
    let fwd = (input.down('KeyW') ? 1 : 0) - (input.down('KeyS') ? 1 : 0);
    let side = (input.down('KeyD') ? 1 : 0) - (input.down('KeyA') ? 1 : 0);
    const moving = fwd !== 0 || side !== 0;
    const wantsSprint = input.down('ShiftLeft') && fwd > 0 && !input.ads && this.crouchT < 0.4 && !this.reloading;
    this.sprinting = wantsSprint && this.stamina > 0.06 && moving;
    if (this.sprinting) this.stamina = Math.max(0, this.stamina - dt * 0.16);
    else this.stamina = Math.min(1, this.stamina + dt * 0.22);

    // ── aiming (weighted) ──
    const wantAds = input.ads && !this.sprinting && this.switchT <= 0 && this.crouchT < 0.9;
    const adsRate = 1 / Math.max(0.08, def.ads);
    this.adsBlend = clamp01(this.adsBlend + (wantAds ? dt * adsRate * 1.05 : -dt * adsRate * 1.7));
    if (this.adsBlend > 0.98) this.adsBlend = 1;

    // ── speeds ──
    const baseSpeed = this.sprinting ? 6.5 : this.crouchT > 0.5 ? 2.2 : 4.35;
    const adsPenalty = lerp(1, 0.58, this.adsBlend);
    const targetSpeed = baseSpeed * adsPenalty;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    // forward is -Z rotated by yaw
    const dirX = -sin * fwd + cos * side;
    const dirZ = -cos * fwd - sin * side;
    const len = Math.hypot(dirX, dirZ) || 1;
    const wishX = (dirX / len) * targetSpeed * (moving ? 1 : 0);
    const wishZ = (dirZ / len) * targetSpeed * (moving ? 1 : 0);
    const accel = this.grounded ? (moving ? 13 : 11) : 2.2;
    this.vel.x = damp(this.vel.x, wishX, accel, dt);
    this.vel.z = damp(this.vel.z, wishZ, accel, dt);

    // ── jump / gravity ──
    if (input.down('Space') && this.grounded && this.crouchT < 0.5) {
      this.vel.y = 4.3;
      this.grounded = false;
    }
    this.vel.y -= 16.5 * dt;

    // ── horizontal collision ──
    const before = this.pos.clone();
    const res = world.moveCapsule(this.pos, this.radius, this.height, this.vel.x * dt, this.vel.z * dt, 0.52);
    if (res.hitX) this.vel.x *= 0.1;
    if (res.hitZ) this.vel.z *= 0.1;

    // ── vertical ──
    this.pos.y += this.vel.y * dt;
    const ground = world.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.6, this.radius * 0.9);
    if (this.pos.y <= ground + 0.001) {
      if (!this.grounded && this.vel.y < -3) {
        this.landDip = Math.min(0.09, -this.vel.y * 0.012);
        this.shake = Math.min(0.5, this.shake + Math.min(0.35, -this.vel.y * 0.04));
        if (this.game.audio) this.game.audio.step(this.surfaceName(), true, 0);
      }
      this.pos.y = ground;
      this.vel.y = 0;
      this.grounded = true;
    } else this.grounded = false;
    // safety net: never fall out of the world
    if (this.pos.y < -2.5) {
      this.pos.y = 0;
      this.vel.y = 0;
      this.grounded = true;
      if (this.game.onStuck) this.game.onStuck('floor-fall');
    }

    // ── footsteps ──
    const speed2d = Math.hypot(this.vel.x, this.vel.z);
    if (this.grounded && speed2d > 0.6) {
      this.stepAcc += speed2d * dt;
      const stride = this.sprinting ? 1.9 : this.crouchT > 0.5 ? 1.6 : 1.45;
      if (this.stepAcc > stride) {
        this.stepAcc = 0;
        this.game.audio?.step(this.surfaceName(), this.sprinting, (Math.random() - 0.5) * 0.1);
        if (this.crouchT < 0.5) this.game.ai?.alertNoise?.(this.pos, this.sprinting ? 18 : 9);
      }
    }
    this.bobPhase += dt * (4.4 + speed2d * 1.3);
    this.bobAmt = damp(this.bobAmt, Math.min(1, speed2d / 5.4), 8, dt);

    // ── weapons ──
    this.updateWeapon(dt, input);
    this.updateGrenades(dt);

    // ── recoil recovery ──
    this.recoilPitch = damp(this.recoilPitch, 0, 7.5, dt);
    this.recoilYaw = damp(this.recoilYaw, 0, 7, dt);
    this.spreadBloom = damp(this.spreadBloom, 0, 4.2, dt);
    this.landDip = damp(this.landDip, 0, 7, dt);
    this.shake = Math.max(0, this.shake - dt * 2.7);
    this.shakeT += dt;

    // ── health regen ──
    if (g.time - this.lastDamage > 6.2 && this.health < this.maxHealth && this.health > 0) {
      this.health = Math.min(this.maxHealth, this.health + dt * 9);
    }
    if (this.health < 34 && this.health > 0) g.audio?.setLowHealth(true);
    else g.audio?.setLowHealth(false);

    // ── flashlight follows view ──
    if (this.flashlight) {
      const e = this.eye;
      this.flashlight.position.copy(e);
      const f = this.forward();
      this.flashlight.target.position.set(e.x + f.x * 12, e.y + f.y * 12, e.z + f.z * 12);
      this.flashlight.target.updateMatrixWorld();
    }
    this.updateCamera(dt);
  }

  surfaceName() {
    const t = this.game.groundKind || 'concrete';
    return t === 'snow' ? 'snow' : t === 'concrete' ? 'concrete' : t === 'metal' ? 'metal' : 'concrete';
  }

  forward() {
    const pitch = this.pitch + this.recoilPitch;
    const yaw = this.yaw + this.recoilYaw;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    return new THREE.Vector3(-Math.sin(yaw) * cp, sp, -Math.cos(yaw) * cp);
  }

  /* ───────────────────── weapon logic ───────────────────── */
  updateWeapon(dt, input) {
    const g = this.game;
    const def = this.weaponDef;
    const w = this.weapon;
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.switchT > 0) this.switchT -= dt;
    if (this.grenadeCooldown > 0) this.grenadeCooldown -= dt;

    // reload
    if (this.reloading) {
      const prev = this.reloadT;
      this.reloadT += dt;
      // audible handling at fixed phases
      const marks = [0.06, 0.34, 0.62, 0.86];
      for (const m of marks) {
        if (prev < m * this.reloadDuration && this.reloadT >= m * this.reloadDuration) {
          g.audio?.reload(m, 1);
        }
      }
      if (this.reloadT >= this.reloadDuration) {
        const need = def.mag - w.mag;
        const take = Math.min(need, w.reserve);
        w.mag += take;
        w.reserve -= take;
        this.reloading = false;
        this.reloadT = 0;
      }
    } else {
      // empty gun + held trigger should reload on its own (nobody should have to tap twice)
      const reloadPressed = input.consume('KeyR') || (this.weapon.mag === 0 && (input.firePressed || input.fire));
      if (reloadPressed && w.mag < def.mag && w.reserve > 0) this.startReload();
    }

    // switch weapons
    if (input.consume('Digit1') && this.weaponIndex !== 0) this.switchWeapon(0);
    if (input.consume('Digit2') && this.weaponIndex !== 1) this.switchWeapon(1);
    if (input.mouse.wheel !== 0 && this.switchT <= 0) this.switchWeapon((this.weaponIndex + 1) % this.order.length);

    // grenade
    if (input.consume('KeyG')) this.throwGrenade();

    // fire
    const canFire = !this.reloading && this.switchT <= 0 && this.grenadeCooldown <= 0 && !this.sprinting && this.fireCooldown <= 0;
    const trigger = def.auto ? input.fire : input.firePressed;
    if (trigger && canFire) {
      if (w.mag > 0) this.fire();
      else if (!this.reloading) {
        if (w.reserve > 0) this.startReload();
        else g.audio?.click(0.25, 900);
      }
    }

    // rig animation
    const prog = this.reloading ? this.reloadT / this.reloadDuration : -1;
    g.rig.update(dt, {
      velocity: this.vel,
      grounded: this.grounded,
      adsBlend: this.adsBlend,
      sprinting: this.sprinting,
      reloadProgress: prog,
      crouch: this.crouchT,
      lookSpeed: this.lookSpeed,
      breath: this.breath,
    });
  }

  startReload() {
    if (this.reloading) return;
    this.reloading = true;
    this.reloadT = 0;
    this.reloadDuration = this.weaponDef.reload;
    this.game.audio?.click(0.2, 1500);
  }

  switchWeapon(index) {
    if (index === this.weaponIndex || this.switchT > 0) return;
    this.weaponIndex = index;
    this.switchT = 0.55;
    this.reloading = false;
    this.adsBlend = 0;
    this.game.rig.setWeapon(this.weapon.id);
    this.game.audio?.click(0.22, 1100);
    setTimeout(() => this.game.audio?.click(0.15, 1900), 140);
    setTimeout(() => this.game.audio?.click(0.26, 1400), 320);
  }

  currentSpread() {
    const def = this.weaponDef;
    const move = Math.min(1, Math.hypot(this.vel.x, this.vel.z) / 6);
    const base = lerp(def.spread, def.adsSpread, this.adsBlend);
    return base * (1 + move * 1.5) * (1 + this.spreadBloom) * (this.crouchT > 0.5 ? 0.75 : 1) * (this.grounded ? 1 : 1.6);
  }

  fire() {
    const g = this.game;
    const def = this.weaponDef;
    const w = this.weapon;
    w.mag--;
    this.fireCooldown = 60 / def.rpm;
    this.stats.shots++;
    this.spreadBloom = Math.min(2.4, this.spreadBloom + (def.id === 'shotgun' ? 0.9 : 0.28));

    // recoil
    const kickMul = lerp(1, 0.55, this.adsBlend) * (this.crouchT > 0.5 ? 0.8 : 1);
    this.recoilPitch += def.recoil * kickMul * (0.8 + Math.random() * 0.4);
    this.recoilYaw += (Math.random() - 0.5) * def.recoilSide * 2 * kickMul;
    this.shake = Math.min(0.4, this.shake + def.recoil * 1.2);

    const eye = this.eye;
    const forward = this.forward();
    // muzzle world position (roughly where the view model muzzle is)
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const muzzle = eye.clone()
      .addScaledVector(forward, 0.62)
      .addScaledVector(right, 0.12 * (1 - this.adsBlend))
      .add(new THREE.Vector3(0, -0.1 + this.adsBlend * 0.06, 0));
    g.fx.muzzle(muzzle, forward);
    g.rig.onFire();
    g.audio.shot(def.id, { own: true });
    g.fx.shell(muzzle, forward, g.camera);

    // hitscan per pellet
    const hits = [];
    for (let p = 0; p < def.pellets; p++) {
      const spread = this.currentSpread();
      const dir = forward.clone();
      if (spread > 0) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * spread;
        const up = new THREE.Vector3(0, 1, 0);
        const rightV = new THREE.Vector3().crossVectors(dir, up).normalize();
        const upV = new THREE.Vector3().crossVectors(rightV, dir).normalize();
        dir.addScaledVector(rightV, Math.cos(a) * r).addScaledVector(upV, Math.sin(a) * r).normalize();
      }
      const hit = this.raycastShot(eye, dir, def.range);
      if (hit) hits.push(hit);
      const end = hit ? new THREE.Vector3(hit.x, hit.y, hit.z) : eye.clone().addScaledVector(dir, def.range);
      g.fx.tracer(muzzle, end);
      if (hit) {
        if (hit.type === 'soldier') {
          hit.soldier.takeDamage(hit.head ? def.dmg * def.headMult : def.dmg, { from: eye, head: hit.head, dir, source: 'player' });
          g.fx.bloodBurst(end, dir);
          g.audio.flesh();
          this.stats.hits++;
          if (hit.head) this.stats.headshots++;
          g.hud.hitmarker(!!hit.head);
          g.director.onPlayerHitSoldier?.(hit.soldier, hit.head);
        } else {
          g.fx.impact(end, new THREE.Vector3(hit.nx, hit.ny, hit.nz), hit.mat);
          g.audio.impact(hit.mat, 0, 0);
          g.ai.alertNoise?.(new THREE.Vector3(end.x, end.y, end.z), 14);
        }
      }
    }
    // noise
    g.ai.alertNoise?.(this.pos, 42);
    g.director.onShotFired?.();
  }

  raycastShot(origin, dir, range) {
    const g = this.game;
    const worldHit = g.world.raycast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, range, false);
    let best = worldHit ? { type: 'world', t: worldHit.t, x: worldHit.x, y: worldHit.y, z: worldHit.z, nx: worldHit.nx, ny: worldHit.ny, nz: worldHit.nz, mat: worldHit.mat } : null;
    for (const s of g.ai.soldiers) {
      if (!s.alive || s.team === 'ally') continue;
      // head sphere
      const hy = s.pos.y + (s.stance === 'crouch' ? 1.05 : 1.68);
      const headHit = raySphere(origin, dir, s.pos.x, hy, s.pos.z, 0.17);
      if (headHit != null && headHit <= range && (!best || headHit < best.t)) {
        best = { type: 'soldier', t: headHit, soldier: s, head: true, x: origin.x + dir.x * headHit, y: origin.y + dir.y * headHit, z: origin.z + dir.z * headHit };
        continue;
      }
      const y0 = s.pos.y + 0.25;
      const y1 = s.pos.y + (s.stance === 'crouch' ? 0.85 : 1.5);
      const bodyT = rayCapsule(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, s.pos.x, s.pos.z, y0, y1, 0.33);
      if (bodyT != null && bodyT <= range && (!best || bodyT < best.t)) {
        best = { type: 'soldier', t: bodyT, soldier: s, head: false, x: origin.x + dir.x * bodyT, y: origin.y + dir.y * bodyT, z: origin.z + dir.z * bodyT };
      }
    }
    return best;
  }

  /* ───────────────────── grenades ───────────────────── */
  throwGrenade() {
    if (this.grenades <= 0 || this.grenadeCooldown > 0) { this.game.audio?.click(0.14, 700); return; }
    this.grenades--;
    this.grenadeCooldown = 0.9;
    const g = this.game;
    const eye = this.eye;
    const f = this.forward();
    const geo = new THREE.SphereGeometry(0.075, 8, 6);
    const mat = new THREE.MeshStandardMaterial({ color: 0x37402e, roughness: 0.7, metalness: 0.3 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(eye).addScaledVector(f, 0.5);
    g.scene.add(mesh);
    this.throwables.push({
      mesh, vel: f.clone().multiplyScalar(15).add(new THREE.Vector3(0, 3.2, 0)),
      fuse: 2.4, spin: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12),
    });
    g.audio?.click(0.22, 1900);
    g.hud?.toast('ГРАНАТА', 0.6);
  }

  updateGrenades(dt) {
    const g = this.game;
    for (let i = this.throwables.length - 1; i >= 0; i--) {
      const gr = this.throwables[i];
      gr.fuse -= dt;
      gr.vel.y -= 17 * dt;
      const prevY = gr.mesh.position.y;
      gr.mesh.position.addScaledVector(gr.vel, dt);
      gr.mesh.rotation.x += gr.spin.x * dt;
      gr.mesh.rotation.y += gr.spin.y * dt;
      // simple bounce off the floor
      if (gr.mesh.position.y < 0.08) {
        gr.mesh.position.y = 0.08;
        gr.vel.y = Math.abs(gr.vel.y) * 0.32;
        gr.vel.x *= 0.6; gr.vel.z *= 0.6;
        if (prevY > 0.2) g.audio?.click(0.1, 800);
      }
      if (gr.fuse <= 0) {
        this.detonate(gr.mesh.position.clone());
        g.scene.remove(gr.mesh);
        gr.mesh.geometry.dispose();
        gr.mesh.material.dispose();
        this.throwables.splice(i, 1);
      }
    }
  }

  detonate(p) {
    const g = this.game;
    g.fx.explosion(p, 1);
    g.audio.explosion(p.distanceTo(this.pos), 0);
    this.addExplosionShake(p, 1);
    // damage soldiers
    for (const s of g.ai.soldiers) {
      if (!s.alive) continue;
      const d = Math.hypot(s.pos.x - p.x, s.pos.y + 1 - p.y, s.pos.z - p.z);
      if (d < 9 && g.world.lineOfSight(p.x, p.y + 0.3, p.z, s.pos.x, s.pos.y + 1, s.pos.z)) {
        const dmg = 130 * (1 - d / 9);
        s.takeDamage(dmg, { from: p, source: 'explosion' });
      }
    }
    // player self damage
    const dp = Math.hypot(this.pos.x - p.x, this.pos.y + 1 - p.y, this.pos.z - p.z);
    if (dp < 7) this.damage(90 * (1 - dp / 7), p, true);
    g.director.onExplosion?.(p);
  }

  addExplosionShake(p, power = 1) {
    const d = p.distanceTo(this.pos);
    this.shake = Math.min(1.6, this.shake + power * 1.6 / (1 + d * 0.14));
    this.recoilPitch += 0.02 * power / (1 + d * 0.2);
  }

  /* ───────────────────── damage ───────────────────── */
  damage(amount, fromPos, ignoreArmor = false) {
    if (!this.alive || this.game.godMode) return;
    // crouch + cover does not reduce damage; skill matters
    this.health -= amount;
    this.lastDamage = this.game.time;
    this.game.hud.damageFlash(clamp01(amount / 45));
    this.shake = Math.min(1.4, this.shake + amount * 0.012);
    this.game.audio.hurt();
    if (fromPos) {
      const dir = Math.atan2(fromPos.x - this.pos.x, fromPos.z - this.pos.z);
      this.game.hud.damageDirection(dir - this.yaw);
    }
    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
      this.game.onPlayerDeath();
    }
  }

  heal(v) { this.health = Math.min(this.maxHealth, this.health + v); }

  /* ───────────────────── camera ───────────────────── */
  updateCamera(dt) {
    const cam = this.game.camera;
    const def = this.weaponDef;
    // fov
    const sprintFov = this.sprinting ? 6 : 0;
    const targetFov = (this.baseFov + sprintFov) / lerp(1, def.zoom, this.adsBlend);
    this.currentFov = damp(this.currentFov, targetFov, 9, dt);
    if (Math.abs(cam.fov - this.currentFov) > 0.01) {
      cam.fov = this.currentFov;
      cam.updateProjectionMatrix();
      this.game.rig.resize(cam.aspect, this.currentFov);
    }

    // bob & shake
    const bobY = Math.sin(this.bobPhase * 2) * 0.024 * this.bobAmt * (1 - this.adsBlend * 0.8);
    const bobX = Math.cos(this.bobPhase) * 0.02 * this.bobAmt * (1 - this.adsBlend * 0.85);
    const shakeAmp = this.shake * (0.012 + this.adsBlend * 0.004);
    const t = this.shakeT * 47;
    const shX = (Math.sin(t * 1.7) + Math.sin(t * 2.9)) * shakeAmp;
    const shY = (Math.cos(t * 2.3) + Math.sin(t * 3.7)) * shakeAmp;
    const landY = -this.landDip;

    const eyeHeight = lerp(EYE_STAND, EYE_CROUCH, this.crouchT);
    const e = this.pos;
    cam.position.set(e.x + bobX * 0.6, e.y + eyeHeight + bobY + landY, e.z);
    cam.rotation.order = 'YXZ';
    cam.rotation.y = this.yaw + this.recoilYaw * 0.8 + shX;
    cam.rotation.x = this.pitch + this.recoilPitch + shY;
    // slight roll from strafe
    const strafe = (this.game.input.down('KeyD') ? 1 : 0) - (this.game.input.down('KeyA') ? 1 : 0);
    this.game.camRoll = damp(this.game.camRoll || 0, strafe * 0.014 * (1 - this.adsBlend), 6, dt);
    cam.rotation.z = this.game.camRoll;
  }

  /** world position of the muzzle (for flashlight-ish particles) */
  muzzleWorld() {
    const eye = this.eye, f = this.forward();
    return eye.clone().addScaledVector(f, 0.7).add(new THREE.Vector3(0, -0.1, 0));
  }

  ammoText() {
    const w = this.weapon, d = this.weaponDef;
    return { mag: w.mag, reserve: w.reserve, name: d.name, mode: d.mode, reloading: this.reloading, reloadPct: this.reloading ? this.reloadT / this.reloadDuration : 0 };
  }
}

function raySphere(origin, dir, cx, cy, cz, r) {
  const ox = origin.x - cx, oy = origin.y - cy, oz = origin.z - cz;
  const b = ox * dir.x + oy * dir.y + oz * dir.z;
  const c = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  let t = -b - sq;
  if (t < 0) t = -b + sq;
  return t >= 0 ? t : null;
}
