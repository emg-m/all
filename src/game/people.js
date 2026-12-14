// Civilians: pedestrians, idle groups, mission NPCs and protesters (all rendered by one instanced Crowd)
import * as THREE from 'three';
import { Crowd, outfit } from '../chars/body.js';
import { mulberry32, damp, dampAngle, clamp } from '../engine/util.js';
import { ROADS, OFF } from '../world/city.js';

const GRID = 4, GN = 180, GOFF = 360; // spatial hash cells (4m) covering -360..360
export class People {
  constructor(scene, city, nav, geos, mats, capacity = 720) {
    this.city = city; this.nav = nav; this.rnd = mulberry32(77);
    this.crowd = new Crowd(scene, capacity, 'civ', geos, mats);
    this.agents = []; this.temp = []; this.grid = new Map(); this._dir = { x: 0, z: 0 };
  }
  add(a) { a.y = a.y ?? 0.15; a.yaw = a.yaw ?? 0; a.vx = 0; a.vz = 0; if (a.scale === undefined) a.scale = a.outfit?.boy ? 0.64 + Math.random() * 0.1 : 0.94 + Math.random() * 0.1; if (a.outfit?.boy && a.speed) a.speed *= 1.1; if (this.crowd.add(a) < 0) return null; this.agents.push(a); return a; }
  remove(a) { this.crowd.remove(a); const i = this.agents.indexOf(a); if (i >= 0) this.agents.splice(i, 1); }

  spawnPedestrians(n) {
    const r = this.rnd; const blocks = [];
    for (let i = 0; i < ROADS.length - 1; i++) for (let j = 0; j < ROADS.length - 1; j++) blocks.push({ x0: ROADS[i] + OFF - 1.5, x1: ROADS[i + 1] - OFF + 1.5, z0: ROADS[j] + OFF - 1.5, z1: ROADS[j + 1] - OFF + 1.5 });
    for (let k = 0; k < n; k++) {
      const b = blocks[Math.floor(r() * blocks.length)];
      const loop = [{ x: b.x0, z: b.z0 }, { x: b.x1, z: b.z0 }, { x: b.x1, z: b.z1 }, { x: b.x0, z: b.z1 }];
      const idx = Math.floor(r() * 4); const t = r(); const A = loop[idx], B = loop[(idx + 1) % 4];
      const a = { kind: 'ped', outfit: outfit('civ', r), x: A.x + (B.x - A.x) * t, z: A.z + (B.z - A.z) * t, loop, idx: (idx + 1) % 4, dir: 1, speed: 1.05 + r() * 0.45, pause: 0, lane: (r() - 0.5) * 1.6 };
      if (r() < 0.5) { a.dir = -1; a.idx = idx; }
      this.add(a);
    }
  }
  spawnGroup(x, z, n, radius = 1.4, kind = 'idle') {
    const r = this.rnd; const out = [];
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + r() * 0.4; const px = x + Math.cos(ang) * radius * (0.8 + r() * 0.4), pz = z + Math.sin(ang) * radius * (0.8 + r() * 0.4);
      if (!this.city.navFree(px, pz)) continue;
      const a = this.add({ kind, outfit: outfit('civ', r), x: px, z: pz, yaw: Math.atan2(x - px, z - pz), home: { x: px, z: pz }, talkT: r() * 5 });
      if (a) out.push(a);
    }
    return out;
  }
  spawnMarketCrowd(m, n) {
    const r = this.rnd; for (let i = 0; i < n; i++) {
      for (let tries = 0; tries < 10; tries++) {
        const x = m.x0 + r() * (m.x1 - m.x0), z = m.z0 + r() * (m.z1 - m.z0); if (!this.city.navFree(x, z)) continue;
        this.add({ kind: 'shopper', outfit: outfit('civ', r), x, z, yaw: r() * 6, target: null, speed: 0.8 + r() * 0.4, area: m, wait: r() * 4 }); break;
      }
    }
  }
  addNPC(x, z, yaw, opts = {}) {
    const o = outfit('civ', this.rnd); Object.assign(o, opts.colors || {}); if (opts.show) Object.assign(o.show, opts.show);
    return this.add({ kind: 'npc', outfit: o, x, z, yaw, name: opts.name, home: { x, z }, talkT: 0, y: this.city.groundAt(x, z, 2) });
  }

  rebuildGrid() {
    const g = this.grid; for (const v of g.values()) v.length = 0;
    for (const a of this.agents) { const k = Math.floor((a.x + GOFF) / GRID) * 1000 + Math.floor((a.z + GOFF) / GRID); let c = g.get(k); if (!c) g.set(k, c = []); c.push(a); }
  }
  near(x, z, r, out = [], filter = null) {
    out.length = 0; const i0 = Math.floor((x - r + GOFF) / GRID), i1 = Math.floor((x + r + GOFF) / GRID), j0 = Math.floor((z - r + GOFF) / GRID), j1 = Math.floor((z + r + GOFF) / GRID); const r2 = r * r;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const c = this.grid.get(i * 1000 + j); if (!c) continue; for (const a of c) if ((a.x - x) ** 2 + (a.z - z) ** 2 < r2 && (!filter || filter(a))) out.push(a); }
    return out;
  }
  // agents in front of a moving vehicle leap aside; returns how many were in the way
  dodgeVehicle(v, extra = 0) {
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); const sp = Math.hypot(v.vel.x, v.vel.y); if (sp < 1.2) return 0;
    const reach = v.len / 2 + 1.5 + sp * 0.55; let n = 0;
    for (const a of this.near(v.pos.x + fx * reach * 0.5, v.pos.z + fz * reach * 0.5, reach * 0.6 + v.wid, this._dv || (this._dv = []))) {
      if (a.kind === 'rider' || a.dodge) continue;
      const rx = a.x - v.pos.x, rz = a.z - v.pos.z; const along = rx * fx + rz * fz; const side = rx * fz - rz * fx;
      if (along < -v.len / 2 || along > reach || Math.abs(side) > v.wid / 2 + 1.1 + extra) continue;
      const dir = side >= 0 ? 1 : -1; const s = 5 + sp * 0.25; a.dodge = { vx: fz * dir * s, vz: -fx * dir * s, t: 0.45 }; n++;
      if (along < v.len / 2 + 1) n += 2;
    }
    return n;
  }
  density(x, z, r = 3) { return this.near(x, z, r, this._tmp || (this._tmp = [])).length; }

  // move with nav-grid wall sliding
  step(a, vx, vz, dt) {
    const nx = a.x + vx * dt, nz = a.z + vz * dt; const c = this.city;
    if (c.navFree(nx, a.z)) a.x = nx; else a.vx = 0;
    if (c.navFree(a.x, nz)) a.z = nz; else a.vz = 0;
  }

  update(dt, ctx) {
    this.rebuildGrid();
    const { player, flow, time } = ctx; const tmp = this._n || (this._n = []);
    for (const a of this.agents) {
      let tx = 0, tz = 0, sp = 0, faceYaw = null;
      const an = a.anim;
      switch (a.kind) {
        case 'ped': {
          if (a.pause > 0) { a.pause -= dt; break; }
          const T = a.loop[a.idx]; const dx = T.x - a.x, dz = T.z - a.z; const d = Math.hypot(dx, dz);
          if (d < 0.8) { a.idx = (a.idx + a.dir + 4) % 4; if (this.rnd() < 0.15) a.pause = 1 + this.rnd() * 3; break; }
          tx = dx / d; tz = dz / d; sp = a.speed; break;
        }
        case 'shopper': {
          if (a.wait > 0) { a.wait -= dt; if (a.target === null) { faceYaw = a.yaw; } break; }
          if (!a.target) { const m = a.area; for (let k = 0; k < 6; k++) { const x = m.x0 + this.rnd() * (m.x1 - m.x0), z = m.z0 + this.rnd() * (m.z1 - m.z0); if (this.city.navFree(x, z)) { a.target = { x, z }; break; } } if (!a.target) { a.wait = 1; break; } }
          const dx = a.target.x - a.x, dz = a.target.z - a.z; const d = Math.hypot(dx, dz);
          if (d < 0.7) { a.target = null; a.wait = 2 + this.rnd() * 5; break; }
          tx = dx / d; tz = dz / d; sp = a.speed; break;
        }
        case 'idle': case 'npc': {
          a.talkT -= dt; const dx = a.home.x - a.x, dz = a.home.z - a.z; const d = Math.hypot(dx, dz);
          if (d > 0.3) { tx = dx / d; tz = dz / d; sp = a.follow ? Math.min(6, d * 1.6) : Math.min(1.2, d); }
          if (a.kind === 'npc' && a.lookAtPlayer && player) faceYaw = Math.atan2(player.pos.x - a.x, player.pos.z - a.z);
          an.cheer = damp(an.cheer, 0, 3, dt);
          break;
        }
        case 'protester': this.updateProtester(a, dt, ctx); continue;
        case 'rider': continue; // placed by traffic
      }
      if (a.dodge) { // jump out of a vehicle's way (no contact, ever)
        a.dodge.t -= dt; this.step(a, a.dodge.vx, a.dodge.vz, dt); an.cheer = 0.8; an.speed = 3; an.phase += dt * 9;
        a.y = this.city.baseGround(a.x, a.z); if (a.dodge.t <= 0) { a.dodge = null; an.cheer = 0; } continue;
      }
      // separation from neighbours and player
      let sx = 0, sz = 0; this.near(a.x, a.z, 0.9, tmp);
      for (const o of tmp) { if (o === a) continue; const dx = a.x - o.x, dz = a.z - o.z; const d = Math.hypot(dx, dz) || 0.01; sx += dx / d * (0.9 - d); sz += dz / d * (0.9 - d); }
      if (player) { const dx = a.x - player.pos.x, dz = a.z - player.pos.z; const d = Math.hypot(dx, dz); if (d < 1.0 && Math.abs(player.pos.y - a.y) < 1) { sx += dx / (d || 0.01) * (1.0 - d) * 3; sz += dz / (d || 0.01) * (1.0 - d) * 3; } }
      a.vx = damp(a.vx, tx * sp + sx * 2, 6, dt); a.vz = damp(a.vz, tz * sp + sz * 2, 6, dt);
      this.step(a, a.vx, a.vz, dt);
      const v = Math.hypot(a.vx, a.vz);
      if (faceYaw !== null) a.yaw = dampAngle(a.yaw, faceYaw, 4, dt); else if (v > 0.25) a.yaw = dampAngle(a.yaw, Math.atan2(a.vx, a.vz), 6, dt);
      an.speed = v; an.phase += dt * (v < 0.1 ? 0 : 2.4 + v * 1.6); an.sit = damp(an.sit, a.sitting ? 1 : 0, 3, dt);
      if (a.kind === 'idle' && a.talkT < 0) { a.talkT = 3 + this.rnd() * 6; an.cheer = 0.25; }
      a.y = this.city.baseGround(a.x, a.z);
    }
  }

  // ---- protesters ----
  spawnProtester(x, z, target, ctx) {
    const r = this.rnd; const o = outfit('civ', r); o.show.hat = r() < 0.92;
    const a = this.add({ kind: 'protester', outfit: o, x, z, yaw: 0, state: 'arrive', target, ring: 1.6 + r() * 5.5, ang: r() * Math.PI * 2, speed: 3.4 + r() * 1.6, sitWant: false, timer: 0 });
    if (a) this.ringFor(a);
    return a;
  }
  ringFor(a) {
    const r = this.rnd;
    if (a.target.kind === 'officer') a.ring = 0.9 + r() * 1.5;
    if (a.target.sit) { a.ring = 2.4 + r() * 3.2; a.sitWant = r() < 0.7; }
  }
  updateProtester(a, dt, ctx) {
    const an = a.anim; const tmp = this._n2 || (this._n2 = []);
    let tx = 0, tz = 0, sp = 0; let faceYaw = null;
    const T = a.target ? a.target.get() : null;
    if (a.state === 'leave') {
      const dx = a.leaveTo.x - a.x, dz = a.leaveTo.z - a.z; const d = Math.hypot(dx, dz);
      if (d < 1.5 || a.timer > 40) { a.dead = true; return; }
      a.timer += dt; const f = this.nav.lineFree(a.x, a.z, a.leaveTo.x, a.leaveTo.z) ? null : ctx.flowAway;
      tx = dx / d; tz = dz / d; sp = 1.6;
    } else if (T) {
      const gx = T.x + Math.cos(a.ang) * a.ring, gz = T.z + Math.sin(a.ang) * a.ring;
      const dx = gx - a.x, dz = gz - a.z; const d = Math.hypot(dx, dz);
      const dT = Math.hypot(T.x - a.x, T.z - a.z);
      if (dT > 14 && ctx.flow && a.target.kind === 'player') {
        const dir = ctx.flow.dir(a.x, a.z, this._dir); if (dir) { tx = dir.x; tz = dir.z; } else { tx = dx / d; tz = dz / d; }
        sp = a.speed;
      } else if (dT > 14) { // follow nav path occasionally
        if (!a.path || a.repath <= 0) { a.path = this.nav.findPath(a.x, a.z, gx, gz, 3000); a.repath = 2; }
        a.repath -= dt; const p = a.path && a.path[0];
        if (p) { const px = p.x - a.x, pz = p.z - a.z; const pd = Math.hypot(px, pz); if (pd < 1.2) a.path.shift(); tx = px / (pd || 1); tz = pz / (pd || 1); } else { tx = dx / d; tz = dz / d; }
        sp = a.speed;
      } else if (d > 0.6) { tx = dx / d; tz = dz / d; sp = Math.min(a.speed * 0.6, d * 1.5); a.state = 'mill'; }
      else { a.state = 'mill'; }
      if (a.state === 'mill' && d < 1.5) faceYaw = Math.atan2(T.x - a.x, T.z - a.z);
      if (a.target.kind === 'player' && a.state === 'mill') a.ang += dt * 0.05 * (a.slot % 2 ? 1 : -1);
    }
    // separation
    let sx = 0, sz = 0; this.near(a.x, a.z, 0.85, tmp);
    for (const o of tmp) { if (o === a) continue; const dx = a.x - o.x, dz = a.z - o.z; const d = Math.hypot(dx, dz) || 0.01; sx += dx / d * (0.85 - d); sz += dz / d * (0.85 - d); }
    const pl = ctx.player; if (pl) { const dx = a.x - pl.pos.x, dz = a.z - pl.pos.z; const d = Math.hypot(dx, dz); if (d < 0.9) { sx += dx / (d || 0.01) * (0.9 - d) * 3; sz += dz / (d || 0.01) * (0.9 - d) * 3; } }
    const sitting = a.sitWant && a.state === 'mill';
    const k = sitting ? 0 : 1;
    a.vx = damp(a.vx, (tx * sp + sx * 2.5) * k, 5, dt); a.vz = damp(a.vz, (tz * sp + sz * 2.5) * k, 5, dt);
    this.step(a, a.vx, a.vz, dt);
    const v = Math.hypot(a.vx, a.vz);
    if (faceYaw !== null && v < 1) a.yaw = dampAngle(a.yaw, faceYaw, 4, dt); else if (v > 0.25) a.yaw = dampAngle(a.yaw, Math.atan2(a.vx, a.vz), 8, dt);
    an.speed = v; an.phase += dt * (v < 0.1 ? 0 : 2.4 + v * 1.6);
    an.sit = damp(an.sit, sitting ? 1 : 0, 3, dt);
    an.cheer = damp(an.cheer, a.state === 'mill' && !sitting && v < 1.2 ? (a.chant ? 1 : 0.35) : sitting ? 0.2 : 0, 4, dt);
    a.y = this.city.baseGround(a.x, a.z);
  }

  cleanup(dt = 0, player = null) {
    for (let i = this.temp.length - 1; i >= 0; i--) { const a = this.temp[i]; a.leaveT -= dt; if (a.leaveT <= 0 && (!player || Math.hypot(a.x - player.pos.x, a.z - player.pos.z) > 25)) { a.dead = true; this.temp.splice(i, 1); } }
    for (let i = this.agents.length - 1; i >= 0; i--) if (this.agents[i].dead) this.remove(this.agents[i]);
  }
}
