// Autoplay bot: plays a mission through the real input pipeline so the
// recorder captures genuine gameplay (movement, ADS, recoil, reloads).
// Contract: startBot(game, { mission, record }) -> { update(dt), reset() }
import * as THREE from 'three';

const SENS_BASE = 0.0022;
const TWO_PI = Math.PI * 2;

function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= TWO_PI;
  while (d < -Math.PI) d += TWO_PI;
  return d;
}

export function startBot(game, opts = {}) {
  const bot = {
    game,
    mission: opts.mission || 1,
    record: !!opts.record,
    ending: opts.ending || 'hand',
    v: null,
    path: null,
    pathIdx: 0,
    repathT: 0,
    goal: null,
    stuckT: 0,
    aimT: 0,
    burstT: 0,
    strafeDir: 1,
    strafeT: 0,
    lastPos: new THREE.Vector3(),
    noProgressT: 0,
    lastGoalDist: 1e9,
    events: [],
    deathT: 0,
    deaths: 0,
    farMoved: 0,
    debug: {},
    update,
    reset,
    snapshot,
    setEnding: (k) => { bot.ending = k; },
  };

  function log(type, data = {}) {
    bot.events.push({ t: +game.time.toFixed(2), type, ...data });
    if (bot.events.length > 400) bot.events.shift();
  }

  function reset() {
    bot.path = null;
    bot.pathIdx = 0;
    bot.repathT = 0;
    bot.stuckT = 0;
    bot.deathT = 0;
    bot.noProgressT = 0;
    bot.lastGoalDist = 1e9;
    game.input.setVirtual(null);
    bot.v = null;
  }

  function ensureVirtual() {
    if (bot.v) return bot.v;
    bot.v = {
      forward: false, back: false, left: false, right: false,
      sprint: false, crouch: false, jump: false,
      fire: false, ads: false, yaw: 0, pitch: 0, lookScale: 1,
    };
    game.input.setVirtual(bot.v);
    return bot.v;
  }

  function clearInputs(v) {
    v.forward = v.back = v.left = v.right = v.sprint = v.crouch = v.jump = false;
    v.fire = false; v.ads = false;
  }

  function lookAt(v, target, dt, rate = 7.5, aim = true) {
    const eye = game.player.eye;
    const dx = target.x - eye.x, dyy = target.y - eye.y, dz = target.z - eye.z;
    const wantYaw = Math.atan2(-dx, -dz);
    const wantPitch = Math.atan2(dyy, Math.max(0.4, Math.hypot(dx, dz)));
    const sens = SENS_BASE * (game.input.sensitivity || 1);
    const zoom = aim ? THREE.MathUtils.lerp(1, 1 / (game.player.weaponDef.zoom || 1), game.player.adsBlend) : 1;
    let dy = angDiff(wantYaw, game.player.yaw) / zoom;
    let dp = (wantPitch - game.player.pitch) / zoom;
    const maxStep = rate * dt;
    dy = THREE.MathUtils.clamp(dy, -maxStep, maxStep);
    dp = THREE.MathUtils.clamp(dp, -maxStep, maxStep);
    v.yaw = -dy / sens;
    v.pitch = -dp / sens;
    return { yawErr: Math.abs(angDiff(wantYaw, game.player.yaw)), pitchErr: Math.abs(wantPitch - game.player.pitch) };
  }

  function visibility(from, to) {
    return game.level.nav.lineClear(from.x, from.z, to.x, to.z, 0.5);
  }

  function pickTarget() {
    const p = game.player.pos;
    let best = null, bestScore = 1e9;
    for (const s of game.ai.soldiers) {
      if (s.team !== 'enemy' || !s.alive) continue;
      const dist = Math.hypot(s.pos.x - p.x, s.pos.z - p.z);
      if (dist > 62) continue;
      if (!visibility(p, s.pos)) continue;
      // prefer what the current objective needs cleared
      const obj = game.director.mission?.objectives[game.director.objIndex];
      let score = dist;
      if (obj?.clearRadius) {
        const do_ = Math.hypot(s.pos.x - obj.at[0], s.pos.z - obj.at[1]);
        if (do_ < obj.clearRadius) score *= 0.55;
      }
      if (s.state === 'wounded') score *= 1.6;
      if (score < bestScore) { bestScore = score; best = s; }
    }
    return best;
  }

  /** nearest enemy we know about, even without line of sight — used to stop the bot stalling */
  function huntTarget() {
    const p = game.player.pos;
    let best = null, bestD = 1e9;
    for (const s of game.ai.soldiers) {
      if (s.team !== 'enemy' || !s.alive) continue;
      if (bot.ignore && bot.ignore[s.id] > game.time) continue;  // unreachable — don't loop forever
      if (s.state === 'wounded' && s.bleedOut !== undefined) continue;
      const d = Math.hypot(s.pos.x - p.x, s.pos.z - p.z);
      if (d < bestD) { bestD = d; best = s; }
    }
    return best;
  }

  function objectiveGoal() {
    const d = game.director;
    const obj = d.mission?.objectives[d.objIndex];
    if (!obj) return null;
    const ev = d.evidenceObj;
    if (ev && !d.evidenceTaken) {
      const pe = game.player.pos;
      const dE = Math.hypot(ev.at.x - pe.x, ev.at.z - pe.z);
      if (dE < 26) return { x: ev.at.x, z: ev.at.z, kind: 'evidence', standoff: 1.6 };
    }
    const nf = game.level.nav.nearestFree(obj.at[0], obj.at[1], 10);
    const hold = obj.type === 'hold';
    const standoff = hold ? Math.max(1.6, (obj.radius || 7) * 0.4) : Math.max(2.2, Math.min(6, (obj.radius || 5) * 0.65));
    return { x: nf.x, z: nf.z, kind: obj.type || 'reach', standoff, area: obj.at, radius: obj.clearRadius || 10, reach: obj.radius || 5 };
  }

  /** nearest cover that breaks line of sight to the threat */
  function findCover(threat) {
    const g = game;
    const pts = g.level.nav.coverPoints;
    if (!pts || !pts.length) return null;
    const p = g.player.pos;
    let best = null, bestScore = 1e9;
    for (const c of pts) {
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d > 16 || d < 2) continue;
      if (threat && g.level.nav.lineClear(c.x, c.z, threat.pos.x, threat.pos.z, 0.5)) continue;
      const score = d + (threat ? Math.abs(Math.hypot(c.x - threat.pos.x, c.z - threat.pos.z) - 14) * 0.4 : 0);
      if (score < bestScore) { bestScore = score; best = c; }
    }
    return best;
  }

  function wanderPoint(center, radius = 7) {
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * radius;
      const x = center.x + Math.cos(a) * r, z = center.z + Math.sin(a) * r;
      if (!game.level.nav.blockedAt(x, z)) return { x, z };
    }
    return game.level.nav.nearestFree(center.x, center.z, 8);
  }

  function followPath(v, goal, dt) {
    const p = game.player.pos;
    const standoff = goal.standoff || 1.4;
    if (Math.hypot(goal.x - p.x, goal.z - p.z) < standoff) {
      // close enough — hold and scan instead of grinding into the geometry
      const sens = SENS_BASE * (game.input.sensitivity || 1);
      const targetYaw = goal.kind === 'hunt' ? game.player.yaw : Math.atan2(-(goal.x - p.x), -(goal.z - p.z));
      const dy = THREE.MathUtils.clamp(angDiff(targetYaw, game.player.yaw), -2 * dt, 2 * dt);
      v.yaw = -dy / sens;
      return 0;
    }
    bot.repathT -= dt;
    const needRepath = !bot.path || bot.repathT <= 0 ||
      !bot.goal || Math.hypot(bot.goal.x - goal.x, bot.goal.z - goal.z) > 3;
    if (needRepath) {
      bot.path = game.level.nav.findPath(p.x, p.z, goal.x, goal.z);
      bot.pathIdx = 0;
      bot.goal = { x: goal.x, z: goal.z };
      bot.repathT = 1.1;
    }
    if (!bot.path || !bot.path.length) {
      // straight line fallback
      bot.path = [{ x: goal.x, z: goal.z }];
      bot.pathIdx = 0;
    }
    let wp = bot.path[Math.min(bot.pathIdx, bot.path.length - 1)];
    let dist = Math.hypot(wp.x - p.x, wp.z - p.z);
    if (dist < 1.5 && bot.pathIdx < bot.path.length - 1) {
      bot.pathIdx++;
      wp = bot.path[bot.pathIdx];
      dist = Math.hypot(wp.x - p.x, wp.z - p.z);
    }
    // steer toward the waypoint
    const targetYaw = Math.atan2(-(wp.x - p.x), -(wp.z - p.z));
    const sens = SENS_BASE * (game.input.sensitivity || 1);
    const maxStep = 8.5 * dt;
    const dy = THREE.MathUtils.clamp(angDiff(targetYaw, game.player.yaw), -maxStep, maxStep);
    v.yaw = -dy / sens;
    v.pitch = 0;
    v.forward = true;
    v.sprint = dist > 12 && game.player.stamina > 0.25 && !game.player.reloading;
    return dist;
  }

  function update(dt) {
    const g = game;
    if (!g || !g.player || !g.level) return;

    // death → restart so a recording keeps going; logged for the defect list
    if (g.state === 'dead') {
      bot.deathT += dt;
      if (bot.deathT > 0.7) {
        bot.deaths++;
        log('death-restart', { pos: [+g.player.pos.x.toFixed(1), +g.player.pos.z.toFixed(1)] });
        bot.deathT = 0;
        g.restartMission();
        reset();
      }
      return;
    }
    if (g.state === 'choice') {
      if (!bot.choiceT) bot.choiceT = g.time;
      if (g.time - bot.choiceT > 3.0) {
        log('choice', { ending: bot.ending });
        g.director.chooseEnding(bot.ending);
        bot.choiceT = 0;
      }
      return;
    }
    if (g.state === 'complete' || g.state === 'epilogue') return;
    if (g.state !== 'play') return;

    const v = ensureVirtual();
    clearInputs(v);
    const player = g.player;

    // fell out of the world / geometry glitch
    if (player.pos.y < -3 || !isFinite(player.pos.x)) {
      log('fell', { pos: [+player.pos.x.toFixed(2), +player.pos.y.toFixed(2), +player.pos.z.toFixed(2)] });
      const nf = g.level.nav.nearestFree(player.pos.x, player.pos.z, 30);
      player.pos.set(nf.x, 0.2, nf.z);
      player.vel.set(0, 0, 0);
    }

    const goal = objectiveGoal();
    const target = pickTarget();
    const ppos = player.pos;

    // pick up evidence when standing next to it
    const d = g.director;
    if (d.evidenceObj && !d.evidenceTaken) {
      const dist = Math.hypot(d.evidenceObj.at.x - ppos.x, d.evidenceObj.at.z - ppos.z);
      if (dist < 2.4) {
        if (!bot.eKeyT || g.time - bot.eKeyT > 0.3) {
          g.input.pressVirtual('KeyE');
          bot.eKeyT = g.time;
        }
        v.crouch = true;
      }
    }

    // wounded → break contact, get behind cover, let the breathing recover
    const hurt = player.health < (bot.retreat ? 86 : 74);
    if (hurt && target) {
      bot.retreat = true;
      if (!bot.cover || game.time > (bot.coverT || 0)) {
        bot.cover = findCover(target);
        bot.coverT = game.time + 4;
      }
      if (bot.cover) {
        const dC = Math.hypot(bot.cover.x - ppos.x, bot.cover.z - ppos.z);
        if (dC > 1.2) {
          followPath(v, { x: bot.cover.x, z: bot.cover.z, standoff: 0.9, kind: 'cover' }, dt);
          v.sprint = true;
        } else {
          v.crouch = true;
          lookAt(v, target.eyePos, dt, 5);
        }
        bot.debug = { obj: g.director.objIndex, hp: Math.round(player.health), target: Math.round(Math.hypot(target.pos.x - ppos.x, target.pos.z - ppos.z)), cover: true, pos: [+ppos.x.toFixed(1), +ppos.z.toFixed(1)] };
        return;
      }
    }
    if (!hurt) bot.cover = null;
    if (player.health >= 86) bot.retreat = false;

    // ── ammunition discipline ──────────────────────────────────────
    const wNow = player.weapon;
    if (!player.reloading && wNow.reserve > 0) {
      const magFull = wNow.mag >= wNow.magSize;
      const lowMag = wNow.mag <= Math.max(1, Math.floor(wNow.magSize * 0.22));
      const targetDist = target ? Math.hypot(target.pos.x - ppos.x, target.pos.z - ppos.z) : 999;
      const safeToReload = !target || targetDist > 16;
      if (!magFull && (wNow.mag === 0 || (lowMag && safeToReload))) {
        if (!bot.rKeyT || g.time - bot.rKeyT > 0.3) { g.input.pressVirtual('KeyR'); bot.rKeyT = g.time; }
      }
    }

    // ── don't stall when the objective is not clear ────────────────
    if (!target && goal && goal.area) {
      const near = g.ai.enemiesInRadius(new THREE.Vector3(goal.area[0], 0, goal.area[1]), goal.radius || 10);
      if (near > 0) bot.huntT = (bot.huntT || 0) + dt;
      else bot.huntT = 0;
    } else if (target) bot.huntT = 0;

    let hunting = null;
    if (!target && bot.huntT > 1.2) {
      hunting = huntTarget();
      if (hunting) {
        if (bot.huntId !== hunting.id) { bot.huntId = hunting.id; bot.huntSince = game.time; }
        else if (game.time - bot.huntSince > 7) {
          // cannot get to this one (roof, sealed room) — drop it and sweep the marker instead
          bot.ignore = bot.ignore || {};
          bot.ignore[hunting.id] = game.time + 30;
          bot.huntId = 0; bot.huntSince = 0; bot.huntT = 0;
          hunting = null;
        }
      }
      if (hunting && Math.hypot(hunting.pos.x - ppos.x, hunting.pos.z - ppos.z) < 1e9) {
        followPath(v, { x: hunting.pos.x, z: hunting.pos.z, standoff: 1.6, kind: 'hunt' }, dt);
        lookAt(v, hunting.eyePos, dt, 4.5, false);
      } else {
        bot.huntT = 0;
      }
    }

    let aiming = false;
    if (target) {
      const dist = Math.hypot(target.pos.x - ppos.x, target.pos.z - ppos.z);
      const eyes = target.eyePos;
      const aimPoint = new THREE.Vector3(eyes.x, eyes.y - (dist > 34 ? 0.45 : 0.22), eyes.z);
      const err = lookAt(v, aimPoint, dt, 8.5, true);
      aiming = true;
      v.ads = dist < 45;
      if (dist < 34) v.forward = false;
      // strafe to the side while shooting so the bot isn't a statue
      bot.strafeT -= dt;
      if (bot.strafeT <= 0) { bot.strafeT = 1.1 + Math.random() * 1.4; bot.strafeDir = -bot.strafeDir; }
      if (dist < 26) { if (bot.strafeDir > 0) v.right = true; else v.left = true; }
      if (dist > 30) v.forward = true;
      // fire when the sights are on target and the mag has rounds
      const w = player.weapon;
      const aligned = err.yawErr < 0.035 && err.pitchErr < 0.05;
      if (!player.reloading && w.mag > 0) {
        bot.burstT -= dt;
        if (bot.burstT <= 0) bot.burstT = 0.55 + Math.random() * 0.5;
        v.fire = aligned && bot.burstT > 0.16;
      }
      // if the rifle is dry, fall back to the pistol
      if (w.mag === 0 && w.reserve === 0 && player.weaponIndex === 0) g.input.pressVirtual('Digit2');
    } else if (goal && !hunting) {
      const distGoal = Math.hypot(goal.x - ppos.x, goal.z - ppos.z);
      if (distGoal < 9 && goal.area) {
        // sweep the objective area instead of staring at a corner
        bot.patrolT = (bot.patrolT || 0) - dt;
        if (!bot.patrol || bot.patrolT <= 0) {
          const wp = wanderPoint({ x: goal.area[0], z: goal.area[1] }, Math.max(1.2, Math.min(5, (goal.reach || 5) * 0.45)));
          bot.patrol = wp;
          bot.patrolT = 2.5 + Math.random() * 2;
          bot.path = game.level.nav.findPath(ppos.x, ppos.z, wp.x, wp.z);
          bot.pathIdx = 0;
          bot.goal = { x: wp.x, z: wp.z };
          bot.repathT = 0.9;
        }
        followPath(v, { x: bot.patrol.x, z: bot.patrol.z, standoff: 1.2, kind: 'patrol' }, dt);
      } else {
        followPath(v, goal, dt);
      }
      if (distGoal < 6) v.sprint = false;
      bot.noProgressT += dt;
      if (bot.noProgressT > 2.6) {
        if (distGoal < bot.lastGoalDist - 0.5) bot.noProgressT = 0;
        bot.lastGoalDist = distGoal;
      }
    }

    // ── keep off the walls (short, hysteretic sidestep; never ping-pong) ──
    bot.wallCd = Math.max(0, (bot.wallCd || 0) - dt);
    bot.wallHold = Math.max(0, (bot.wallHold || 0) - dt);
    if (v.forward && bot.wallHold <= 0 && bot.wallCd <= 0) {
      const fwdX = -Math.sin(player.yaw), fwdZ = -Math.cos(player.yaw);
      const nav = game.level.nav;
      if (nav.blockedAt(ppos.x + fwdX * 0.75, ppos.z + fwdZ * 0.75)) {
        const rx = -fwdZ, rz = fwdX;
        const leftOpen = !nav.blockedAt(ppos.x - rx * 1.1 - fwdZ * 0.2, ppos.z - rz * 1.1 + fwdX * 0.2);
        bot.wallSide = leftOpen ? 'left' : 'right';
        bot.wallHold = 0.55;
        bot.wallCd = 1.1;
      }
    }
    if (bot.wallHold > 0) {
      v.forward = false;
      if (bot.wallSide === 'left') { v.left = true; v.right = false; } else { v.right = true; v.left = false; }
    }

    // ── progress watchdog ────────────────────────────────────────────
    const moved = Math.hypot(ppos.x - bot.lastPos.x, ppos.z - bot.lastPos.z);
    bot.lastPos.set(ppos.x, ppos.y, ppos.z);
    const wantsMove = v.forward || v.back || v.left || v.right;
    if (wantsMove && moved < 0.02) bot.stuckT += dt;
    else bot.stuckT = Math.max(0, bot.stuckT - dt * 2.5);

    if (bot.stuckT > 0.55) {
      // a human backs out and turns instead of grinding into a wall
      v.forward = false; v.left = false; v.right = false;
      v.back = true;
      v.jump = bot.stuckT > 1.2;
      const sens = SENS_BASE * (game.input.sensitivity || 1);
      const spin = (Math.PI * 0.55) / 0.55;
      v.yaw = (spin * dt) / sens;
      v.pitch = 0;
      bot.unstickT = (bot.unstickT || 0) + dt;
      if (bot.unstickT > 2.4) {
        // still pinned: hop to the nearest walkable cell in the direction of the goal
        const g2 = goal || { x: ppos.x, z: ppos.z };
        const wp = wanderPoint({ x: g2.x, z: g2.z }, 9);
        const nf = game.level.nav.nearestFree(wp.x, wp.z, 9);
        log('unstick-teleport', { from: [+ppos.x.toFixed(1), +ppos.z.toFixed(1)], to: [+nf.x.toFixed(1), +nf.z.toFixed(1)] });
        ppos.set(nf.x, 0.15, nf.z);
        player.vel.set(0, 0, 0);
        bot.unstickT = 0;
        bot.stuckT = 0;
        bot.path = null;
        bot.repathT = 0;
      }
    } else {
      bot.unstickT = 0;
    }

    // health recovery behaviour: back off and reload behind cover
    if (player.health < 42 && target) {
      v.forward = false;
      v.back = true;
      v.fire = false;
      v.sprint = true;
      v.ads = false;
    }

    bot.debug = {
      obj: g.director.objIndex,
      objText: g.director.mission?.objectives[g.director.objIndex]?.text,
      hp: Math.round(player.health),
      mag: player.weapon.mag,
      target: target ? Math.round(Math.hypot(target.pos.x - ppos.x, target.pos.z - ppos.z)) : null,
      aiming,
      pos: [+ppos.x.toFixed(1), +ppos.z.toFixed(1)],
      enemies: g.ai.soldiers.filter((s) => s.team === 'enemy' && s.alive).length,
      allies: g.ai.soldiers.filter((s) => s.team === 'ally' && s.alive).length,
      speed: +Math.hypot(player.vel.x, player.vel.z).toFixed(2),
      want: [v.forward, v.back, v.left, v.right, v.sprint, v.crouch, v.ads, v.fire].map(Number).join(''),
      stuck: +bot.stuckT.toFixed(2),
      stamina: +player.stamina.toFixed(2),
      pathLen: bot.path ? bot.path.length : 0,
      pathIdx: bot.pathIdx,
      goal: bot.goal ? [+bot.goal.x.toFixed(1), +bot.goal.z.toFixed(1)] : null,
      yaw: +(player.yaw * 180 / Math.PI).toFixed(1),
      grounded: player.grounded,
    };
  }

  function snapshot() {
    const g = game;
    return {
      state: g.state,
      obj: g.director.objIndex,
      objText: g.director.mission?.objectives[g.director.objIndex]?.text,
      evidence: g.director.evidenceCount,
      health: Math.round(g.player.health),
      kills: g.player.stats.kills,
      deaths: bot.deaths,
      events: bot.events.slice(-40),
      debug: bot.debug,
      tris: Math.round(g.level?.tris || 0),
      calls: g.renderer.info.render.calls,
    };
  }

  return bot;
}
