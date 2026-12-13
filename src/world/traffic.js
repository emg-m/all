// Vehicles: cars, buses and MP jeeps driving on the road grid (right-hand traffic)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROADS, RH } from './city.js';
import { makeBusSide, makeJeepSide } from '../engine/textures.js';
import { damp, dampAngle, mulberry32 } from '../engine/util.js';

const LANE = 2.3;
const ni = g => (g.index ? g.toNonIndexed() : g);
const merge = a => mergeGeometries(a.map(ni));
const box = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
const wheel = (x, z, r = 0.34, w = 0.24) => { const g = new THREE.CylinderGeometry(r, r, w, 14); g.rotateZ(Math.PI / 2); g.translate(x, r, z); return g; };

function carGeometry(type) {
  if (type === 'bus') return {
    body: merge([box(2.5, 2.6, 11.5, 0, 1.75, 0)]), glass: merge([box(2.52, 1.0, 9.6, 0, 2.35, -0.6), box(2.3, 1.3, 0.05, 0, 2.2, 5.76)]),
    wheels: merge([wheel(-1.1, 3.8, 0.5, 0.3), wheel(1.1, 3.8, 0.5, 0.3), wheel(-1.1, -3.6, 0.5, 0.3), wheel(1.1, -3.6, 0.5, 0.3)]),
    front: merge([box(0.3, 0.18, 0.05, -0.9, 0.85, 5.76), box(0.3, 0.18, 0.05, 0.9, 0.85, 5.76)]), rear: merge([box(0.3, 0.25, 0.05, -1.0, 0.95, -5.76), box(0.3, 0.25, 0.05, 1.0, 0.95, -5.76)]), len: 11.5, wid: 2.5 };
  if (type === 'jeep') return {
    body: merge([box(1.95, 1.0, 4.6, 0, 0.95, 0), box(1.9, 0.85, 2.7, 0, 1.85, -0.45), box(0.5, 0.5, 0.2, 0, 1.2, -2.4)]), glass: merge([box(1.8, 0.55, 0.05, 0, 1.95, 0.92), box(1.92, 0.45, 2.4, 0, 1.95, -0.5)]),
    wheels: merge([wheel(-0.92, 1.5, 0.4, 0.3), wheel(0.92, 1.5, 0.4, 0.3), wheel(-0.92, -1.5, 0.4, 0.3), wheel(0.92, -1.5, 0.4, 0.3)]),
    front: merge([box(0.25, 0.2, 0.05, -0.7, 1.05, 2.31), box(0.25, 0.2, 0.05, 0.7, 1.05, 2.31)]), rear: merge([box(0.2, 0.25, 0.05, -0.85, 1.05, -2.31), box(0.2, 0.25, 0.05, 0.85, 1.05, -2.31)]),
    bar: merge([box(0.5, 0.12, 0.25, -0.3, 2.34, -0.3)]), bar2: merge([box(0.5, 0.12, 0.25, 0.3, 2.34, -0.3)]), len: 4.6, wid: 1.95 };
  return {
    body: merge([box(1.8, 0.65, 4.3, 0, 0.62, 0), box(1.72, 0.12, 1.0, 0, 1.0, 1.55)]), glass: merge([box(1.6, 0.58, 2.2, 0, 1.22, -0.2)]),
    wheels: merge([wheel(-0.82, 1.35), wheel(0.82, 1.35), wheel(-0.82, -1.35), wheel(0.82, -1.35)]),
    front: merge([box(0.35, 0.12, 0.05, -0.6, 0.75, 2.16), box(0.35, 0.12, 0.05, 0.6, 0.75, 2.16)]), rear: merge([box(0.3, 0.12, 0.05, -0.65, 0.8, -2.16), box(0.3, 0.12, 0.05, 0.65, 0.8, -2.16)]), len: 4.3, wid: 1.8 };
}

const NB = ROADS.length;
const nodePos = (i, j) => ({ x: ROADS[i], z: ROADS[j] });

export class Traffic {
  constructor(scene, city) {
    this.scene = scene; this.city = city; this.vehicles = []; this.rnd = mulberry32(31);
    this.geo = { car: carGeometry('car'), bus: carGeometry('bus'), jeep: carGeometry('jeep') };
    this.mat = {
      glass: new THREE.MeshStandardMaterial({ color: 0x141a20, metalness: 0.9, roughness: 0.08 }),
      tire: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.85 }),
      head: new THREE.MeshStandardMaterial({ color: 0xdddddd, emissive: 0xfff4d6, emissiveIntensity: 0.2 }),
      tail: new THREE.MeshStandardMaterial({ color: 0x661111, emissive: 0xff2010, emissiveIntensity: 0.3 }),
      barBlue: new THREE.MeshStandardMaterial({ color: 0x1030aa, emissive: 0x2050ff, emissiveIntensity: 0 }),
      barRed: new THREE.MeshStandardMaterial({ color: 0xaa1010, emissive: 0xff2020, emissiveIntensity: 0 }),
    };
    const busTex = makeBusSide(Math.floor(this.rnd() * 90) + 1); const jeepTex = makeJeepSide();
    this.mat.bus = [new THREE.MeshStandardMaterial({ map: busTex, roughness: 0.4, metalness: 0.3 }), new THREE.MeshStandardMaterial({ color: 0xe9ece8, roughness: 0.4, metalness: 0.3 })];
    this.mat.jeepSide = new THREE.MeshStandardMaterial({ map: jeepTex, roughness: 0.6, metalness: 0.2 });
    this.mat.jeep = new THREE.MeshStandardMaterial({ color: 0x58603f, roughness: 0.6, metalness: 0.2 });
    // bus side decals
    this.busDecal = new THREE.PlaneGeometry(11.2, 2.8);
    this.jeepDecal = new THREE.PlaneGeometry(4.4, 2.0);
    this.spots = []; // for jeep headlights
  }

  makeMesh(type, color) {
    const G = this.geo[type]; const g = new THREE.Group();
    const paint = type === 'jeep' ? this.mat.jeep : type === 'bus' ? this.mat.bus[1] : new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.32 });
    const parts = [[G.body, paint], [G.glass, this.mat.glass], [G.wheels, this.mat.tire], [G.front, this.mat.head], [G.rear, this.mat.tail]];
    if (type === 'jeep') parts.push([G.bar, this.mat.barBlue], [G.bar2, this.mat.barRed]);
    for (const [geo, m] of parts) { const mesh = new THREE.Mesh(geo, m); mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh); }
    if (type === 'bus') for (const s of [-1, 1]) { const d = new THREE.Mesh(this.busDecal, this.mat.bus[0]); d.position.set(s * 1.26, 1.75, 0); d.rotation.y = s * Math.PI / 2; g.add(d); }
    if (type === 'jeep') for (const s of [-1, 1]) { const d = new THREE.Mesh(this.jeepDecal, this.mat.jeepSide); d.position.set(s * 0.985, 1.2, 0.2); d.rotation.y = s * Math.PI / 2; d.scale.y = 0.8; g.add(d); }
    this.scene.add(g); return g;
  }

  spawn(type = 'car', opts = {}) {
    const r = this.rnd; const cols = [0xd8d8d8, 0x202020, 0x8a1c1c, 0x1c3a6a, 0xc0c0c0, 0x2f4f3f, 0xe8e2d0, 0x5a5a60, 0x9a7a40];
    const v = { type, mesh: this.makeMesh(type, cols[Math.floor(r() * cols.length)]), speed: 0, maxSpeed: type === 'bus' ? 8 : type === 'jeep' ? 11 : 9 + r() * 3,
      pts: [], pos: new THREE.Vector3(), yaw: 0, blockedT: 0, honkT: 0, from: null, to: null, len: this.geo[type].len, wid: this.geo[type].wid, chase: null, stopped: false, parked: !!opts.parked, sirens: false, stopFor: 0 };
    if (opts.parked) { v.pos.set(opts.x, 0, opts.z); v.yaw = opts.ry || 0; v.speed = 0; }
    else {
      const i = opts.i ?? Math.floor(r() * NB), j = opts.j ?? Math.floor(r() * NB);
      const nb = this.neighbors(i, j); const [ni2, nj2] = nb[Math.floor(r() * nb.length)];
      v.from = [i, j]; v.to = [ni2, nj2]; this.planSegment(v, true);
      v.pos.set(v.pts[0].x, 0, v.pts[0].z); v.yaw = Math.atan2(v.pts[1].x - v.pts[0].x, v.pts[1].z - v.pts[0].z);
    }
    v.mesh.position.copy(v.pos); v.mesh.rotation.y = v.yaw;
    this.vehicles.push(v); return v;
  }

  neighbors(i, j) { const out = []; if (i > 0) out.push([i - 1, j]); if (i < NB - 1) out.push([i + 1, j]); if (j > 0) out.push([i, j - 1]); if (j < NB - 1) out.push([i, j + 1]); return out; }

  // append lane points from `from` to `to`, then a turn into next segment
  planSegment(v, first = false) {
    const A = nodePos(...v.from), B = nodePos(...v.to);
    const dx = Math.sign(B.x - A.x), dz = Math.sign(B.z - A.z); const rx = -dz, rz = dx; // right side
    const s = { x: A.x + dx * (RH + 1) + rx * LANE, z: A.z + dz * (RH + 1) + rz * LANE }, e = { x: B.x - dx * (RH + 1) + rx * LANE, z: B.z - dz * (RH + 1) + rz * LANE };
    if (first) v.pts.push(s);
    const L = Math.hypot(e.x - s.x, e.z - s.z); const n = Math.max(1, Math.floor(L / 20));
    for (let k = 1; k <= n; k++) v.pts.push({ x: s.x + (e.x - s.x) * k / n, z: s.z + (e.z - s.z) * k / n });
    // choose next
    let nb = this.neighbors(...v.to).filter(([a, b]) => !(a === v.from[0] && b === v.from[1]));
    if (!nb.length) nb = [v.from];
    let next;
    if (v.chase) { // pick neighbor that gets closer to the chase target
      next = nb.reduce((best, c) => { const p = nodePos(...c); const d = Math.hypot(p.x - v.chase.x, p.z - v.chase.z); return !best || d < best[1] ? [c, d] : best; }, null)[0];
    } else next = nb[Math.floor(this.rnd() * nb.length)];
    const C = nodePos(...next); const ex = Math.sign(C.x - B.x), ez = Math.sign(C.z - B.z); const r2x = -ez, r2z = ex;
    const s2 = { x: B.x + ex * (RH + 1) + r2x * LANE, z: B.z + ez * (RH + 1) + r2z * LANE };
    const straight = ex === dx && ez === dz; const uturn = ex === -dx && ez === -dz;
    let ctrl;
    if (straight) ctrl = { x: (e.x + s2.x) / 2, z: (e.z + s2.z) / 2 };
    else if (uturn) ctrl = { x: B.x, z: B.z };
    else ctrl = dz === 0 ? { x: s2.x, z: e.z } : { x: e.x, z: s2.z };
    for (let k = 1; k <= 4; k++) { const t = k / 4, u = 1 - t; v.pts.push({ x: u * u * e.x + 2 * u * t * ctrl.x + t * t * s2.x, z: u * u * e.z + 2 * u * t * ctrl.z + t * t * s2.z, turn: !straight }); }
    v.from = v.to; v.to = next;
  }

  update(dt, ctx) {
    const { player, isBlockedAt, night } = ctx;
    for (const v of this.vehicles) {
      if (v.parked || v.scripted) { v.mesh.position.copy(v.pos); v.mesh.rotation.y = v.yaw; continue; }
      if (v.pts.length < 6) this.planSegment(v);
      const tgt = v.pts[0]; const dx = tgt.x - v.pos.x, dz = tgt.z - v.pos.z; const d = Math.hypot(dx, dz);
      if (d < 1.2) { v.pts.shift(); continue; }
      const desiredYaw = Math.atan2(dx, dz);
      // obstacle check ahead
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); const look = 3 + v.speed * 0.9 + v.len / 2;
      let block = 0;
      const ahead = (x, z, w) => { const rx = x - v.pos.x, rz = z - v.pos.z; const along = rx * fx + rz * fz; const side = Math.abs(rx * fz - rz * fx); return along > 0 && along < look && side < v.wid / 2 + w; };
      if (player && player.pos.y < 1 && ahead(player.pos.x, player.pos.z, 0.6)) block = 2;
      for (const o of this.vehicles) { if (o === v) continue; if (ahead(o.pos.x, o.pos.z, o.wid / 2)) { const rel = Math.cos(o.yaw - v.yaw); if (rel > -0.2 || Math.hypot(o.pos.x - v.pos.x, o.pos.z - v.pos.z) < 7) { block = Math.max(block, 1); } } }
      if (isBlockedAt && isBlockedAt(v, ahead)) block = 3;
      v.stopFor = block;
      const target = block ? 0 : (tgt.turn ? Math.min(v.maxSpeed, 5) : v.maxSpeed) * (v.chase ? 1.25 : 1);
      v.speed = damp(v.speed, target, block ? 6 : 1.2, dt);
      if (block >= 2) { v.blockedT += dt; if (v.blockedT > 1.6 && v.honkT <= 0) { v.honkT = 3 + Math.random() * 3; ctx.onHonk?.(v); } } else v.blockedT = 0;
      v.honkT -= dt;
      v.yaw = dampAngle(v.yaw, desiredYaw, 3 + v.speed * 0.3, dt);
      v.pos.x += Math.sin(v.yaw) * v.speed * dt; v.pos.z += Math.cos(v.yaw) * v.speed * dt;
      v.mesh.position.copy(v.pos); v.mesh.rotation.y = v.yaw;
    }
    // lights
    this.mat.head.emissiveIntensity = 0.2 + night * 3; this.mat.tail.emissiveIntensity = 0.3 + night * 2;
  }

  // light bar flashing (jeeps)
  flash(time, on) {
    const a = on ? (Math.sin(time * 18) > 0 ? 6 : 0) : 0, b = on ? (Math.sin(time * 18) <= 0 ? 6 : 0) : 0;
    this.mat.barBlue.emissiveIntensity = a; this.mat.barRed.emissiveIntensity = b;
  }

  // vehicle footprint for collisions with player/agents
  pushOut(p, r = 0.35) {
    for (const v of this.vehicles) {
      const dx = p.x - v.pos.x, dz = p.z - v.pos.z; if (dx * dx + dz * dz > 50) continue;
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); let a = dx * fx + dz * fz, s = dx * fz - dz * fx;
      const hl = v.len / 2 + r, hw = v.wid / 2 + r; if (Math.abs(a) < hl && Math.abs(s) < hw && p.y < 2.2) {
        const pa = hl - Math.abs(a), ps = hw - Math.abs(s);
        if (pa < ps) a = Math.sign(a) * hl; else s = Math.sign(s) * hw;
        p.x = v.pos.x + a * fx + s * fz; p.z = v.pos.z + a * fz - s * fx;
      }
    }
  }
}
