// Player controller: movement, stamina, crouch, jump, mantle, ladders, hiding, stone throwing
import * as THREE from 'three';
import { Character, makePartGeometries, partMaterials, computePose } from '../chars/body.js';
import { clamp, damp, dampAngle } from '../engine/util.js';

export const PLAYER_OUTFITS = {
  default: { jacket: 0x1d1d22, trousers: 0x18181c, skin: 0xd6a988, hair: 0x2a1d14, hat: 0x0b0b0d, shoes: 0x080808, belt: 0x0f0f12, beret: 0, show: { hat: true, beard: true, glasses: true, hair: true, tzitzit: true, coat: true, cuffL: true, cuffR: true } },
  disguise1: { jacket: 0x3a3a44, trousers: 0x1a1a20, skin: 0xd6a988, hair: 0x2a1d14, hat: 0x3b2e22, shoes: 0x2a1a10, belt: 0x3a3a44, beret: 0, show: { hat: true, beard: true, glasses: false, hair: true, tzitzit: false, coat: true, cuffL: true, cuffR: true } },
  disguise2: { jacket: 0x2b3a52, trousers: 0x22252c, skin: 0xd6a988, hair: 0x2a1d14, hat: 0x1d1d1d, shoes: 0x111111, belt: 0x2b3a52, beret: 0, show: { hat: true, beard: true, glasses: true, hair: true, tzitzit: false, cuffL: true, cuffR: true } },
  prisoner: { jacket: 0x3a4a63, trousers: 0x3a4a63, skin: 0xd6a988, hair: 0x2a1d14, hat: 0x101010, shoes: 0x1a1a1a, belt: 0x3a4a63, beret: 0, show: { hat: false, kippa: true, beard: true, glasses: true, hair: true, tzitzit: true } },
  driver: { jacket: 0xd8d6cf, trousers: 0x1c1c22, skin: 0xcf9f7c, hair: 0x9a9a9a, hat: 0x101012, shoes: 0x111111, belt: 0x1c1c22, beret: 0, show: { hat: false, kippa: true, beard: true, glasses: true, hair: true, tzitzit: true, cuffL: true, cuffR: true } },
  purim: { jacket: 0xb8302a, trousers: 0x2a2a6a, skin: 0xd6a988, hair: 0x2a1d14, hat: 0xd4a020, shoes: 0x2a1a10, belt: 0xd4a020, beret: 0, show: { hat: true, beard: true, glasses: false, hair: true, tzitzit: false, coat: true, cuffL: true, cuffR: true } },
  disguise3: { jacket: 0x4a3b2c, trousers: 0x2a2622, skin: 0xd6a988, hair: 0x2a1d14, hat: 0x111111, shoes: 0x111111, belt: 0x4a3b2c, beret: 0, show: { hat: false, beard: true, glasses: false, hair: true, tzitzit: false, coat: true, cuffL: true, cuffR: true } },
};

const _v = new THREE.Vector3();
export class Player {
  constructor(scene, city, input) {
    this.scene = scene; this.city = city; this.input = input;
    this.geos = makePartGeometries(true); this.mats = partMaterials();
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0; this.onGround = true;
    this.stamina = 1; this.exhausted = false; this.crouch = false; this.crouchT = 0; this.speed = 0; this.sprinting = false;
    this.anim = { phase: 0, speed: 0, crouch: 0, sit: 0, cheer: 0, climb: 0, phone: 0, throwT: 0, t: 0 };
    this.hidden = null; this.ladder = null; this.mantle = null; this.noise = 0; this.frozen = false; this.stepAcc = 0;
    this.stones = []; this.throwCD = 0; this.outfitKey = 'default';
    this.radius = 0.32; this.height = 1.78;
    this.setOutfit('default');
    this.events = { step: null, land: null, noise: null, stoneLand: null };
    const stoneGeo = new THREE.DodecahedronGeometry(0.06); this.stoneMesh = new THREE.InstancedMesh(stoneGeo, new THREE.MeshStandardMaterial({ color: 0x9a9080, roughness: 0.9 }), 8); this.stoneMesh.count = 0; scene.add(this.stoneMesh);
  }
  setOutfit(key) {
    this.outfitKey = key; if (this.char) this.scene.remove(this.char.root);
    this.char = new Character(this.geos, this.mats, PLAYER_OUTFITS[key]); this.scene.add(this.char.root);
    this.char.root.position.copy(this.pos);
  }
  teleport(x, z, yaw = 0, y = null) { this.pos.set(x, y ?? this.city.groundAt(x, z, 1), z); this.vel.set(0, 0, 0); this.yaw = yaw; this.hidden = null; this.ladder = null; this.mantle = null; this.char.root.visible = true; }

  // returns nearest interactable built-in (ladder / hide spot)
  nearestBuiltin() {
    const p = this.pos; let best = null, bd = 2.0;
    if (this.hidden) return { kind: 'unhide', label: 'לצאת מהמסתור' };
    if (this.ladder) return null;
    for (const l of this.city.ladders) {
      const d1 = Math.hypot(l.x - p.x, l.z - p.z); if (d1 < 1.4 && Math.abs(p.y - (l.base || 0)) < 0.9) { if (d1 < bd) { bd = d1; best = { kind: 'ladder', ladder: l, from: 'bottom', label: 'לטפס בסולם' }; } }
      const d2 = Math.hypot(l.tx - p.x, l.tz - p.z); if (d2 < 1.6 && Math.abs(p.y - l.top) < 0.6) { if (d2 < bd) { bd = d2; best = { kind: 'ladder', ladder: l, from: 'top', label: 'לרדת בסולם' }; } }
    }
    for (const h of this.city.hideSpots) { const d = Math.hypot(h.x - p.x, h.z - p.z); if (d < 1.6 && p.y < 1.2 && d < bd) { bd = d; best = { kind: 'hide', spot: h, label: h.label }; } }
    return best;
  }

  doInteractBuiltin(it) {
    if (it.kind === 'unhide') { this.unhide(); return; }
    if (it.kind === 'ladder') { this.startLadder(it.ladder, it.from); return; }
    if (it.kind === 'hide') { this.hide(it.spot); }
  }
  hide(spot) {
    this.hidden = spot; this.pos.set(spot.x, this.city.groundAt(spot.x, spot.z, 1), spot.z); this.vel.set(0, 0, 0);
    if (spot.full) this.char.root.visible = false; else { this.crouch = true; this.yaw = spot.ry + Math.PI; }
  }
  unhide() { if (!this.hidden) return; this.char.root.visible = true; this.hidden = null; }
  startLadder(l, from) {
    this.ladder = l; this.crouch = false; this.vel.set(0, 0, 0); this.yaw = Math.atan2(-l.nx, -l.nz);
    this.pos.x = l.wx + l.nx * 0.42; this.pos.z = l.wz + l.nz * 0.42; if (from === 'top') this.pos.y = l.top - 1.0; else this.pos.y = Math.max(this.pos.y, (l.base || 0) + 0.3);
  }

  throwStone(dir) {
    if (this.throwCD > 0 || this.hidden || this.ladder) return false;
    this.throwCD = 1.6; this.anim.throwT = 1;
    const v = new THREE.Vector3(dir.x, 0, dir.z).normalize().multiplyScalar(13); v.y = 5.5 + dir.y * 6;
    this.stones.push({ p: new THREE.Vector3(this.pos.x, this.pos.y + 1.6, this.pos.z), v, t: 0 });
    return true;
  }

  update(dt, camYaw, active = true) {
    const inp = this.input; const city = this.city; const p = this.pos;
    this.boost = Math.max(0, (this.boost || 0) - dt); this.throwCD = Math.max(0, this.throwCD - dt); this.anim.throwT = Math.max(0, this.anim.throwT - dt * 2.5);
    this.updateStones(dt);
    this.noise = 0;
    if (this.hidden) { this.speed = 0; this.anim.speed = damp(this.anim.speed, 0, 10, dt); this.finishAnim(dt); return; }
    if (this.ladder) { this.updateLadder(dt, active); this.finishAnim(dt); return; }
    if (this.mantle) { this.updateMantle(dt); this.finishAnim(dt); return; }

    const ax = active && !this.frozen ? inp.moveAxis() : { x: 0, y: 0 };
    if (active && inp.hit('crouch')) this.crouch = !this.crouch;
    const wantSprint = active && inp.down('sprint') && (ax.x || ax.y) && !this.exhausted;
    if (wantSprint && this.crouch) this.crouch = false;
    // stamina
    if (wantSprint) { this.stamina -= dt * (this.boost > 0 ? 0.025 : 0.05) * (this.staminaMul || 1); if (this.stamina <= 0) { this.stamina = 0; this.exhausted = true; } }
    else { this.stamina = Math.min(1, this.stamina + dt * (this.speed < 0.5 ? 0.3 : 0.2)); if (this.exhausted && this.stamina > 0.2) this.exhausted = false; }
    this.sprinting = wantSprint;
    const maxSp = this.blend?.kind === 'carry' ? 2.4 : (this.crouch ? 3.0 : wantSprint ? 10.5 : this.exhausted ? 4.6 : 5.8) * (this.boost > 0 ? 1.15 : 1);
    // desired velocity relative to camera
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw); const rx = -fz, rz = fx;
    let dx = fx * ax.y + rx * ax.x, dz = fz * ax.y + rz * ax.x; const l = Math.hypot(dx, dz); if (l > 1) { dx /= l; dz /= l; }
    const accel = this.onGround ? 16 : 3;
    this.vel.x = damp(this.vel.x, dx * maxSp, accel, dt); this.vel.z = damp(this.vel.z, dz * maxSp, accel, dt);
    const hs = Math.hypot(this.vel.x, this.vel.z); this.speed = hs;
    if (hs > 0.2) this.yaw = dampAngle(this.yaw, Math.atan2(this.vel.x, this.vel.z), 16, dt);

    // jump / mantle
    if (active && inp.hit('jump') && this.onGround) {
      const m = this.findMantle(); if (m && m.h < 1.45) { this.mantle = m; return; }
      this.vel.y = 5.8; this.onGround = false; this.crouch = false;
    }
    this.vel.y -= 18 * dt;
    // integrate with collision
    const nx = p.x + this.vel.x * dt, nz = p.z + this.vel.z * dt; const bx = p.x, bz = p.z;
    p.x = nx; p.z = nz; this.collide();
    // parkour: running into a low wall/obstacle vaults over it automatically
    if (active && this.onGround && (ax.x || ax.y) && hs > 3 && Math.hypot(p.x - bx, p.z - bz) < hs * dt * 0.35) { this.blockT = (this.blockT || 0) + dt; if (this.blockT > 0.12) { this.blockT = 0; const m = this.findMantle(); if (m && m.h < 1.45) { this.mantle = m; return; } } } else this.blockT = 0;
    p.y += this.vel.y * dt;
    const g = city.groundAt(p.x, p.z, p.y + 0.05, this.radius);
    // ceiling (e.g. jumping under balconies) - ignore; ground
    if (p.y <= g) {
      if (!this.onGround && this.vel.y < -7) { this.noise = Math.max(this.noise, 10); this.events.land?.(this.surface()); }
      p.y = g; this.vel.y = 0; this.onGround = true;
    } else if (p.y - g > 0.08) this.onGround = false;
    else { p.y = damp(p.y, g, 25, dt); this.onGround = true; }

    // noise + footsteps
    if (this.onGround && hs > 0.3) {
      this.noise = Math.max(this.noise, this.crouch ? 1.2 : wantSprint ? 16 : 6);
      this.stepAcc += hs * dt; const stride = this.crouch ? 0.7 : wantSprint ? 1.95 : 1.1;
      if (this.stepAcc > stride) { this.stepAcc = 0; this.events.step?.(this.surface(), wantSprint ? 1 : this.crouch ? 0.25 : 0.55); }
    }
    this.finishAnim(dt);
  }

  surface() { if (this.pos.y > 2) return 'roof'; const k = this.city.cellIndex(this.pos.x, this.pos.z); const g = k >= 0 ? this.city.ground[k] : 0; return g === 0 ? 'asphalt' : g === 3 ? 'grass' : g === 5 ? 'dirt' : 'stone'; }

  collide() {
    const p = this.pos, r = this.radius; const cs = this.city.query(p.x, p.z, r + 0.5, this._q || (this._q = []));
    for (let iter = 0; iter < 2; iter++) for (const c of cs) {
      if (c.maxY <= p.y + 0.45 || c.minY >= p.y + this.height * (this.crouch ? 0.6 : 1)) continue;
      const cx = clamp(p.x, c.minX, c.maxX), cz = clamp(p.z, c.minZ, c.maxZ);
      let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 < 1e-8) { // inside: push out along smallest axis
          const ox = Math.min(p.x - c.minX, c.maxX - p.x), oz = Math.min(p.z - c.minZ, c.maxZ - p.z);
          if (ox < oz) p.x = p.x - c.minX < c.maxX - p.x ? c.minX - r : c.maxX + r; else p.z = p.z - c.minZ < c.maxZ - p.z ? c.minZ - r : c.maxZ + r;
        } else { const d = Math.sqrt(d2); p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
      }
    }
  }

  findMantle() {
    const p = this.pos; const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const tx = p.x + fx * 0.75, tz = p.z + fz * 0.75;
    const top = this.city.groundAt(tx, tz, p.y + 2.1, 0.2, 0);
    const h = top - p.y;
    if (h > 0.55 && h < 2.05) {
      // need headroom
      if (this.city.solidAt(tx, top + 1.0, tz)) return null;
      return { t: 0, from: p.clone(), to: new THREE.Vector3(tx + fx * 0.2, top, tz + fz * 0.2), dur: 0.28 + h * 0.16, h, sp: Math.hypot(this.vel.x, this.vel.z) };
    }
    return null;
  }
  updateMantle(dt) {
    const m = this.mantle; m.t += dt / m.dur; const t = Math.min(1, m.t);
    const up = Math.min(1, t * 1.6), fw = Math.max(0, (t - 0.4) / 0.6);
    this.pos.set(m.from.x + (m.to.x - m.from.x) * fw, m.from.y + (m.to.y - m.from.y) * up, m.from.z + (m.to.z - m.from.z) * fw);
    this.anim.climb = 1 - fw; this.anim.phase += dt * 10; this.speed = 0;
    if (t >= 1) { const ks = Math.min(m.sp || 0, 8); this.mantle = null; this.onGround = true; this.vel.set(Math.sin(this.yaw) * ks, 0, Math.cos(this.yaw) * ks); this.anim.climb = 0; }
  }
  updateLadder(dt, active) {
    const l = this.ladder; const ax = active ? this.input.moveAxis() : { x: 0, y: 0 };
    const v = ax.y * 2.2; this.pos.y += v * dt; this.anim.climb = 1; this.anim.phase += Math.abs(v) * dt * 4; this.speed = 0; this.noise = Math.abs(v) > 0.1 ? 3 : 0;
    if (Math.abs(v) > 0.1) { this.stepAcc += Math.abs(v) * dt; if (this.stepAcc > 0.6) { this.stepAcc = 0; this.events.step?.('metal', 0.35); } }
    if (this.pos.y >= l.top - 0.4) { this.pos.set(l.tx, l.top, l.tz); this.ladder = null; this.anim.climb = 0; this.onGround = true; }
    else if (this.pos.y <= (l.base || 0) + 0.05 && v < 0) { this.pos.set(l.x, this.city.groundAt(l.x, l.z, (l.base || 0) + 1), l.z); this.ladder = null; this.anim.climb = 0; }
    if (active && (this.input.hit('interact') || this.input.hit('jump')) && this.pos.y < (l.base || 0) + 2.5 && this.ladder) { this.pos.set(l.x, this.city.groundAt(l.x, l.z, (l.base || 0) + 1), l.z); this.ladder = null; this.anim.climb = 0; }
  }

  updateStones(dt) {
    let n = 0; const m = new THREE.Matrix4();
    for (let i = this.stones.length - 1; i >= 0; i--) {
      const s = this.stones[i]; s.v.y -= 18 * dt; s.p.addScaledVector(s.v, dt); s.t += dt;
      const g = this.city.groundAt(s.p.x, s.p.z, s.p.y, 0.05, 0);
      if (s.p.y <= g || this.city.solidAt(s.p.x, s.p.y, s.p.z) || s.t > 4) { this.events.stoneLand?.(s.p.clone()); this.stones.splice(i, 1); continue; }
      m.makeTranslation(s.p.x, s.p.y, s.p.z); this.stoneMesh.setMatrixAt(n++, m);
    }
    this.stoneMesh.count = n; this.stoneMesh.instanceMatrix.needsUpdate = true;
  }

  finishAnim(dt) {
    const a = this.anim; a.t += dt;
    a.crouch = damp(a.crouch, this.crouch || (this.hidden && !this.hidden.full) ? 1 : 0, 10, dt);
    a.speed = damp(a.speed, this.onGround ? this.speed : 0.5, 10, dt);
    a.phase += dt * (this.speed < 0.1 ? 0 : (2.4 + this.speed * 1.55));
    if (!this.ladder && !this.mantle) a.climb = damp(a.climb, 0, 10, dt);
    this.char.root.position.copy(this.pos); this.char.root.rotation.y = this.yaw;
    this.char.apply(computePose(a, this.char.pose));
  }
}

