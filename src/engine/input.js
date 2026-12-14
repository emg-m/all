// Keyboard / mouse (pointer lock) / gamepad input with edge-triggered actions
const ACTION_KEYS = {
  jump: ['Space'], crouch: ['KeyC', 'ControlLeft'], interact: ['KeyE'], protest: ['KeyQ'], camera: ['KeyV'],
  map: ['KeyM'], missions: ['Tab'], menu: ['Escape', 'KeyP'], sprint: ['ShiftLeft', 'ShiftRight'], throw: ['KeyG'],
  up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  skip: ['Enter', 'NumpadEnter'], vehicle: ['KeyF'], horn: ['KeyH'], phone: ['KeyT'], coord: ['KeyN'], hero: ['KeyX'],
};
// Gamepad standard mapping
const PAD = { jump: 0, crouch: 1, interact: 2, camera: 3, protest: 4, throw: 5, sprint: 10, menu: 9, map: 8, missions: 12, skip: 0, vehicle: 13, horn: 11 };

export class Input {
  constructor(dom) {
    this.dom = dom; this.keys = new Set(); this.pressed = new Set(); this.mouseDX = 0; this.mouseDY = 0; this.wheel = 0;
    this.locked = false; this.sensitivity = 1; this.invertY = false; this.padIndex = -1; this.padPrev = []; this.padState = { lx: 0, ly: 0, rx: 0, ry: 0 };
    this.enabled = true; this.lastDevice = 'kbm'; this.touchAxis = { x: 0, y: 0 }; this.dragging = false;
    addEventListener('keydown', e => {
      if (e.code === 'Tab') e.preventDefault();
      if (e.code === 'Space' && document.pointerLockElement) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code); this.lastDevice = 'kbm';
    });
    addEventListener('keyup', e => { this.keys.delete(e.code); });
    addEventListener('blur', () => this.keys.clear());
    addEventListener('mousemove', e => { if (this.locked || this.dragging) { this.mouseDX += e.movementX; this.mouseDY += e.movementY; } });
    // without pointer lock: hold the right mouse button (or left on the 3D view) and drag to look around
    dom.addEventListener('mousedown', e => { if (!this.locked && (e.button === 2 || e.button === 0)) this.dragging = true; });
    addEventListener('mouseup', () => { this.dragging = false; });
    addEventListener('wheel', e => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
    addEventListener('mousedown', e => { if (this.locked && e.button === 0) this.pressed.add('Mouse0'); if (this.locked && e.button === 2) this.pressed.add('Mouse2'); });
    addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === this.dom; });
    addEventListener('gamepadconnected', e => { this.padIndex = e.gamepad.index; });
    addEventListener('gamepaddisconnected', () => { this.padIndex = -1; });
  }
  requestLock() { if (!this.locked && this.dom.requestPointerLock) { try { const p = this.dom.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ } } }
  exitLock() { if (document.pointerLockElement) document.exitPointerLock(); }

  pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let pad = this.padIndex >= 0 ? pads[this.padIndex] : null;
    if (!pad) { for (const p of pads) if (p) { pad = p; this.padIndex = p.index; break; } }
    this.pad = pad; const s = this.padState;
    if (!pad) { s.lx = s.ly = s.rx = s.ry = 0; return; }
    const dz = v => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);
    s.lx = dz(pad.axes[0] || 0); s.ly = dz(pad.axes[1] || 0); s.rx = dz(pad.axes[2] || 0); s.ry = dz(pad.axes[3] || 0);
    const b = pad.buttons.map(x => x.pressed);
    for (const [act, idx] of Object.entries(PAD)) if (b[idx] && !this.padPrev[idx]) this.pressed.add('Pad:' + act);
    if (b.some(Boolean) || s.lx || s.ly || s.rx || s.ry) this.lastDevice = 'pad';
    this.padPrev = b;
  }

  down(action) {
    if (!this.enabled) return false;
    const ks = ACTION_KEYS[action]; if (ks) for (const k of ks) if (this.keys.has(k)) return true;
    if (this.pad && PAD[action] !== undefined && this.pad.buttons[PAD[action]]?.pressed) return true;
    return false;
  }
  hit(action) {
    if (!this.enabled && action !== 'menu') return false;
    const ks = ACTION_KEYS[action]; if (ks) for (const k of ks) if (this.pressed.has(k)) return true;
    if (this.pressed.has('Pad:' + action)) return true;
    if (action === 'throw' && this.pressed.has('Mouse0')) return true;
    return false;
  }
  moveAxis() {
    let x = 0, y = 0; if (!this.enabled) return { x, y };
    if (this.down('up')) y += 1; if (this.down('down')) y -= 1; if (this.down('left')) x -= 1; if (this.down('right')) x += 1;
    x += this.padState.lx; y -= this.padState.ly; x += this.touchAxis.x; y += this.touchAxis.y;
    if (this.pad) { y += (this.pad.buttons[7]?.value || 0) - (this.pad.buttons[6]?.value || 0); }
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }
  lookDelta(dt) {
    const s = this.sensitivity;
    let dx = this.mouseDX * 0.0022 * s, dy = this.mouseDY * 0.0022 * s;
    dx += this.padState.rx * 2.6 * s * dt; dy += this.padState.ry * 2.0 * s * dt;
    if (this.invertY) dy = -dy;
    return { dx, dy };
  }
  endFrame() { this.pressed.clear(); this.mouseDX = 0; this.mouseDY = 0; this.wheel = 0; }
}
