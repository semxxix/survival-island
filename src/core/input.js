// Keyboard / mouse with pointer lock + a virtual pad for the autoplay recorder.
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressedKeys = new Set();
    this.mouse = { dx: 0, dy: 0, left: false, right: false, leftPressed: false, rightPressed: false, wheel: 0 };
    this.locked = false;
    this.sensitivity = 1;
    this.invertY = false;
    this.enabled = false;
    this.virtual = null;

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
      if (!this.keys.has(e.code)) this.pressedKeys.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.left = this.mouse.right = false; });

    canvas.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      if (e.button === 0) { this.mouse.left = true; this.mouse.leftPressed = true; }
      if (e.button === 2) { this.mouse.right = true; this.mouse.rightPressed = true; }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) this.mouse.right = false;
    });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mouse.dx += e.movementX || 0;
      this.mouse.dy += e.movementY || 0;
    });
    canvas.addEventListener('wheel', (e) => { this.mouse.wheel += Math.sign(e.deltaY); }, { passive: true });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) { this.mouse.left = false; this.mouse.right = false; }
      if (this.onLockChange) this.onLockChange(this.locked);
    });
  }

  requestLock() {
    if (!this.locked && this.canvas.requestPointerLock) {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    }
  }
  releaseLock() { if (document.pointerLockElement) document.exitPointerLock(); }

  /* virtual pad used by the bot / tests */
  setVirtual(v) { this.virtual = v; }
  pressVirtual(code) { this.pressedKeys.add(code); }
  get v() { return this.virtual; }

  down(code) {
    const v = this.virtual;
    if (v) {
      if (code === 'KeyW') return !!v.forward;
      if (code === 'KeyS') return !!v.back;
      if (code === 'KeyA') return !!v.left;
      if (code === 'KeyD') return !!v.right;
      if (code === 'ShiftLeft') return !!v.sprint;
      if (code === 'ControlLeft' || code === 'KeyC') return !!v.crouch;
      if (code === 'Space') return !!v.jump;
    }
    return this.keys.has(code);
  }
  pressed(code) {
    if (this.virtual) return false;
    return this.pressedKeys.has(code);
  }
  consume(code) {
    const had = this.pressedKeys.has(code);
    this.pressedKeys.delete(code);
    return had;
  }
  get fire() { return this.virtual ? !!this.virtual.fire : this.mouse.left; }
  get ads() { return this.virtual ? !!this.virtual.ads : this.mouse.right; }
  get firePressed() { return this.virtual ? false : this.mouse.leftPressed; }

  /** yaw/pitch delta for this frame, in radians already scaled */
  lookDelta() {
    if (this.virtual) {
      const s = 0.0022 * this.sensitivity;
      const dx = (this.virtual.yaw || 0) * (this.virtual.lookScale || 1);
      const dy = (this.virtual.pitch || 0) * (this.virtual.lookScale || 1);
      return { yaw: -dx * s, pitch: -dy * s };
    }
    const s = 0.0021 * this.sensitivity;
    return {
      yaw: -this.mouse.dx * s,
      pitch: this.mouse.dy * s * (this.invertY ? 1 : -1) * -1,
    };
  }

  endFrame(dt) {
    this.pressedKeys.clear();
    this.mouse.dx = 0; this.mouse.dy = 0;
    this.mouse.leftPressed = false; this.mouse.rightPressed = false;
    this.mouse.wheel = 0;
    if (this.virtual) { this.virtual.yaw = 0; this.virtual.pitch = 0; }
  }
}
