// Military HUD: compass, objectives, squad status, subtitles, ammo, damage.
import { clamp, clamp01 } from '../core/util.js';

const CARDINALS = { 0: 'С', 45: 'СВ', 90: 'В', 135: 'ЮВ', 180: 'Ю', 225: 'ЮЗ', 270: 'З', 315: 'СЗ' };

export class HUD {
  constructor() {
    const $ = (id) => document.getElementById(id);
    this.el = {
      hud: $('hud'), objText: $('objText'), evCount: $('evCount'), squad: $('squad'),
      hpBar: $('hpBar'), hpGhost: $('hpGhost'), hpNum: $('hpNum'), vitals: $('vitals'), stance: $('stance'),
      wName: $('wName'), wMag: $('wMag'), wRes: $('wRes'), wMode: $('wMode'), weaponPanel: $('weaponPanel'),
      reloadFill: $('reloadFill'), reloadTrack: document.querySelector('.reloadTrack'), slots: $('wSlots'),
      subtitles: $('subtitles'), radioTag: $('radioTag'), toast: $('toast'), killfeed: $('killfeed'),
      compassStrip: $('compassStrip'), compassMarks: $('compassMarks'),
      crosshair: $('crosshair'), hitmarker: $('hitmarker'),
      interact: $('interact'), interactText: $('interactText'),
      damage: $('damage'), flash: $('flash'), alertBar: $('alertBar'), perf: $('perf'), objTitle: $('objTitle'),
    };
    this.hp = 100;
    this.hpDisplay = 100;
    this.subQueue = [];
    this.lines = [];
    this.tickEls = [];
    this.markerEls = [];
    this.killRows = [];
    this.damageTimer = 0;
    this.flashTimer = 0;
    this.toastTimer = 0;
    this.hitTimer = 0;
    this.squadCache = '';
    this.buildCompass();
    this.buildSlots();
    this.markerPool = [];
    for (let i = 0; i < 3; i++) {
      const el = document.createElement('div');
      el.className = 'mk';
      el.style.display = 'none';
      this.el.compassMarks.appendChild(el);
      this.markerPool.push(el);
    }
  }

  buildCompass() {
    for (let a = 0; a < 360; a += 15) {
      const el = document.createElement('div');
      el.className = 'tick' + (CARDINALS[a] ? ' card' : '');
      if (CARDINALS[a]) el.textContent = CARDINALS[a];
      else el.textContent = '.';
      el.style.display = 'none';
      this.el.compassStrip.appendChild(el);
      this.tickEls.push({ a, el });
    }
  }

  buildSlots() {
    this.el.slots.innerHTML = '<span class="slot active" data-slot="0">1</span><span class="slot" data-slot="1">2</span><span class="slot" data-slot="2">G</span>';
  }

  reset() {
    this.el.subtitles.innerHTML = '';
    this.lines.length = 0;
    this.subQueue.length = 0;
    this.el.killfeed.innerHTML = '';
    this.el.objText.textContent = '—';
    this.el.evCount.textContent = '0/6';
    this.el.squad.innerHTML = '';
    this.squadCache = '';
    this.el.damage.style.opacity = 0;
    this.el.perf.classList.add('hidden');
    this.el.interact.classList.add('hidden');
    this.el.alertBar.classList.remove('on');
  }

  setObjective(text, label = 'ЗАДАЧА') {
    this.el.objTitle.textContent = label;
    this.el.objText.textContent = text;
  }
  setEvidence(n, total = 6) {
    this.el.evCount.textContent = `${n}/${total}`;
  }

  setSquad(list) {
    const key = list.map((s) => `${s.name}:${Math.round(s.health)}:${s.alive}:${s.down}`).join('|');
    if (key === this.squadCache) return;
    this.squadCache = key;
    this.el.squad.innerHTML = list.map((s) => `
      <div class="squadRow ${s.alive ? '' : 'down'}">
        <span class="nm">${s.name}</span>
        <span class="bar"><i style="width:${clamp(s.health, 0, 100)}%"></i></span>
        <span class="tag">${s.alive ? 'В СЕТИ' : '200'}</span>
      </div>`).join('');
  }

  say(line, duration = 4.2) {
    if (!line?.text) return;
    if (line.radio) {
      this.el.radioTag.classList.remove('hidden');
      clearTimeout(this._radioT);
      this._radioT = setTimeout(() => this.el.radioTag.classList.add('hidden'), 1600);
    }
    const el = document.createElement('div');
    el.className = 'subLine' + (line.radio ? ' radio' : '') + (line.enemy ? ' enemy' : '') + (line.thin ? ' thin' : '');
    el.innerHTML = `<span class="who">${line.who || ''}</span>${line.text}`;
    this.el.subtitles.appendChild(el);
    while (this.el.subtitles.children.length > 3) this.el.subtitles.removeChild(this.el.subtitles.firstChild);
    setTimeout(() => {
      el.style.transition = 'opacity .35s';
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 380);
    }, duration * 1000);
    if (line.radio) this.game?.audio?.radio();
  }

  toast(text, duration = 2.2) {
    this.el.toast.textContent = text;
    this.el.toast.classList.add('on');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => this.el.toast.classList.remove('on'), duration * 1000);
  }

  hitmarker(head = false) {
    const el = this.el.hitmarker;
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
    el.classList.toggle('kill', head);
    this.hitTimer = 0.2;
  }

  killfeed(text) {
    const row = document.createElement('div');
    row.className = 'row';
    row.textContent = text;
    this.el.killfeed.appendChild(row);
    setTimeout(() => row.remove(), 3200);
    while (this.el.killfeed.children.length > 4) this.el.killfeed.firstChild.remove();
  }

  damageFlash(amount) {
    this.damageTimer = Math.max(this.damageTimer, 0.5 + amount);
    this.el.damage.style.opacity = clamp01(0.35 + amount * 0.9);
  }

  damageDirection(angle) {
    // subtle directional tick via the damage overlay rotation
    this.el.damage.style.transform = `rotate(${angle}rad)`;
  }

  showPrompt(text) {
    this.el.interactText.textContent = text;
    this.el.interact.classList.remove('hidden');
  }
  hidePrompt() { this.el.interact.classList.add('hidden'); }

  showPerf(v) {
    if (!v) { this.el.perf.classList.add('hidden'); return; }
    this.el.perf.classList.remove('hidden');
    this.el.perf.textContent = v;
  }

  update(dt, game) {
    const p = game.player;
    // vitals
    this.hp = p.health;
    this.hpDisplay += (this.hp - this.hpDisplay) * Math.min(1, dt * 9);
    this.el.hpBar.style.width = clamp01(this.hpDisplay / p.maxHealth) * 100 + '%';
    this.el.hpGhost.style.width = clamp01(this.hpDisplay / p.maxHealth) * 100 + '%';
    this.el.hpNum.textContent = Math.max(0, Math.round(this.hpDisplay));
    this.el.vitals.classList.toggle('low', this.hp < 35);
    this.el.stance.textContent = p.sprinting ? 'БЕГ' : p.crouchT > 0.5 ? 'НИЗКО' : 'СТОЯ';

    // weapon
    const a = p.ammoText();
    this.el.wName.textContent = a.name;
    this.el.wMag.textContent = a.mag;
    this.el.wRes.textContent = a.reserve;
    this.el.wMode.textContent = a.mode;
    this.el.weaponPanel.classList.toggle('empty', a.mag === 0);
    if (a.reloading) {
      this.el.reloadTrack.classList.add('on');
      this.el.reloadFill.style.width = (a.reloadPct * 100).toFixed(1) + '%';
    } else this.el.reloadTrack.classList.remove('on');
    const slots = this.el.slots.children;
    for (let i = 0; i < slots.length; i++) {
      if (i < 2) slots[i].classList.toggle('active', i === p.weaponIndex);
      else slots[i].classList.toggle('active', p.grenadeCooldown > 0);
    }

    // crosshair spread follows bloom + movement
    const spread = p.currentSpread ? p.currentSpread() : 0;
    const px = clamp(spread * 2600, 3, 40);
    const ch = this.el.crosshair.children;
    ch[0].style.transform = `translateY(${-px}px)`;
    ch[1].style.transform = `translateY(${px}px)`;
    ch[2].style.transform = `translateX(${-px}px)`;
    ch[3].style.transform = `translateX(${px}px)`;
    this.el.crosshair.classList.toggle('ads', p.adsBlend > 0.6);

    // compass
    const heading = ((-p.yaw * 180 / Math.PI) % 360 + 360) % 360;
    for (const t of this.tickEls) {
      let d = ((t.a - heading + 540) % 360) - 180;
      if (Math.abs(d) > 52) { t.el.style.display = 'none'; continue; }
      t.el.style.display = 'block';
      t.el.style.left = 50 + (d / 52) * 50 + '%';
    }
    // objective + evidence markers
    let mi = 0;
    const marks = [];
    const obj = game.director?.currentObjectivePos?.();
    if (obj) marks.push({ pos: obj, cls: 'obj' });
    const ev = game.director?.evidencePos?.();
    if (ev) marks.push({ pos: ev, cls: 'ev' });
    for (const m of marks) {
      const dx = m.pos.x - p.pos.x, dz = m.pos.z - p.pos.z;
      const bearing = ((Math.atan2(-dx, -dz) * 180 / Math.PI) % 360 + 360) % 360;
      let d = ((bearing - heading + 540) % 360) - 180;
      const el = this.markerPool[mi++];
      if (!el) break;
      el.style.display = 'block';
      el.className = 'mk ' + m.cls;
      el.style.left = clamp(50 + (d / 52) * 50, 2, 98) + '%';
      el.style.opacity = Math.abs(d) > 52 ? 0.25 : 0.95;
      el.textContent = m.cls === 'obj' ? '◆' : '◇';
    }
    for (; mi < this.markerPool.length; mi++) this.markerPool[mi].style.display = 'none';

    // squad status
    const allies = game.ai.soldiers.filter((s) => s.team === 'ally');
    this.setSquad(allies.map((s) => ({ name: s.name, health: s.health, alive: s.alive, down: !s.alive })));

    // damage overlay decay
    if (this.damageTimer > 0) {
      this.damageTimer -= dt;
      this.el.damage.style.opacity = clamp01((this.damageTimer / 1.4)) * 0.9;
      if (this.damageTimer <= 0) this.el.damage.style.opacity = 0;
    }
    // hit marker fade
    if (this.hitTimer > 0) this.hitTimer -= dt;
    // alert state: nearest enemy that sees the player
    let spotted = false;
    for (const s of game.ai.soldiers) {
      if (s.team === 'enemy' && s.alive && s.seesTarget && s.target === p) {
        if (Math.hypot(s.pos.x - p.pos.x, s.pos.z - p.pos.z) < 55) { spotted = true; break; }
      }
    }
    this.el.alertBar.classList.toggle('on', spotted);
    // mute subtitles while paused handled by game
  }
}
