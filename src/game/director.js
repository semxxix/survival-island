// Mission runtime: objective chain, reinforcements, dialogue, set pieces,
// cinematic camera, the final choice and both endings.
import * as THREE from 'three';
import { clamp, clamp01, damp, easeInOut, easeInOutQuint, lerp } from '../core/util.js';
import { puffTexture } from '../world/textures.js';

export class Director {
  constructor(game) {
    this.game = game;
    this.mission = null;
    this.objIndex = 0;
    this.active = false;
    this.evidenceCount = 0;
    this.evidenceObj = null;
    this.evidenceTaken = false;
    this.dialogueQueue = [];
    this.dialogueTimer = 0;
    this.cinematic = null;
    this.checkpoint = { index: 0, evidence: 0 };
    this.pendingAdvance = 0;
    this.scriptDone = true;
    this.barkCd = 0;
    this.evidenceMarker = null;
    this.missionStart = 0;
    this.spawnedForObj = null;
    this.hintCd = 0;
    this.stats = { kills: 0, shots: 0, hits: 0, headshots: 0, time: 0, evidence: 0 };
    this.finalChoice = null;
    this.linesSeen = new Set();
    this.holdT = 0;
  }

  /* ────────────────────── start / restart ────────────────────── */
  startMission(mission, startObjective = 0, evidenceCount = 0) {
    const g = this.game;
    this.mission = mission;
    this.active = true;
    this.objIndex = startObjective;
    this.evidenceCount = evidenceCount;
    this.evidenceTaken = false;
    this.dialogueQueue = [];
    this.dialogueTimer = 0;
    this.cinematic = null;
    this.pendingAdvance = 0;
    this.scriptDone = true;
    this.missionStart = g.time;
    this.finalChoice = null;
    this.spawnedForObj = null;
    this.checkpoint = { index: startObjective, evidence: evidenceCount };

    g.ai.reset();
    g.fx.reset();
    g.player.spawn(mission.start, mission.start.yaw, { flashlight: mission.theme.ground === 'concrete' && mission.id === 4 });
    g.hud.reset();
    g.hud.setEvidence(this.evidenceCount, 6);

    // squad
    for (const a of mission.allies) {
      const s = g.ai.spawn({ team: 'ally', pos: { x: a.pos[0], z: a.pos[1] }, name: a.name, skill: a.skill, weapon: a.weapon, isLeader: a.name === 'ЛИС' });
      s.yaw = mission.start.yaw;
    }
    // pre-placed enemies for the active objective
    if (startObjective === 0) {
      this.queueDialogue(mission.intro || [], 1.6);
    }
    this.removeEvidence();
    this.activateObjective(startObjective, true);
    g.audio.setAmbience(mission.theme.ground === 'snow' ? 'snow'
      : mission.id === 4 ? 'bunker'
      : mission.id === 5 ? 'factory'
      : mission.id === 6 ? 'base'
      : mission.id === 3 ? 'city' : 'port');
    g.audio.startScore();
    g.audio.setIntensity(0);
  }

  activateObjective(index, instant = false) {
    const m = this.mission;
    const g = this.game;
    if (index >= m.objectives.length) { this.completeMission(); return; }
    this.objIndex = index;
    this.spawnedForObj = null;
    this.holdT = 0;
    this.zoneT = 0;
    this.scriptDone = true;
    const obj = m.objectives[index];
    // guard: an objective marker must never sit inside a crate/container
    if (obj.at && g.level?.nav?.blockedAt?.(obj.at[0], obj.at[1])) {
      const nf = g.level.nav.nearestFree(obj.at[0], obj.at[1], 14);
      console.warn('[objective] point moved out of geometry', obj.id, obj.at, '->', [nf.x, nf.z]);
      obj.at = [nf.x, nf.z];
    }
    this.checkpoint = { index, evidence: this.evidenceCount };
    g.hud.setObjective(obj.text);

    if (obj.type === 'choice') {
      this.showChoice();
      return;
    }
    // spawn defenders
    if (obj.spawns) {
      obj.spawns.forEach((sp, si) => {
        const group = g.ai.spawnGroup({ pos: { x: sp.x, z: sp.z }, count: sp.count, skill: sp.skill, spread: 5.5, team: 'enemy' });
        group.forEach((s) => { s.alert = sp.alert ?? 0.25; });
      });
      this.spawnedForObj = obj.id;
    }
    // evidence
    if (obj.evidence) {
      this.evidenceTaken = false;
      this.spawnEvidence(obj.evidenceAt || obj.at);
    } else {
      this.removeEvidence();
    }
    if (obj.say && !instant) this.queueDialogue(obj.say, 0.8);
    // objective-specific script
    if (obj.id === 'betrayal') this.scheduleBetrayal();
    if (obj.id === 'klesch') this.scheduleKlesch();
    if (obj.id === 'gromov') this.scheduleGromov();
    if (obj.id === 'choice') this.showChoice();
  }

  advance() {
    const m = this.mission;
    const obj = m.objectives[this.objIndex];
    if (obj?.say && this.objIndex > 0 && !obj._said) {
      // lines already queued on activation
    }
    this.activateObjective(this.objIndex + 1);
  }

  /* ────────────────────── dialogue ────────────────────── */
  queueDialogue(lines, delay = 0.6) {
    if (!lines) return;
    for (const l of lines) this.dialogueQueue.push({ line: l, delay });
  }

  bark(soldier, kind, text, who) {
    if (this.game.time < this.barkCd) return;
    this.barkCd = this.game.time + 1.4;
    const enemy = soldier.team === 'enemy';
    this.game.hud.say({ who: who || soldier.name, text, enemy, thin: true }, 2.6);
  }

  updateDialogue(dt) {
    if (!this.dialogueQueue.length) return;
    this.dialogueTimer -= dt;
    if (this.dialogueTimer > 0) return;
    const item = this.dialogueQueue.shift();
    const l = item.line;
    const dur = Math.max(2.8, 1.1 + (l.text?.length || 20) * 0.062);
    this.game.hud.say(l, dur);
    this.dialogueTimer = dur * 0.82 + (item.delay || 0.4);
  }

  /* ────────────────────── evidence ────────────────────── */
  spawnEvidence(at) {
    this.removeEvidence();
    const g = this.game;
    if (g.level?.nav?.blockedAt?.(at[0], at[1])) {
      const nf = g.level.nav.nearestFree(at[0], at[1], 12);
      console.warn('[evidence] moved out of geometry', at, '->', [nf.x, nf.z]);
      at = [nf.x, nf.z];
    }
    const group = new THREE.Group();
    const isDoc = this.mission.evidence.id !== 'vault';
    const mat = new THREE.MeshStandardMaterial({ color: isDoc ? 0xd8cfae : 0x3d4a44, roughness: 0.7, metalness: isDoc ? 0 : 0.5, emissive: 0x2a2410, emissiveIntensity: 0.6 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(isDoc ? 0.32 : 0.26, isDoc ? 0.05 : 0.16, isDoc ? 0.24 : 0.2), mat);
    mesh.position.y = 0.92;
    group.add(mesh);
    const spriteMat = new THREE.SpriteMaterial({ map: puffTexture(), color: 0xffcf6a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.set(1.1, 1.1, 1);
    sprite.position.y = 1.0;
    group.add(sprite);
    // little table/stand so it reads in the world
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 0.7), new THREE.MeshStandardMaterial({ color: 0x4a4b42, roughness: 0.9 }));
    stand.position.y = 0.45;
    group.add(stand);
    group.position.set(at[0], 0, at[1]);
    g.scene.add(group);
    this.evidenceObj = { group, mesh, sprite, at: new THREE.Vector3(at[0], 0, at[1]) };
    this.evidenceMarker = this.evidenceObj.at;
  }

  removeEvidence() {
    if (this.evidenceObj) {
      this.game.scene.remove(this.evidenceObj.group);
      this.evidenceObj = null;
    }
    this.evidenceMarker = null;
  }

  evidencePos() {
    if (!this.evidenceObj || this.evidenceTaken) return null;
    return this.evidenceObj.at;
  }

  collectEvidence() {
    if (!this.evidenceObj || this.evidenceTaken) return;
    const g = this.game;
    this.evidenceTaken = true;
    this.evidenceCount++;
    this.stats.evidence = this.evidenceCount;
    g.hud.setEvidence(this.evidenceCount, 6);
    g.hud.toast('УЛИКА ПОЛУЧЕНА · ' + this.mission.evidence.title, 3.2);
    g.audio.pickup();
    const ev = this.mission.evidence;
    g.hud.say({ who: 'ВОРОН', text: ev.text }, 6.5);
    this.removeEvidence();
    // if the current objective needed the evidence, it can now complete
  }

  /* ────────────────────── update ────────────────────── */
  update(dt) {
    if (!this.active) return;
    const g = this.game;
    this.updateDialogue(dt);
    if (this.cinematic) { this.updateCinematic(dt); return; }
    if (g.state !== 'play') return;
    this.stats.time = g.time - this.missionStart;
    this.stats.kills = g.player.stats.kills;
    this.stats.shots = g.player.stats.shots;
    this.stats.hits = g.player.stats.hits;
    this.stats.headshots = g.player.stats.headshots;

    // rotate evidence pickup
    if (this.evidenceObj) {
      this.evidenceObj.mesh.rotation.y += dt * 1.2;
      this.evidenceObj.mesh.position.y = 0.92 + Math.sin(g.time * 2) * 0.04;
      this.evidenceObj.sprite.material.opacity = 0.4 + Math.sin(g.time * 3) * 0.15;
    }

    const obj = this.mission.objectives[this.objIndex];
    if (!obj) return;

    // interaction prompt
    const dist = Math.hypot(g.player.pos.x - obj.at[0], g.player.pos.z - obj.at[1]);
    let prompt = null;
    if (this.evidenceObj && !this.evidenceTaken) {
      const d = this.evidenceObj.at.distanceTo(new THREE.Vector3(g.player.pos.x, 0, g.player.pos.z));
      if (d < 2.6) prompt = 'ЗАБРАТЬ УЛИКУ';
      if (prompt) {
        g.hud.showPrompt(prompt);
        if (g.input.consume('KeyE') || g.input.pressed('KeyE')) {
          this.collectEvidence();
          g.hud.hidePrompt();
        }
      }
    }
    if (!prompt) {
      if (obj.type === 'reach' && dist < 12 && !this.pendingAdvance) {
        if (!this.isObjectiveReady(obj)) {
          const left = this.enemiesNearObjective(obj);
          if (left > 0) g.hud.showPrompt(`ЗАЧИСТИТЬ · ОСТАЛОСЬ ${left}`);
          else g.hud.showPrompt('ОБЫСКАТЬ ЗОНУ');
        }
      } else g.hud.hidePrompt();
    }

    if (this.pendingAdvance > 0) {
      this.pendingAdvance -= dt;
      if (this.pendingAdvance <= 0) { this.pendingAdvance = 0; this.advance(); }
      return;
    }
    if (obj.type === 'hold') {
      const total = obj.hold || 40;
      const inside = dist < (obj.radius || 7);
      const clear = this.enemiesNearObjective(obj) === 0;
      if (inside && clear) this.holdT += dt;
      else this.holdT = Math.max(0, this.holdT - dt * 0.6);
      if (inside && clear) {
        g.hud.showPrompt(`УДЕРЖИВАТЬ · ${Math.max(0, Math.ceil(total - this.holdT))} С`);
      } else if (inside && !clear) {
        g.hud.showPrompt(`ЗАЧИСТИТЬ · ОСТАЛОСЬ ${this.enemiesNearObjective(obj)}`);
      }
      if (this.holdT >= total) {
        this.holdT = 0;
        g.hud.hidePrompt();
        this.completeObjective(obj);
        return;
      }
    }
    if (obj.clearRadius && dist < Math.max(obj.radius || 6, 12)) this.zoneT += dt;
    else this.zoneT = Math.max(0, this.zoneT - dt * 0.5);

    if (obj.type === 'reach' && dist < obj.radius && this.isObjectiveReady(obj)) {
      this.completeObjective(obj);
    }
    if (obj.type === 'custom' || obj.type === 'choice') {
      if (dist < (obj.radius || 6) && this.scriptDone) {
        // scripts handle their own advance
      }
    }
    // hint if player is lost for a long time
    this.hintCd -= dt;
    if (this.hintCd <= 0 && dist > 55) {
      this.hintCd = 30;
      g.hud.say({ who: 'ЛИС', text: 'Ворон, ты ушёл в сторону. Задача — вон там, по компасу.' }, 4);
    }
  }

  enemiesNearObjective(obj) {
    if (!obj.clearRadius) return 0;
    return this.game.ai.enemiesInRadius(new THREE.Vector3(obj.at[0], 0, obj.at[1]), obj.clearRadius);
  }

  isObjectiveReady(obj) {
    if (obj.evidence && !this.evidenceTaken) return false;
    if (obj.clearRadius) {
      const left = this.enemiesNearObjective(obj);
      if (left === 0) return true;
      // a straggler must never hard-block the campaign: after a long enough sweep
      // of the zone the area counts as secure even if one or two enemies hide
      if (this.zoneT > 30 && left <= 2) {
        if (!this._lenientWarned || this.game.time - this._lenientWarned > 20) {
          this._lenientWarned = this.game.time;
          this.game.hud?.say({ who: 'ЛИС', text: 'Зона чиста настолько, насколько это возможно. Идём дальше.' }, 3.4);
        }
        return true;
      }
      return false;
    }
    return true;
  }

  completeObjective(obj) {
    const g = this.game;
    const next = this.mission.objectives[this.objIndex + 1];
    if (!next) { this.completeMission(); return; }
    if (!next.say) {
      // small transition cue
    }
    g.audio.notify();
    this.spawnedForObj = null;
    this.activateObjective(this.objIndex + 1);
  }

  completeMission() {
    const g = this.game;
    if (!this.active) return;
    this.active = false;
    const m = this.mission;
    g.hud.hidePrompt();
    const outro = m.outro || [];
    if (outro.length) {
      this.queueDialogue(outro, 1.2);
      // give the lines time, then finish
      setTimeout(() => g.onMissionComplete?.(m, this.stats), outro.length * 4200 + 1200);
    } else {
      setTimeout(() => g.onMissionComplete?.(m, this.stats), 600);
    }
    g.audio.setIntensity(0);
  }

  /* ────────────────────── set pieces ────────────────────── */
  scheduleBetrayal() {
    const g = this.game;
    // the "support group" opens fire
    const players = [];
    const around = [
      { x: 22, z: 34 }, { x: 15, z: 30 }, { x: -20, z: 32 }, { x: -26, z: 36 },
      { x: 8, z: 24 }, { x: -8, z: 20 },
    ];
    for (const p of around) {
      const s = g.ai.spawn({ team: 'enemy', pos: p, skill: 0.72, name: 'ПРЕДАТЕЛЬ' });
      s.alert = 1.4;
      players.push(s);
    }
    g.hud.say({ who: 'РАДИО', text: 'Группа «Ворон», приказ: сложить оружие. Отказ приравнивается к измене.', radio: true }, 5);
    g.audio.radio();
    // Baikal is killed in the crossfire
    const baikal = g.ai.soldiers.find((s) => s.name === 'БАЙКАЛ');
    if (baikal) {
      baikal.scriptedDeath();
      g.fx.bloodBurst(baikal.chestPos, new THREE.Vector3(1, 0, 0.4));
      g.hud.say({ who: 'БАЙКАЛ', text: 'Ворон… это не наши… это его люди…' }, 4.2);
    }
    g.hud.say({ who: 'ЛИС', text: 'Байкал! Ворон, снайпер на кране — работаем к воде!' }, 4.5);
    g.flash(0.5);
    g.slowmo(0.55, 1.6);
    g.player.shake = 1.2;
    this.queueDialogue([
      { who: 'ВОРОН', text: 'К катеру! Живо, к воде!' },
      { who: 'РАДИО', text: 'Ворон, ты слышишь меня? Слышишь?', radio: true },
    ], 1.4);
    this.scriptDone = true;
    this.pendingAdvance = 6.2;
  }

  scheduleKlesch() {
    const g = this.game;
    const klesh = g.ai.soldiers.find((s) => s.name === 'КЛЕЩ');
    g.slowmo(0.32, 2.4);
    g.player.shake = 0.7;
    g.flash(0.25);
    if (klesh) {
      klesh.scriptedDeath();
      g.fx.bloodBurst(klesh.chestPos, new THREE.Vector3(0.4, 0, -1));
      g.directorCamKlesh(klesh);
    }
    const lines = this.mission.kleschDeath?.lines || [];
    lines.forEach((l, i) => {
      setTimeout(() => {
        g.hud.say(l, 5.2);
        if (l.who === 'КЛЕЩ') g.audio.flesh();
      }, i * 3400);
    });
    g.ai.alertNoise(g.player.pos, 30);
    this.pendingAdvance = 14.5;
    this.scriptDone = false;
  }

  directorCamKlesh(klesh) {
    // brief lock onto the fallen soldier
    const g = this.game;
    this.playCinematic({
      duration: 3.4,
      letterbox: true,
      lockInput: true,
      keys: [
        { t: 0, pos: [g.player.pos.x, 1.6, g.player.pos.z], look: [klesh.pos.x, 1.0, klesh.pos.z], fov: 70 },
        { t: 0.5, pos: [g.player.pos.x + 0.4, 1.45, g.player.pos.z + 0.3], look: [klesh.pos.x, 0.8, klesh.pos.z], fov: 62 },
        { t: 1, pos: [g.player.pos.x + 0.7, 1.5, g.player.pos.z + 0.5], look: [klesh.pos.x, 0.7, klesh.pos.z], fov: 58 },
      ],
      onEnd: () => { g.hud.setObjective('Уйти по вентиляционной шахте'); },
    });
  }

  scheduleGromov() {
    const g = this.game;
    const scene = this.mission.gromovScene;
    if (!scene) return;
    // Gromov waits at the helipad, on his knees
    const s = g.ai.spawn({ team: 'ally', pos: { x: 0, z: -32 }, name: 'ГРОМОВ', skill: 0, weapon: 'pistol' });
    s.frozen = true;
    s.isLeader = false;
    s.health = 100;
    s.mesh.rotation.y = 0;
    this.gromov = s;
    g.ai.soldiers.forEach((x) => { if (x.team === 'enemy') x.alert = 1; });
    this.queueDialogue(scene.lines, 1.6);
    this.scriptDone = true;
    this.pendingAdvance = 22;
  }

  showChoice() {
    const g = this.game;
    this.active = true;
    this.scriptDone = false;
    g.hud.setObjective('Принять решение');
    g.showChoiceUI();
  }

  chooseEnding(kind) {
    const g = this.game;
    this.finalChoice = kind;
    g.hideChoiceUI();
    if (kind === 'hand') this.playEndingHand();
    else this.playEndingKill();
  }

  playEndingHand() {
    const g = this.game;
    const gr = this.gromov;
    const gx = gr ? gr.pos.x : 0, gz = gr ? gr.pos.z : -32;
    const lines = [
      { who: 'ВОРОН', text: 'Встать. Руки за голову. Ты пойдёшь под трибунал, полковник.' },
      { who: 'ГРОМОВ', text: 'Ты уверен, что трибунал будет?..' },
      { who: 'РАДИО', text: 'Ворон, вертолёт с комиссией на подходе. Держи его до посадки.', radio: true },
      { who: 'ЛИС', text: 'Смотри на него. Не на меня. Я прикрою.' },
    ];
    g.audio.setIntensity(0.15);
    lines.forEach((l, i) => setTimeout(() => { g.hud.say(l, 5.4); if (l.radio) g.audio.radio(); }, 1200 + i * 4200));
    this.playCinematic({
      duration: 19,
      letterbox: true,
      lockInput: true,
      keys: [
        { t: 0, pos: [gx + 4, 2.2, gz + 6], look: [gx, 1.2, gz], fov: 62 },
        { t: 0.4, pos: [gx + 2.6, 1.7, gz + 4], look: [gx, 1.1, gz], fov: 54 },
        { t: 0.7, pos: [gx + 2.2, 1.35, gz + 2.4], look: [gx, 1.0, gz], fov: 50 },
        { t: 1, pos: [gx + 5.5, 3.4, gz + 7], look: [gx, 2.0, gz - 6], fov: 66 },
      ],
      onEnd: () => { this.finishEnding('hand'); },
    });
  }

  playEndingKill() {
    const g = this.game;
    const gr = this.gromov;
    const gx = gr ? gr.pos.x : 0, gz = gr ? gr.pos.z : -32;
    const lines = [
      { who: 'ВОРОН', text: 'Байкал. Клещ. Все, кого ты отправил на смерть.' },
      { who: 'ГРОМОВ', text: 'Алексей, подумай. Без меня этот регион утонет за месяц.' },
      { who: 'ВОРОН', text: 'Уже утонул.' },
    ];
    lines.forEach((l, i) => setTimeout(() => g.hud.say(l, 5), 900 + i * 4200));
    g.audio.setIntensity(0.55);
    setTimeout(() => {
      g.slowmo(0.25, 2.2);
      g.audio.shot('pistol', { own: true });
      g.flash(0.9);
      g.player.shake = 1.4;
      if (gr) {
        gr.alive = false;
        gr.scripted = true;
        gr.state = 'dead';
        gr.deadT = 0;
        g.fx.bloodBurst(gr.chestPos, new THREE.Vector3(0, 0, 1));
      }
      g.hud.say({ who: 'РАДИО', text: 'Ворон! Что ты сделал?! Отвечай! ВОРОН!', radio: true }, 6);
      g.audio.radio();
    }, 13000);
    this.playCinematic({
      duration: 21,
      letterbox: true,
      lockInput: true,
      keys: [
        { t: 0, pos: [gx + 3.4, 1.9, gz + 5.5], look: [gx, 1.3, gz], fov: 58 },
        { t: 0.35, pos: [gx + 1.9, 1.5, gz + 3.2], look: [gx, 1.15, gz], fov: 50 },
        { t: 0.62, pos: [gx + 1.4, 1.45, gz + 2.2], look: [gx, 0.6, gz], fov: 46 },
        { t: 0.8, pos: [gx + 3, 5.5, gz + 6], look: [gx, 0.2, gz], fov: 60 },
        { t: 1, pos: [gx + 1, 9, gz + 9], look: [gx, 6, gz - 10], fov: 70 },
      ],
      onEnd: () => { this.finishEnding('kill'); },
    });
  }

  finishEnding(kind) {
    this.game.audio.setIntensity(0);
    this.game.audio.ambienceVolume(0.25);
    this.game.showEpilogue(kind);
  }

  /* ────────────────────── cinematics ────────────────────── */
  playCinematic({ duration = 5, keys = [], lines = [], onEnd = null, letterbox = true, lockInput = true }) {
    const g = this.game;
    this.cinematic = { t: 0, duration, keys, onEnd, lockInput, letterbox };
    if (letterbox) g.setCinematicBars(true);
    g.state = 'cine';
    g.hud.hidePrompt();
    if (lockInput) g.input.releaseLock();
    this.cineLook = new THREE.Vector3();
  }

  updateCinematic(dt) {
    const c = this.cinematic;
    if (!c) return;
    const g = this.game;
    c.t += dt;
    const u = clamp01(c.t / c.duration);
    const e = easeInOut(u);
    // find key segment
    let a = c.keys[0], b = c.keys[c.keys.length - 1];
    for (let i = 0; i < c.keys.length - 1; i++) {
      if (e >= c.keys[i].t && e <= c.keys[i + 1].t) { a = c.keys[i]; b = c.keys[i + 1]; break; }
    }
    const span = Math.max(0.0001, b.t - a.t);
    const k = easeInOutQuint(clamp01((e - a.t) / span));
    const cam = g.camera;
    cam.position.set(lerp(a.pos[0], b.pos[0], k), lerp(a.pos[1], b.pos[1], k), lerp(a.pos[2], b.pos[2], k));
    this.cineLook.set(lerp(a.look[0], b.look[0], k), lerp(a.look[1], b.look[1], k), lerp(a.look[2], b.look[2], k));
    cam.lookAt(this.cineLook);
    const fov = lerp(a.fov || 60, b.fov || 60, k);
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
      g.rig.resize(cam.aspect, fov);
    }
    // subtle handheld drift
    cam.position.x += Math.sin(c.t * 1.3) * 0.02;
    cam.position.y += Math.sin(c.t * 1.7 + 1) * 0.016;
    if (c.t >= c.duration) {
      this.cinematic = null;
      if (c.letterbox) g.setCinematicBars(false);
      g.state = 'play';
      g.player.updateCamera(0.016);
      if (c.onEnd) c.onEnd();
    }
  }

  /* ────────────────────── hooks ────────────────────── */
  currentObjectivePos() {
    const obj = this.mission?.objectives[this.objIndex];
    if (!obj) return null;
    if (obj.type === 'choice' || obj.id === 'gromov') return { x: obj.at[0], z: obj.at[1] };
    return { x: obj.at[0], z: obj.at[1] };
  }
  onShotFired() { }
  onSpotted(s) { this.game.hud.alert?.(); }
  onEnemyKilled(s, info) {
    this.stats.kills++;
    if (Math.random() < 0.35) {
      const ally = this.game.ai.soldiers.find((a) => a.team === 'ally' && a.alive);
      if (ally) ally.bark('kill', ally.pick(['Цель!', 'Есть!', 'Минус один.']));
    }
  }
  onEnemyWounded(s) {
    this.game.hud.toast('ПРОТИВНИК РАНЕН', 1.6);
  }
  onAllyHurt(s, amount) { }
  onPlayerHitSoldier(s, head) { }
  onExplosion(p) {
    for (const s of this.game.ai.soldiers) {
      if (s.team === 'enemy' && s.alive && s.pos.distanceTo(p) < 14) s.bark('boom', s.pick(['Граната!', 'Разойтись!']));
    }
  }
}
