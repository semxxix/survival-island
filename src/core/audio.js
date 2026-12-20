// Fully procedural Web Audio: gunfire, impacts, footsteps, ambience, score.
// No sample files — every sound is synthesized at run time.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.volume = 0.7;
    this.musicVolume = 0.32;
    this.combat = 0;
    this._ambienceNodes = [];
    this._sched = [];
    this._stepAcc = 0;
    this._lastHeart = 0;
    this.muted = false;
    this.suspended = false;
    this._noise = null;
    this._rainGain = null;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 22;
    comp.ratio.value = 8;
    comp.attack.value = 0.003;
    comp.release.value = 0.22;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(comp);
    comp.connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = 1;
    this.sfx.connect(this.master);
    this.music = ctx.createGain();
    this.music.gain.value = this.musicVolume;
    this.music.connect(this.master);
    this.amb = ctx.createGain();
    this.amb.gain.value = 0.9;
    this.amb.connect(this.master);

    // shared noise buffer
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this._noise = buf;
    // brown-ish noise for wind
    const buf2 = ctx.createBuffer(1, len, ctx.sampleRate);
    const d2 = buf2.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d2[i] = last * 3.2; }
    this._brown = buf2;
    this.ready = true;
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }
  setMuted(m) { if (this.master) this.master.gain.value = m ? 0 : this.volume; this.muted = m; }
  suspend(s) {
    if (!this.ctx) return;
    if (s && this.ctx.state === 'running') this.ctx.suspend();
    if (!s && this.ctx.state === 'suspended') this.ctx.resume();
  }

  /* ─────────── primitives ─────────── */
  _noiseSource(dur, loop = false, brown = false) {
    const s = this.ctx.createBufferSource();
    s.buffer = brown ? this._brown : this._noise;
    s.loop = loop;
    if (loop) { s.playbackRate.value = 0.7 + Math.random() * 0.6; }
    return s;
  }
  _env(gainNode, t0, attack, decay, peak = 1, sustain = 0) {
    const g = gainNode.gain;
    g.cancelScheduledValues(t0);
    g.setValueAtTime(0.0001, t0);
    g.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + attack);
    if (sustain > 0) {
      g.setValueAtTime(Math.max(0.0002, peak * 0.55), t0 + attack + sustain);
    }
    g.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
  }
  _pan(pan = 0, dist = 0) {
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    const g = this.ctx.createGain();
    g.gain.value = 1 / (1 + dist * 0.055);
    g.connect(p);
    p.connect(this.sfx);
    return { input: g, gain: g, pan: p };
  }
  _filteredNoise({ dur = 0.2, freq = 1200, q = 0.8, type = 'bandpass', gain = 0.5, pan = 0, dist = 0, attack = 0.002, decay = 0.2, sweepTo = null }) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const src = this._noiseSource(dur);
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(Math.max(60, sweepTo), t + dur);
    const rout = this._pan(pan, dist);
    src.connect(f); f.connect(rout.input);
    const v = this.ctx.createGain();
    f.disconnect(); f.connect(v); v.connect(rout.input);
    this._env(v, t, attack, decay, gain * (1 / (1 + dist * 0.1)));
    src.start(t);
    src.stop(t + dur + 0.05);
  }
  _tone({ freq = 200, freq2 = null, dur = 0.25, type = 'sine', gain = 0.3, pan = 0, dist = 0, attack = 0.004, decay = 0.24 }) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freq2) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq2), t + dur);
    const rout = this._pan(pan, dist);
    const v = this.ctx.createGain();
    o.connect(v); v.connect(rout.input);
    this._env(v, t, attack, decay, gain);
    o.start(t); o.stop(t + dur + 0.05);
  }

  /* ─────────── weapons ─────────── */
  shot(kind = 'rifle', { dist = 0, pan = 0, own = false } = {}) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const loud = own ? 1 : Math.max(0.16, 1 - dist / 90);
    // crack
    this._filteredNoise({ dur: 0.14, freq: own ? 3200 : 1800, q: 0.7, gain: 0.85 * loud, pan, dist: own ? 0 : dist, decay: 0.12, attack: 0.001 });
    // body
    this._filteredNoise({ dur: 0.3, freq: 620, q: 1.1, gain: 0.5 * loud, pan, dist, decay: 0.26, attack: 0.002, sweepTo: 180 });
    // thump
    this._tone({ freq: kind === 'shotgun' ? 90 : 130, freq2: 42, dur: 0.22, gain: (own ? 0.55 : 0.32) * loud, pan, dist, decay: 0.2 });
    // tail slap
    if (!own) this._filteredNoise({ dur: 0.5, freq: 900, q: 0.4, type: 'lowpass', gain: 0.18 * loud, pan, dist, decay: 0.45, attack: 0.03 });
    else this._filteredNoise({ dur: 0.55, freq: 420, q: 0.5, type: 'lowpass', gain: 0.2, pan, dist, decay: 0.5, attack: 0.02 });
    // mechanical
    if (own) setTimeout(() => this.click(0.16, 0.02), 40);
  }
  click(gain = 0.3, freq = 2600) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const src = this._noiseSource(0.03);
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 2.5;
    const v = this.ctx.createGain();
    src.connect(f); f.connect(v); v.connect(this.sfx);
    this._env(v, t, 0.001, 0.05, gain);
    src.start(t); src.stop(t + 0.08);
  }
  reload(stage, total = 3.4) {
    if (!this.ready) return;
    const rel = stage / total;
    if (rel < 0.25) { this.click(0.35, 1800); setTimeout(() => this.click(0.2, 900), 90); }
    else if (rel < 0.6) { this.click(0.4, 2400); setTimeout(() => this._tone({ freq: 300, freq2: 180, dur: 0.12, gain: 0.14, type: 'triangle' }), 60); }
    else { this.click(0.5, 3000); setTimeout(() => this.click(0.45, 2100), 110); setTimeout(() => this.click(0.3, 3400), 200); }
  }
  bolt() { this.click(0.4, 2900); setTimeout(() => this.click(0.35, 1600), 120); }
  shell() {
    if (!this.ready) return;
    const f = 2400 + Math.random() * 1600;
    this._tone({ freq: f, freq2: f * 0.7, dur: 0.09, gain: 0.05, type: 'triangle', pan: (Math.random() - 0.5) * 0.6, decay: 0.09 });
  }
  impact(mat = 'concrete', dist = 0, pan = 0) {
    if (!this.ready) return;
    if (mat === 'metal' || mat === 'rust') {
      this._tone({ freq: 1400 + Math.random() * 900, freq2: 900, dur: 0.14, gain: 0.09 / (1 + dist * 0.15), type: 'triangle', pan, dist, decay: 0.14 });
      this._filteredNoise({ dur: 0.1, freq: 3200, q: 2, gain: 0.1 / (1 + dist * 0.2), pan, dist, decay: 0.1 });
    } else if (mat === 'glass') {
      this._filteredNoise({ dur: 0.2, freq: 5200, q: 1.2, gain: 0.14 / (1 + dist * 0.2), pan, dist, decay: 0.2 });
    } else if (mat === 'cloth' || mat === 'sandbag') {
      this._filteredNoise({ dur: 0.12, freq: 700, q: 0.8, gain: 0.12 / (1 + dist * 0.2), pan, dist, decay: 0.12 });
    } else {
      this._filteredNoise({ dur: 0.14, freq: 1500, q: 0.9, gain: 0.13 / (1 + dist * 0.2), pan, dist, decay: 0.14, sweepTo: 500 });
    }
  }
  flesh() {
    if (!this.ready) return;
    this._filteredNoise({ dur: 0.12, freq: 420, q: 0.7, type: 'lowpass', gain: 0.32, decay: 0.12 });
    this._tone({ freq: 120, freq2: 70, dur: 0.1, gain: 0.14, decay: 0.1 });
  }
  whizz(pan = 0) {
    if (!this.ready) return;
    this._filteredNoise({ dur: 0.22, freq: 3400, q: 2.4, gain: 0.12, pan, decay: 0.2, sweepTo: 700 });
  }
  explosion(dist = 0, pan = 0) {
    if (!this.ready) return;
    const g = 1 / (1 + dist * 0.035);
    this._filteredNoise({ dur: 1.6, freq: 700, q: 0.5, type: 'lowpass', gain: 0.9 * g, pan, dist, decay: 1.5, attack: 0.004, sweepTo: 90 });
    this._tone({ freq: 120, freq2: 26, dur: 1.1, gain: 0.8 * g, pan, dist, decay: 1.0, attack: 0.005 });
    this._filteredNoise({ dur: 0.5, freq: 2600, q: 0.4, gain: 0.25 * g, pan, dist, decay: 0.4 });
  }
  step(surface = 'concrete', sprint = false, pan = 0) {
    if (!this.ready) return;
    const v = sprint ? 0.16 : 0.09;
    const freq = surface === 'snow' ? 620 : surface === 'metal' || surface === 'grate' ? 2100 : surface === 'wood' ? 900 : 1300;
    this._filteredNoise({ dur: 0.1, freq, q: 0.9, gain: v, pan, dist: 0, decay: 0.09 });
    if (surface === 'metal' || surface === 'grate') this._tone({ freq: 420 + Math.random() * 200, dur: 0.08, gain: v * 0.4, type: 'triangle', pan });
    if (surface === 'snow') this._filteredNoise({ dur: 0.16, freq: 3800, q: 0.6, gain: v * 0.5, pan, decay: 0.15 });
  }
  radio() {
    if (!this.ready) return;
    this._filteredNoise({ dur: 0.18, freq: 2400, q: 3, gain: 0.14, decay: 0.17 });
    this._tone({ freq: 880, freq2: 640, dur: 0.06, gain: 0.06, type: 'square', decay: 0.06 });
  }
  notify() {
    this._tone({ freq: 660, dur: 0.5, gain: 0.07, type: 'sine', decay: 0.5 });
    setTimeout(() => this._tone({ freq: 990, dur: 0.6, gain: 0.05, type: 'sine', decay: 0.6 }), 110);
  }
  hurt() {
    if (!this.ready) return;
    this._filteredNoise({ dur: 0.3, freq: 240, q: 0.6, type: 'lowpass', gain: 0.35, decay: 0.28 });
    this._tone({ freq: 70, freq2: 40, dur: 0.4, gain: 0.25, decay: 0.38 });
  }
  heartbeat(strength = 1) {
    if (!this.ready) return;
    this._tone({ freq: 62, freq2: 44, dur: 0.18, gain: 0.16 * strength, decay: 0.18 });
    setTimeout(() => this._tone({ freq: 54, freq2: 38, dur: 0.22, gain: 0.11 * strength, decay: 0.22 }), 190);
  }
  pickup() {
    this._tone({ freq: 520, freq2: 900, dur: 0.16, gain: 0.08, type: 'triangle', decay: 0.16 });
  }
  ui(kind = 'hover') {
    this._tone({ freq: kind === 'click' ? 420 : 720, dur: 0.06, gain: 0.04, type: 'square', decay: 0.06 });
  }

  /* ─────────── ambience ─────────── */
  setAmbience(kind = 'port') {
    if (!this.ready) return;
    this.stopAmbience();
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const makeNoiseLoop = (brown, type, freq, q, gain, lfo = 0) => {
      const src = this._noiseSource(2, true, brown);
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = gain;
      src.connect(f); f.connect(g); g.connect(this.amb);
      src.start(t);
      this._ambienceNodes.push(src, f, g);
      if (lfo) {
        const o = ctx.createOscillator(); o.frequency.value = lfo;
        const og = ctx.createGain(); og.gain.value = gain * 0.5;
        o.connect(og); og.connect(g.gain); o.start(t);
        this._ambienceNodes.push(o, og);
      }
      return g;
    };
    if (kind === 'port') {
      makeNoiseLoop(true, 'lowpass', 420, 0.4, 0.16, 0.12); // wind + sea
      makeNoiseLoop(false, 'highpass', 5200, 0.5, 0.018);    // spray
      this._rainGain = makeNoiseLoop(false, 'bandpass', 6000, 0.4, 0.05, 0.3);
    } else if (kind === 'snow') {
      makeNoiseLoop(true, 'lowpass', 300, 0.5, 0.2, 0.08);
      makeNoiseLoop(false, 'bandpass', 3800, 0.4, 0.035, 0.2);
    } else if (kind === 'city') {
      makeNoiseLoop(true, 'lowpass', 260, 0.5, 0.15, 0.07);
      makeNoiseLoop(false, 'bandpass', 1400, 0.3, 0.03, 0.5);
      makeNoiseLoop(false, 'highpass', 4200, 0.5, 0.014);
    } else if (kind === 'bunker') {
      makeNoiseLoop(true, 'lowpass', 160, 0.6, 0.18, 0.15);
      // generator hum
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 49.5;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 180;
      const g = ctx.createGain(); g.gain.value = 0.05;
      o.connect(f); f.connect(g); g.connect(this.amb); o.start(t);
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 99;
      const g2 = ctx.createGain(); g2.gain.value = 0.018;
      o2.connect(g2); g2.connect(this.amb); o2.start(t);
      this._ambienceNodes.push(o, f, g, o2, g2);
    } else if (kind === 'factory') {
      makeNoiseLoop(true, 'lowpass', 520, 0.4, 0.15, 0.1);
      this._rainGain = makeNoiseLoop(false, 'bandpass', 5400, 0.5, 0.07, 0.4);
      makeNoiseLoop(false, 'bandpass', 220, 0.8, 0.02);
    } else if (kind === 'base') {
      makeNoiseLoop(true, 'lowpass', 340, 0.4, 0.17, 0.09);
      makeNoiseLoop(false, 'bandpass', 2600, 0.5, 0.025, 0.3);
    }
    this.ambKind = kind;
  }
  stopAmbience() {
    for (const n of this._ambienceNodes) { try { n.stop && n.stop(); n.disconnect(); } catch { /* noop */ } }
    this._ambienceNodes = [];
  }
  ambienceVolume(v) { if (this.amb) this.amb.gain.value = v; }

  /* ─────────── music ─────────── */
  startScore() {
    if (!this.ready || this._scoreStarted) return;
    this._scoreStarted = true;
    this._scoreT = 0;
    this._bar = 0;
  }
  stopScore() { this._scoreStarted = false; if (this._scoreNodes) { for (const n of this._scoreNodes) { try { n.stop && n.stop(); n.disconnect(); } catch { } } } this._scoreNodes = []; }
  setIntensity(v) { this.combat = Math.max(0, Math.min(1, v)); }

  update(dt) {
    if (!this.ready) return;
    const ctx = this.ctx;
    // ambient war rumble layer in outdoor missions
    this._ambT = (this._ambT || 0) + dt;
    if (this._ambT > 9 + Math.random() * 12) {
      this._ambT = 0;
      if (this.ambKind !== 'bunker') {
        const pan = Math.random() * 1.6 - 0.8;
        this._filteredNoise({ dur: 2.4, freq: 120, q: 0.4, type: 'lowpass', gain: 0.11, pan, decay: 2.2, attack: 0.25 });
        this._tone({ freq: 44, freq2: 30, dur: 1.4, gain: 0.05, pan, decay: 1.3 });
      } else {
        this._filteredNoise({ dur: 0.3, freq: 1500, q: 8, gain: 0.03, pan: (Math.random() - 0.5), decay: 0.3 });
      }
    }
    // score: slow pad chords, intensity adds pulse
    if (this._scoreStarted) {
      this._scoreT += dt;
      const barLen = 7.2;
      if (this._scoreT > barLen) {
        this._scoreT = 0;
        this._bar++;
        const roots = [55, 55, 61.74, 49];
        const root = roots[this._bar % roots.length];
        const t = ctx.currentTime;
        const chord = [root, root * 1.5, root * 2, root * 2.997];
        for (let i = 0; i < chord.length; i++) {
          const o = ctx.createOscillator();
          o.type = i === 3 ? 'triangle' : 'sine';
          o.frequency.value = chord[i] * (1 + (Math.random() - 0.5) * 0.004);
          const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600 + this.combat * 900;
          const g = ctx.createGain();
          const peak = 0.028 * (1 - i * 0.15) * (0.8 + this.combat * 0.5);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(peak, t + 2.2);
          g.gain.linearRampToValueAtTime(0.0001, t + barLen - 0.4);
          o.connect(f); f.connect(g); g.connect(this.music);
          o.start(t); o.stop(t + barLen);
          this._scoreNodes = this._scoreNodes || [];
          this._scoreNodes.push(o, f, g);
        }
      }
      if (this.combat > 0.35) {
        this._pulseT = (this._pulseT || 0) + dt;
        if (this._pulseT > 0.72) {
          this._pulseT = 0;
          this._tone({ freq: 58, freq2: 40, dur: 0.28, gain: 0.05 * this.combat, decay: 0.26 });
        }
      }
    }
    // heartbeat when badly wounded
    if (this._lowHealth) {
      this._lastHeart += dt;
      if (this._lastHeart > 1.15) { this._lastHeart = 0; this.heartbeat(1); }
    } else this._lastHeart = 0;
  }
  setLowHealth(v) { this._lowHealth = v; }
}
