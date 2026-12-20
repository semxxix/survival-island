// НОРД·ВЕЙЛ — boot, menus, mission lifecycle, render loop.
import * as THREE from 'three';
import { buildLevel } from './world/level.js';
import { CollisionWorld } from './world/collision.js';
import { Player } from './game/player.js';
import { WeaponRig } from './game/weapons.js';
import { AISystem } from './game/ai.js';
import { FX } from './game/fx.js';
import { HUD } from './ui/hud.js';
import { Director } from './game/director.js';
import { AudioEngine } from './core/audio.js';
import { Input } from './core/input.js';
import { MISSIONS, ENDINGS } from './game/missions.js';
import { clamp, clamp01, damp } from './core/util.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const AUTOPLAY = params.has('auto') || params.has('record');
const QUALITY_OVERRIDE = params.get('quality');
const SHADOWS_OFF = params.get('shadows') === '0';
const RES_SCALE = params.get('res') ? Number(params.get('res')) : 0;
const START_MISSION = clamp(parseInt(params.get('mission') || '1', 10) || 1, 1, 6);

class Game {
  constructor() {
    this.canvas = $('view');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, RES_SCALE || 1.6));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = !SHADOWS_OFF;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.autoClear = false;

    this.camera = new THREE.PerspectiveCamera(78, window.innerWidth / window.innerHeight, 0.06, 420);
    this.camera.rotation.order = 'YXZ';
    this.scene = new THREE.Scene();
    this.rig = new WeaponRig();
    this.audio = new AudioEngine();
    this.input = new Input(this.canvas);
    this.hud = new HUD();
    this.hud.game = this;
    this.fx = new FX(this.scene);
    this.fx.setCamera(this.camera);
    this.player = new Player(this);
    this.ai = new AISystem(this);
    this.director = new Director(this);

    this.state = 'boot';
    this.time = 0;
    this.timeScale = 1;
    this.slowmoT = 0;
    this.slowmoTarget = 1;
    this.paused = false;
    this.mission = null;
    this.missionIndex = 0;
    this.level = null;
    this.world = null;
    this.camRoll = 0;
    this.godMode = false;
    this.fpsSmooth = 60;
    this.frameMs = 16;
    this.perfVisible = false;
    this.settings = {
      sens: 1.0, fov: 78, invert: false, quality: QUALITY_OVERRIDE || 'med', volume: 0.7, subs: true,
    };
    this.progress = this.loadProgress();

    window.addEventListener('resize', () => this.onResize());
    this.bindUI();
    this.hud.setEvidence(0, 6);
    this.buildMenuScene();
  }

  /* ───────────────── boot / menu ───────────────── */
  loadProgress() {
    try { return JSON.parse(localStorage.getItem('northvale.progress') || '{"done":[]}'); } catch { return { done: [] }; }
  }
  saveProgress() { try { localStorage.setItem('northvale.progress', JSON.stringify(this.progress)); } catch { } }

  buildMenuScene() {
    // A slice of the port at night drifts behind the main menu.
    const prev = this.level;
    if (prev) this.scene.remove(prev.group);
    try {
      const menuMission = { ...MISSIONS[0], bounds: { x0: -40, z0: -40, x1: 40, z1: 40 } };
      this.level = buildLevel(menuMission, 'med', this.renderer);
      this.scene = this.level.scene;
      this.scene.add(this.camera);
      this.fx.scene = this.scene;
      this.menuCam = { a: 0 };
      this.state = 'menu';
    } catch (e) {
      console.error('menu level failed', e);
      this.state = 'menu';
    }
    this.refreshMissionList();
    $('loading').classList.add('hidden');
    $('menu').classList.remove('hidden');
    window.__ready = true;
  }

  refreshMissionList() {
    const list = $('missionList');
    list.innerHTML = MISSIONS.map((m, i) => {
      const done = this.progress.done.includes(m.id);
      return `<div class="missionItem" data-mission="${i}">
        <div class="idx">${String(i + 1).padStart(2, '0')}</div>
        <div class="nm">${m.name}<small>${m.place} · ${m.date.split('·')[0]}</small></div>
        <div class="st ${done ? 'done' : ''}">${done ? 'ПРОЙДЕНО' : 'ДОСТУПНО'}</div>
      </div>`;
    }).join('');
    list.querySelectorAll('.missionItem').forEach((el) => {
      el.addEventListener('click', () => {
        this.audio.ui('click');
        this.openBriefing(parseInt(el.dataset.mission, 10));
      });
    });
  }

  openBriefing(index) {
    const m = MISSIONS[index];
    this.missionIndex = index;
    $('briefIndex').textContent = m.code;
    $('briefDate').textContent = m.date;
    $('briefTitle').textContent = m.name;
    $('briefLoc').textContent = `${m.place} · ${m.date}`;
    $('briefText').textContent = m.brief;
    $('briefObj').textContent = m.objectives[0].text;
    $('briefCond').textContent = m.cond;
    $('briefSquad').textContent = m.squad;
    $('menu').classList.add('hidden');
    $('briefing').classList.remove('hidden');
    this.audio.init();
    this.audio.setVolume(this.settings.volume);
  }

  bindUI() {
    const click = (id, fn) => $(id).addEventListener('click', (e) => { this.audio.init(); this.audio.ui('click'); fn(e); });
    click('btnNew', () => this.startMission(0));
    click('btnSelect', () => { this.refreshMissionList(); });
    click('btnSettings', () => { $('menu').classList.add('hidden'); $('settings').classList.remove('hidden'); });
    click('btnSettingsBack', () => { $('settings').classList.add('hidden'); $('menu').classList.remove('hidden'); });
    click('btnDeploy', () => this.startMission(this.missionIndex));
    click('btnBackMenu', () => { $('briefing').classList.add('hidden'); $('menu').classList.remove('hidden'); });
    click('btnResume', () => this.resume());
    click('btnRestart', () => { $('pause').classList.add('hidden'); this.restartMission(true); });
    click('btnQuit', () => { $('pause').classList.add('hidden'); this.toMenu(); });
    click('btnRetry', () => { $('death').classList.add('hidden'); this.restartMission(false); });
    click('btnDeathMenu', () => { $('death').classList.add('hidden'); this.toMenu(); });
    click('btnNextMission', () => {
      $('complete').classList.add('hidden');
      const next = this.missionIndex + 1;
      if (next < MISSIONS.length) this.openBriefing(next);
      else this.toMenu();
    });
    click('btnCompMenu', () => { $('complete').classList.add('hidden'); this.toMenu(); });
    click('btnChoiceHand', () => this.director.chooseEnding('hand'));
    click('btnChoiceKill', () => this.director.chooseEnding('kill'));
    click('btnEpiMenu', () => { $('epilogue').classList.add('hidden'); this.toMenu(); });

    $('optSens').addEventListener('input', (e) => { this.settings.sens = e.target.value / 100; this.input.sensitivity = this.settings.sens; });
    $('optFov').addEventListener('input', (e) => { this.settings.fov = +e.target.value; this.player.baseFov = this.settings.fov; });
    $('optInvert').addEventListener('change', (e) => { this.settings.invert = e.target.checked; this.input.invertY = this.settings.invert; });
    $('optQuality').addEventListener('change', (e) => { this.settings.quality = e.target.value; this.onResize(); });
    $('optVol').addEventListener('input', (e) => { this.settings.volume = e.target.value / 100; this.audio.setVolume(this.settings.volume); });
    $('optSubs').addEventListener('change', (e) => { this.settings.subs = e.target.checked; $('subtitles').style.display = this.settings.subs ? '' : 'none'; });

    this.canvas.addEventListener('click', () => {
      if (this.state === 'play' && !this.input.locked && !AUTOPLAY) this.input.requestLock();
    });
    this.input.onLockChange = (locked) => {
      if (!locked && this.state === 'play' && !AUTOPLAY) this.pause();
    };
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        if (this.state === 'play') this.pause();
        else if (this.state === 'paused') this.resume();
      }
      if (e.code === 'F1') { this.perfVisible = !this.perfVisible; this.hud.showPerf(this.perfVisible ? '…' : null); e.preventDefault(); }
      if (e.code === 'F2') this.skipCinematic();
      if (e.code === 'F3') { this.godMode = !this.godMode; this.hud.toast(this.godMode ? 'GODMODE ON' : 'GODMODE OFF'); }
    });
  }

  onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setPixelRatio(RES_SCALE || Math.min(window.devicePixelRatio || 1, this.settings.quality === 'high' ? 2 : this.settings.quality === 'low' ? 1 : 1.5));
    this.renderer.shadowMap.enabled = !SHADOWS_OFF;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.rig.resize(w / h, this.camera.fov);
  }

  /* ───────────────── mission lifecycle ───────────────── */
  async startMission(index, opts = {}) {
    const m = MISSIONS[index];
    this.missionIndex = index;
    this.mission = m;
    this.audio.init();
    this.audio.setVolume(this.settings.volume);
    this.audio.setMuted(false);
    ['menu', 'briefing', 'pause', 'death', 'complete', 'settings', 'choice', 'epilogue'].forEach((id) => $(id).classList.add('hidden'));
    $('loading').classList.remove('hidden');
    $('loadText').textContent = 'РАЗВЁРТЫВАНИЕ СЕКТОРА…';
    $('loadFill').style.width = '18%';
    await new Promise((r) => setTimeout(r, 60));

    // dispose previous level
    if (this.level) {
      this.scene.remove(this.level.group);
      this.level = null;
    }
    this.scene = new THREE.Scene();
    this.scene.add(this.camera);
    this.fx.scene = this.scene;
    const level = buildLevel(m, this.settings.quality, this.renderer);
    this.level = level;
    this.scene = level.scene;
    this.scene.add(this.camera);
    this.world = new CollisionWorld(level.colliders);
    this.fx.scene = this.scene;
    $('loadFill').style.width = '72%';
    await new Promise((r) => setTimeout(r, 30));

    this.renderer.toneMappingExposure = m.theme.exposure ?? 1;
    this.groundKind = m.theme.ground;
    this.player.baseFov = this.settings.fov;
    this.player.currentFov = this.settings.fov;
    this.camera.fov = this.settings.fov;
    this.camera.updateProjectionMatrix();
    this.rig.resize(this.camera.aspect, this.camera.fov);

    this.director.startMission(m, opts.objective || 0, opts.evidence || 0);
    this.state = 'play';
    this.time = 0;
    this.paused = false;
    this.slowmoT = 0;
    this.timeScale = 1;
    $('loading').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('hud').classList.remove('cine');
    if (!AUTOPLAY) this.input.requestLock();
    $('loadFill').style.width = '100%';
    window.__mission = index + 1;
    this.audio.setLowHealth(false);
    if (this.bot) this.bot.reset();
  }

  restartMission(full = false) {
    const cp = this.director.checkpoint;
    $('hud').classList.remove('hidden');
    if (full) this.startMission(this.missionIndex, { objective: 0, evidence: 0 });
    else this.startMission(this.missionIndex, { objective: cp.index, evidence: cp.evidence });
    this.input.requestLock();
  }

  pause() {
    if (this.state !== 'play') return;
    this.state = 'paused';
    this.paused = true;
    $('pause').classList.remove('hidden');
    $('pauseObj').textContent = this.director.mission?.objectives[this.director.objIndex]?.text || '';
    this.input.releaseLock();
    this.audio.suspend(true);
  }
  resume() {
    $('pause').classList.add('hidden');
    this.state = 'play';
    this.paused = false;
    this.audio.suspend(false);
    if (!AUTOPLAY) this.input.requestLock();
  }

  toMenu() {
    this.state = 'menu';
    this.input.releaseLock();
    this.audio.suspend(false);
    this.audio.stopAmbience();
    this.audio.stopScore();
    $('hud').classList.add('hidden');
    ['pause', 'death', 'complete', 'briefing', 'choice', 'epilogue', 'settings'].forEach((id) => $(id).classList.add('hidden'));
    $('menu').classList.remove('hidden');
    this.setCinematicBars(false);
    this.buildMenuScene();
  }

  onPlayerDeath() {
    if (this.state === 'dead') return;
    this.state = 'dead';
    this.input.releaseLock();
    this.audio.stopScore();
    setTimeout(() => {
      if (this.state === 'dead') $('death').classList.remove('hidden');
    }, 1200);
  }

  onMissionComplete(m, stats) {
    this.state = 'complete';
    this.progress.done = Array.from(new Set([...this.progress.done, m.id]));
    this.saveProgress();
    this.audio.stopScore();
    this.input.releaseLock();
    $('hud').classList.add('hidden');
    $('compIndex').textContent = m.code;
    $('compTitle').textContent = m.name;
    const evTotal = 6;
    const acc = stats.shots ? Math.round((stats.hits / stats.shots) * 100) : 0;
    const mm = Math.floor(stats.time / 60), ss = Math.floor(stats.time % 60);
    $('compStats').innerHTML = `
      <div><small>ВРЕМЯ</small><b>${mm}:${String(ss).padStart(2, '0')}</b></div>
      <div><small>УНИЧТОЖЕНО</small><b>${stats.kills}</b></div>
      <div><small>ТОЧНОСТЬ</small><b>${acc}%</b></div>
      <div><small>УЛИКИ</small><b>${this.director.evidenceCount}/${evTotal}</b></div>`;
    $('compNote').textContent = this.missionIndex === MISSIONS.length - 1
      ? 'Все шесть операций завершены. Дальше — только решение.'
      : 'Записи и документы при вас. Громов пока не знает, насколько близко вы подошли.';
    $('btnNextMission').textContent = this.missionIndex === MISSIONS.length - 1 ? 'ФИНАЛ' : 'СЛЕДУЮЩАЯ ОПЕРАЦИЯ';
    $('complete').classList.remove('hidden');
  }

  showChoiceUI() {
    this.state = 'choice';
    this.audio.suspend(true);
    this.input.releaseLock();
    $('choice').classList.remove('hidden');
  }
  hideChoiceUI() {
    $('choice').classList.add('hidden');
    this.audio.suspend(false);
  }

  showEpilogue(kind) {
    this.state = 'epilogue';
    const e = ENDINGS[kind];
    $('epiTitle').textContent = e.title;
    $('epiBody').innerHTML = `
      ${e.paragraphs.map((p) => `<p>${p}</p>`).join('')}
      <p class="quote">${e.quote}</p>
      <p class="ledger">СОБРАНО УЛИК: ${this.director.evidenceCount} / 6 · РЕШЕНИЕ: ${kind === 'hand' ? 'ПЕРЕДАТЬ КОМАНДОВАНИЮ' : 'РАЗОБРАТЬСЯ ЛИЧНО'}</p>`;
    $('hud').classList.add('hidden');
    this.setCinematicBars(false);
    $('epilogue').classList.remove('hidden');
    this.progress.done = Array.from(new Set([...this.progress.done, 7, 8]));
    this.saveProgress();
  }

  setCinematicBars(on) {
    $('cinebar').classList.toggle('hidden', false);
    $('cinebar').classList.toggle('on', on);
    $('hud').classList.toggle('cine', on);
  }
  slowmo(scale, duration) {
    this.timeScale = scale;
    this.slowmoT = duration;
    this.slowmoTarget = 1;
  }
  flash(amount) {
    const el = $('flash');
    el.style.opacity = amount;
    el.style.transition = 'none';
    requestAnimationFrame(() => {
      el.style.transition = 'opacity .5s ease-out';
      el.style.opacity = 0;
    });
  }
  skipCinematic() {
    if (this.director.cinematic) {
      const c = this.director.cinematic;
      this.director.cinematic = null;
      this.state = 'play';
      this.setCinematicBars(false);
      if (c.onEnd) c.onEnd();
    }
  }
  onStuck(reason) { console.warn('[stuck]', reason); }

  /* ───────────────── loop ───────────────── */
  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    if (this.manual) return;             // driven by the offline recorder frame by frame
    const realDt = Math.max(0.0001, (now - (this._last === undefined ? now : this._last)) / 1000);
    this._last = now;
    const rawDt = Math.min(0.4, realDt);
    if (this.slowmoT > 0) {
      this.slowmoT -= rawDt;
      if (this.slowmoT <= 0) this.timeScale = 1;
    }
    // Sub-step so a slow frame never turns the game into slow motion:
    // real time is preserved, physics stays stable at <= 50 ms steps.
    let remaining = rawDt * this.timeScale;
    if (remaining <= 0.0002) remaining = 0.0002;
    let guard = 0;
    while (remaining > 0.0002 && guard++ < 12) {
      const sdt = Math.min(0.05, remaining);
      this.simulate(sdt);
      remaining -= sdt;
    }
    this.menuRawDt = rawDt;
    this.frameCount = (this.frameCount || 0) + 1;
    this.render();
    this.trackPerf(rawDt);
  }

  /** advances every system by dt (no rendering) */
  simulate(dt) {
    this.time += dt;
    const playing = this.state === 'play' && !this.paused;
    if (playing) {
      this.player.update(dt, this.input);
      this.ai.update(dt);
      this.director.update(dt);
      this.fx.update(dt);
      this.level.update(dt, this.camera);
      this.hud.update(dt, this);
      this.audio.update(dt);
      this.input.endFrame(dt);
    } else if (this.state === 'cine') {
      this.ai.update(dt * 0.6);
      this.director.update(dt);
      this.fx.update(dt);
      this.level.update(dt, this.camera);
      this.hud.update(dt, this);
      this.input.endFrame(dt);
    } else if (this.state === 'menu' || this.state === 'boot') {
      this.menuUpdate(dt);
    } else if (this.state === 'dead' || this.state === 'complete' || this.state === 'epilogue' || this.state === 'choice') {
      this.level?.update(dt, this.camera);
      this.fx.update(dt);
    }
    if (this.bot) this.bot.update(dt);
  }

  /** one fixed simulation step + one render — used by the offline recorder */
  stepOnce(dt) {
    this.time += dt;
    if (this.state === 'play' && !this.paused) {
      this.player.update(dt, this.input);
      this.ai.update(dt);
      this.director.update(dt);
      this.fx.update(dt);
      this.level.update(dt, this.camera);
      this.hud.update(dt, this);
      this.audio.update(dt);
      this.input.endFrame(dt);
    } else if (this.state === 'cine') {
      this.ai.update(dt * 0.6);
      this.director.update(dt);
      this.fx.update(dt);
      this.level.update(dt, this.camera);
      this.hud.update(dt, this);
      this.input.endFrame(dt);
    } else if (this.state === 'menu' || this.state === 'boot') {
      this.menuUpdate(dt);
    } else {
      this.level?.update(dt, this.camera);
      this.fx.update(dt);
    }
    if (this.bot) this.bot.update(dt);
    this.render();
    return { state: this.state, obj: this.director.objIndex };
  }

  menuUpdate(dt) {
    if (!this.level) return;
    if (!this.menuCam) this.menuCam = { a: 0 };
    this.menuCam.a += dt * 0.035;
    const a = this.menuCam.a;
    const cam = this.camera;
    cam.position.set(Math.cos(a) * 34, 9 + Math.sin(a * 0.7) * 2.5, Math.sin(a) * 34 - 6);
    cam.lookAt(0, 3.4, -6);
    cam.fov = 60;
    cam.updateProjectionMatrix();
    this.rig.resize(cam.aspect, 60);
    this.level.update(dt, cam);
    this.fx.update(dt);
  }

  render() {
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    if (this.state === 'play' || this.state === 'paused' || this.state === 'dead') {
      this.renderer.clearDepth();
      this.renderer.render(this.rig.scene, this.rig.camera);
    }
  }

  trackPerf(dt) {
    this.fpsSmooth = damp(this.fpsSmooth, 1 / Math.max(0.0001, dt), 3, dt);
    this.frameMs = damp(this.frameMs, dt * 1000, 3, dt);
    if (this.perfVisible) {
      const info = this.renderer.info.render;
      this.hud.showPerf(
        `FPS ${this.fpsSmooth.toFixed(0)}  ${this.frameMs.toFixed(1)} ms\n` +
        `draw ${info.calls}  tris ${(info.triangles / 1000).toFixed(1)}k\n` +
        `enemies ${this.ai.soldiers.filter((s) => s.team === 'enemy' && s.alive).length}  ` +
        `allies ${this.ai.soldiers.filter((s) => s.team === 'ally' && s.alive).length}\n` +
        `level ${(this.level?.tris / 1000 || 0).toFixed(0)}k tris  state ${this.state}`
      );
    }
  }
}

/* ───────────────── boot ───────────────── */
const game = new Game();
window.__northvale = game;
window.__mission = 0;
requestAnimationFrame((t) => game.loop(t));

// The bot is loaded only when requested so normal play stays lean.
if (params.has('manual')) {
  game.manual = true;
  window.__step = (dt) => game.stepOnce(dt);
}

if (AUTOPLAY) {
  const { startBot } = await import('./tools/autoplay.js');
  game.bot = startBot(game, { mission: START_MISSION, record: params.has('record') });
  window.__auto = true;
}

// allow deep-link mission start for review tooling
if (params.has('quickstart')) {
  setTimeout(() => game.startMission(START_MISSION - 1, {
    objective: Number(params.get('objective') || 0),
    evidence: Number(params.get('evidence') || 0),
  }), 700);
}
