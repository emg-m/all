// Military-police AI: patrols, perception (vision cones, hearing), states, chase via flow field, search, jeeps, drone, roadblocks
import * as THREE from 'three';
import { Crowd, outfit } from '../chars/body.js';
import { FlowField } from '../world/nav.js';
import { ROADS, RH } from '../world/city.js';
import { clamp, damp, dampAngle, angleDiff, mulberry32 } from '../engine/util.js';
import { canvas, toTex } from '../engine/textures.js';

const FOV = THREE.MathUtils.degToRad(35);
const BARKS = {
  suspicious: ['מה זה שם?', 'רגע…', 'שמעתי משהו', 'מי שם?'],
  chase: ['עצור!', 'הוא שם!', 'עצור, משטרה צבאית!', 'אל תזוז!', 'תפסו אותו!'],
  search: ['לאן הוא נעלם?', 'תבדקו בסמטאות', 'הוא חייב להיות פה', 'תחפשו מאחורי הפחים'],
  lost: ['איבדנו אותו', 'כאן סיור, אין קשר עין', 'הוא נעלם בין האנשים'],
  blocked: ['פנו את הדרך בבקשה!', 'תנו לעבור!', 'רבותיי, זוזו!', 'אי אפשר לזוז פה…'],
  stone: ['מה זה היה?', 'משהו נפל שם', 'בוא נבדוק שם'],
  arrest: ['תפסנו אותך!', 'זהו, נגמר'],
};

function iconTexture(ch, color) {
  const c = canvas(64, 64); const x = c.getContext('2d'); x.clearRect(0, 0, 64, 64);
  x.fillStyle = 'rgba(0,0,0,0.55)'; x.beginPath(); x.arc(32, 32, 26, 0, Math.PI * 2); x.fill();
  x.fillStyle = color; x.font = 'bold 44px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ch, 32, 35);
  return toTex(c, { repeat: false, srgb: true });
}

export class Police {
  constructor(scene, city, nav, traffic, people, geos, mats) {
    this.scene = scene; this.city = city; this.nav = nav; this.traffic = traffic; this.people = people; this.rnd = mulberry32(911);
    this.crowd = new Crowd(scene, 64, 'police', geos, mats);
    this.officers = []; this.jeeps = []; this.roadblocks = [];
    this.flow = new FlowField(nav, 520); this.flowT = 0; this.flowWanted = false;
    this.icons = { q: new THREE.SpriteMaterial({ map: iconTexture('?', '#ffd23a'), depthTest: false, transparent: true }), x: new THREE.SpriteMaterial({ map: iconTexture('!', '#ff3a2a'), depthTest: false, transparent: true }) };
    this.detection = 0; this.anySees = false; this.chasing = false; this.lastSeen = null; this.arrest = 0; this.barkCB = null; this.noiseEvents = [];
    this.makeDrone();
    this.tick = 0;
  }

  // ---------- spawning ----------
  spawnOfficer({ x, z, role = 'patrol', loop = null, guardYaw = 0, guardRadius = 3, tag = null, undercover = false }) {
    const o = { x, z, y: this.city.baseGround(x, z), yaw: guardYaw, outfit: undercover ? outfit('civ', this.rnd) : outfit('police', this.rnd), undercover, role, state: role === 'guard' ? 'guard' : 'patrol', loop, li: 0, path: null, repath: 0,
      sus: 0, target: null, searchT: 0, speed: 0, slow: 1, home: { x, z }, guardYaw, guardRadius, barkT: 0, seesPlayer: false, sawHide: false, tag, vx: 0, vz: 0, lookT: 0 };
    if (loop) { let best = 0, bd = 1e9; loop.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = i; } }); o.li = best; }
    if (undercover && o.outfit.boy) { o.outfit.boy = false; o.outfit.show = { ...o.outfit.show, hat: true, kippa: false, beard: true }; }
    o.crowd = undercover ? this.people.crowd : this.crowd;
    if (o.crowd.add(o) < 0) return null;
    o.icon = new THREE.Sprite(this.icons.q); o.icon.scale.set(0.55, 0.55, 1); o.icon.visible = false; o.icon.renderOrder = 10; this.scene.add(o.icon);
    this.officers.push(o); return o;
  }
  removeOfficer(o) { (o.crowd || this.crowd).remove(o); this.scene.remove(o.icon); const i = this.officers.indexOf(o); if (i >= 0) this.officers.splice(i, 1); }
  clearAll() { for (const o of [...this.officers]) this.removeOfficer(o); for (const j of this.jeeps) { this.scene.remove(j.mesh); const k = this.traffic.vehicles.indexOf(j); if (k >= 0) this.traffic.vehicles.splice(k, 1); } this.jeeps = []; this.clearRoadblocks(); this.drone.active = false; this.drone.mesh.visible = false; this.drone.light.visible = false; this.drone.cone.visible = false; }

  populate(count, extraLoops = []) {
    const loops = [...this.city.patrolLoops, ...extraLoops]; const r = this.rnd;
    for (let i = 0; i < count; i++) {
      const L = loops[i % loops.length]; const p = L[Math.floor(r() * L.length)];
      this.spawnOfficer({ x: p.x, z: p.z, role: 'patrol', loop: L });
    }
    // checkpoint & base guards
    const cp = this.city.landmarks.checkpoint; for (const g of cp.post) this.spawnOfficer({ x: g.x, z: g.z, role: 'guard', guardYaw: Math.PI / 2, tag: 'checkpoint' });
    const b = this.city.landmarks.base; this.spawnOfficer({ x: b.gate.x + 2, z: b.gate.z - 2, role: 'guard', guardYaw: 0, tag: 'base' });
    this.spawnOfficer({ x: b.gate.x - 3, z: b.gate.z - 2, role: 'guard', guardYaw: 0, tag: 'base' });
    if (this.city.baseLoop) for (let i = 0; i < 2; i++) { const p = this.city.baseLoop[i * 2]; this.spawnOfficer({ x: p.x, z: p.z, role: 'patrol', loop: this.city.baseLoop, tag: 'base' }); }
    // patrolling jeeps
    for (let i = 0; i < 2; i++) this.addJeep();
  }

  addJeep(chase = false, near = null) {
    let opts = {};
    if (near) { // nearest node far enough from player
      let best = null, bd = 1e9; for (let i = 0; i < ROADS.length; i++) for (let j = 0; j < ROADS.length; j++) { const d = Math.hypot(ROADS[i] - near.x, ROADS[j] - near.z); if (d > 70 && d < bd) { bd = d; best = [i, j]; } }
      if (best) opts = { i: best[0], j: best[1] };
    }
    const v = this.traffic.spawn('jeep', opts); v.police = true; v.chaseMode = chase; v.crew = 2; v.dismountT = 0; this.jeeps.push(v); return v;
  }

  // ---------- drone ----------
  makeDrone() {
    const g = new THREE.Group(); const mat = new THREE.MeshStandardMaterial({ color: 0x2a2d30, metalness: 0.6, roughness: 0.4 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.15, 0.5), mat); g.add(body);
    this.rotors = [];
    for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.6), mat); arm.position.set(x / 2, 0, z / 2); arm.rotation.y = Math.atan2(x, z); g.add(arm);
      const rot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.01, 12), new THREE.MeshBasicMaterial({ color: 0x444444, transparent: true, opacity: 0.4 })); rot.position.set(x, 0.08, z); g.add(rot); this.rotors.push(rot);
    }
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.05), new THREE.MeshBasicMaterial({ color: 0xff2020 })); led.position.set(0, -0.08, 0.25); g.add(led); this.droneLed = led;
    const light = new THREE.SpotLight(0xeef4ff, 0, 45, 0.32, 0.5, 1.2); light.castShadow = false; this.scene.add(light); this.scene.add(light.target);
    const coneGeo = new THREE.ConeGeometry(6.5, 20, 24, 1, true); coneGeo.translate(0, -10, 0);
    const cone = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: 0xdfe8ff, transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    this.scene.add(g); this.scene.add(cone);
    g.visible = false; cone.visible = false; light.visible = false;
    this.drone = { mesh: g, light, cone, active: false, pos: new THREE.Vector3(), target: new THREE.Vector3(), t: 0, sees: false, h: 20 };
  }
  updateDrone(dt, ctx) {
    const D = this.drone; const want = ctx.stars >= 3 || ctx.forceDrone || (this.dronePatrol && ctx.droneFocus);
    if (want && !D.active) { D.active = true; const p = ctx.player.pos; D.pos.set(p.x + 80, 40, p.z + 80); }
    if (!want && D.active) { D.pos.y += dt * 8; if (D.pos.y > 60) D.active = false; }
    D.mesh.visible = D.cone.visible = D.light.visible = D.active;
    if (!D.active) { D.sees = false; return; }
    D.t += dt; const patrol = ctx.stars === 0 && this.dronePatrol && ctx.droneFocus; const focus = patrol ? ctx.droneFocus : (this.lastSeen || ctx.player.pos);
    const r = patrol ? 34 : this.anySees ? 3 : 12; D.target.set(focus.x + Math.cos(D.t * 0.4) * r, D.h, focus.z + Math.sin(D.t * 0.4) * r);
    D.pos.x = damp(D.pos.x, D.target.x, 0.9, dt); D.pos.z = damp(D.pos.z, D.target.z, 0.9, dt); D.pos.y = damp(D.pos.y, D.target.y, 0.6, dt);
    D.mesh.position.copy(D.pos); D.mesh.rotation.y += dt * 0.3; for (const rr of this.rotors) rr.rotation.y += dt * 60;
    D.mesh.position.y += Math.sin(D.t * 2) * 0.15; D.droneLed?.material.color.setHex(Math.sin(D.t * 8) > 0 ? 0xff2020 : 0x330000);
    const gx = D.pos.x + Math.sin(D.t * 1.3) * 2, gz = D.pos.z + Math.cos(D.t * 1.1) * 2;
    D.light.position.copy(D.pos); D.light.target.position.set(gx, 0, gz); D.light.intensity = 900 * (0.4 + ctx.night);
    D.cone.position.copy(D.pos); D.cone.lookAt(gx, 0, gz); D.cone.rotateX(-Math.PI / 2); D.cone.scale.set(1, D.pos.y / 20, 1);
    // detection: player inside spotlight footprint and not under cover / hidden / in crowd
    const p = ctx.player.pos; const dh = Math.hypot(p.x - gx, p.z - gz);
    D.sees = false;
    if (dh < 6.5 && !ctx.player.hidden && !ctx.underCover && ctx.crowdDensity < 4) D.sees = this.city.los(D.pos.x, D.pos.y - 0.5, D.pos.z, p.x, p.y + 1.2, p.z, 1.5);
    D.footprint = { x: gx, z: gz, r: 6.5 };
  }

  // ---------- roadblocks ----------
  addRoadblock(near) {
    let best = null, bd = 1e9;
    for (const x of ROADS) for (const z of ROADS) { const d = Math.hypot(x - near.x, z - near.z); if (d > 40 && d < 120 && d < bd && !this.roadblocks.some(r => r.x === x && r.z === z)) { bd = d; best = { x, z }; } }
    if (!best) return;
    const m = new THREE.Group(); const lib = this.city.lib;
    for (const [dx, dz, ry] of [[0, -RH - 3.5, Math.PI / 2], [0, RH + 3.5, Math.PI / 2], [-RH - 3.5, 0, 0], [RH + 3.5, 0, 0]]) {
      const j = new THREE.Mesh(lib.jersey, this.city.M.jersey); j.position.set(best.x + dx, 0, best.z + dz); j.rotation.y = ry; j.scale.z = 1.4; j.castShadow = true; m.add(j);
    }
    this.scene.add(m);
    const guards = [this.spawnOfficer({ x: best.x + 3, z: best.z + 3, role: 'guard', guardYaw: Math.atan2(near.x - best.x, near.z - best.z), tag: 'roadblock' }), this.spawnOfficer({ x: best.x - 3, z: best.z - 3, role: 'guard', guardYaw: Math.atan2(near.x - best.x, near.z - best.z) + 0.6, tag: 'roadblock' })];
    this.roadblocks.push({ ...best, mesh: m, guards });
  }
  clearRoadblocks(force = false) { const keep = []; for (const r of this.roadblocks) { if (r.perm && !force) { keep.push(r); continue; } this.scene.remove(r.mesh); for (const g of r.guards) if (g) this.removeOfficer(g); } this.roadblocks = keep; }

  // ---------- events ----------
  noise(x, z, radius, kind = 'noise') { this.noiseEvents.push({ x, z, radius, kind }); }
  bark(o, type) { if (o.barkT > 0 || !this.barkCB) return; o.barkT = 4 + this.rnd() * 3; const arr = BARKS[type]; this.barkCB(o, arr[Math.floor(this.rnd() * arr.length)], type); }

  // officers leap out of a vehicle's path (never touched)
  dodgeVehicle(v) {
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); const sp = Math.hypot(v.vel.x, v.vel.y); if (sp < 1.2) return 0; const reach = v.len / 2 + 1.5 + sp * 0.55; let n = 0;
    for (const o of this.officers) {
      const rx = o.x - v.pos.x, rz = o.z - v.pos.z; if (Math.abs(rx) > 20 || Math.abs(rz) > 20) continue; const along = rx * fx + rz * fz; const side = rx * fz - rz * fx;
      if (along < -v.len / 2 || along > reach || Math.abs(side) > v.wid / 2 + 1.1) continue;
      const dir = side >= 0 ? 1 : -1; const push = Math.min(1, (v.wid / 2 + 1.2 - Math.abs(side))) ; const nx = o.x + fz * dir * push, nz = o.z - fx * dir * push;
      if (this.city.navFree(nx, nz)) { o.x = nx; o.z = nz; } o.speed = 3; n++; if (along < v.len / 2 + 1) n += 2;
      if (o.state !== 'chase' && o.state !== 'search') { o.sus = Math.max(o.sus, 0.5); o.state = 'suspicious'; o.target = { x: v.pos.x, z: v.pos.z }; this.bark(o, 'suspicious'); }
    }
    return n;
  }

  // ---------- perception ----------
  canSee(o, ctx, dt) {
    const P = ctx.player; const p = P.pos; if (ctx.invisible) return 0; const dx = p.x - o.x, dz = p.z - o.z; const d = Math.hypot(dx, dz);
    const chasing = o.state === 'chase';
    let range = (ctx.night > 0.5 ? (ctx.lit ? 24 : 13) : 30) * (ctx.weather || 1); if (P.anim.crouch > 0.5) range *= 0.72; if (ctx.disguised && !chasing) range *= 0.8;
    if (ctx.purim && !chasing) range *= 0.72; range *= ctx.diffRange || 1; if (o.undercover && !chasing) range = Math.min(range, 20);
    if (chasing) range *= 1.3;
    const veh = P.vehicle;
    if (veh) {
      if (veh.T.open) range *= 1.1;
      else if (!chasing && ctx.stars === 0 && !(ctx.reckless > 0.6 && d < 28)) return d < 4.5 && veh.speed < 2.5 && this.city.los(o.x, o.y + 1.65, o.z, p.x, p.y + 1.2, p.z) ? 0.6 : 0; // can't tell who's behind the windscreen
      else range *= 1.5;
    }
    if (d > range) return 0;
    const ang = Math.abs(angleDiff(o.yaw, Math.atan2(dx, dz))); const fov = chasing ? FOV * 1.8 : FOV;
    if (ang > fov && d > 1.6) return 0;
    if (P.hidden && !veh) { if (P.hidden.full) return o.sawHide && d < 8 ? 1 : 0; if (d > 3.5) return 0; }
    if (ctx.crowdDensity >= 4 && !(chasing && d < 4)) { if (d > 6) return 0; }
    if (!this.city.los(o.x, o.y + 1.65, o.z, p.x, p.y + (P.anim.crouch > 0.5 ? 0.9 : 1.4), p.z)) return 0;
    // visibility 0..1
    let v = 1 - d / range * 0.6; if (ctx.crowdDensity >= 2) v *= 0.6;
    if (ctx.blendFactor) { const k = ctx.blendFactor(o); if (k < 0.3 && !chasing && d > 8) return 0; v *= k; }
    return v;
  }

  update(dt, ctx) {
    this.tick++; const P = ctx.player; const p = P.pos;
    let maxSus = 0; let sees = false; let arrestNear = false;
    const tmp = this._tmp || (this._tmp = []);
    // flow field toward player when chasing
    this.flowT -= dt;
    if (this.chasing && this.flowT <= 0) { this.flow.compute(p.x, p.z); this.flowT = 0.45; }
    const noise = this.noiseEvents; this.noiseEvents = [];
    if (P.noise > 0) noise.push({ x: p.x, z: p.z, radius: P.noise * (ctx.night > 0.5 ? 1.1 : 1), kind: 'player' });

    for (let idx = 0; idx < this.officers.length; idx++) {
      const o = this.officers[idx]; o.barkT -= dt; o.lookT -= dt;
      // perception (staggered)
      if ((this.tick + idx) % 3 === 0) o.vis = ctx.civilian && ctx.stars === 0 && !ctx.suspiciousAct && !(ctx.reckless > 0.6) ? 0 : this.canSee(o, ctx, dt);
      const vis = o.vis || 0; o.seesPlayer = vis > 0;
      if (vis > 0) {
        sees = true; this.lastSeen = { x: p.x, z: p.z, t: ctx.time };
        if (o.state !== 'chase') {
          const dist = Math.hypot(p.x - o.x, p.z - o.z);
          const rate = (ctx.stars > 0 ? 2.5 : 1.0) * vis * (dist < 6 ? 3 : 1) * (o.undercover && dist < 12 ? 1.6 : 1) * (ctx.diffSus || 1) * (ctx.disguised ? 0.45 : 1) * (P.sprinting ? 1.6 : 1) * (ctx.suspiciousAct ? 1.5 : 1);
          o.sus = Math.min(1, o.sus + rate * dt * 0.9);
          if (o.state !== 'suspicious') { o.state = 'suspicious'; this.bark(o, 'suspicious'); }
          o.target = { x: p.x, z: p.z };
          if (o.sus >= 1) this.startChase(o);
        } else o.target = { x: p.x, z: p.z };
        if (P.hidden && !P.hidden.full) o.sawHide = true;
        if (P.hidden && P.hidden.full && Math.hypot(p.x - o.x, p.z - o.z) < 6) o.sawHide = true;
      } else {
        if (o.state === 'suspicious') { o.sus = Math.max(0, o.sus - dt * 0.18); if (o.sus <= 0 && !o.target) o.state = 'return'; }
        else o.sus = Math.max(0, o.sus - dt * 0.3);
      }
      if (ctx.alertAll && o.state !== 'chase' && o.role !== 'guard' && Math.hypot(p.x - o.x, p.z - o.z) < 90) { o.state = 'search'; o.target = this.lastSeen ? { ...this.lastSeen } : { x: p.x, z: p.z }; o.searchT = 25; }
      // hearing
      if (o.state !== 'chase') for (const n of noise) {
        const d = Math.hypot(n.x - o.x, n.z - o.z);
        if (d < n.radius) {
          if (n.kind === 'stone') { o.state = 'suspicious'; o.target = { x: n.x, z: n.z }; o.sus = Math.max(o.sus, 0.35); o.distracted = 6; this.bark(o, 'stone'); }
          else if (o.state === 'patrol' || o.state === 'guard' || o.state === 'return') { o.state = 'suspicious'; o.target = { x: n.x + (this.rnd() - 0.5) * 4, z: n.z + (this.rnd() - 0.5) * 4 }; o.sus = Math.max(o.sus, 0.25); this.bark(o, 'suspicious'); }
        }
      }
      maxSus = Math.max(maxSus, o.state === 'chase' ? 1 : o.sus);
      this.think(o, dt, ctx);
      if (o.state === 'chase' && Math.hypot(p.x - o.x, p.z - o.z) < (P.vehicle ? (P.vehicle.speed < 1.5 ? P.vehicle.wid / 2 + 1.5 : 0) : 1.35) && Math.abs(p.y - o.y) < 1.6 && !P.ladder && !(P.hidden && P.hidden.full && !o.sawHide)) arrestNear = true;
    }
    // drone
    this.updateDrone(dt, ctx);
    if (this.drone.sees && ctx.stars === 0) { this.drone.seeT = (this.drone.seeT || 0) + dt; if (this.drone.seeT < 1.6) this.drone.sees = false; } else if (!this.drone.sees) this.drone.seeT = 0;
    if (this.drone.sees) { sees = true; this.lastSeen = { x: p.x, z: p.z, t: ctx.time }; if (!this.chasing) { const o = this.nearestOfficer(p, 120); if (o) this.startChase(o); } }
    this.anySees = sees; this.detection = maxSus;
    // global chase status
    this.chasing = this.officers.some(o => o.state === 'chase');
    if (arrestNear) this.arrest = Math.min(1, this.arrest + dt / 0.85); else this.arrest = Math.max(0, this.arrest - dt * 1.5);
    this.updateJeeps(dt, ctx); this.ambient(dt, ctx);
    // render
    this.crowd.update(ctx.camPos, dt, 90, 200);
    for (const o of this.officers) {
      const show = o.state === 'suspicious' || o.state === 'chase' || o.state === 'search';
      o.icon.visible = show && !o.hidden && (!o.undercover || o.state === 'chase'); if (show) { o.icon.material = o.state === 'chase' ? this.icons.x : this.icons.q; o.icon.position.set(o.x, o.y + 2.35 + Math.sin(ctx.time * 5) * 0.05, o.z); }
    }
  }

  nearestOfficer(p, maxD) { let best = null, bd = maxD; for (const o of this.officers) { const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < bd && o.role !== 'guard') { bd = d; best = o; } } return best; }
  startChase(o) {
    if (o.state !== 'chase') this.bark(o, 'chase');
    o.state = 'chase'; o.sus = 1;
    if (!this.chasing) { this.chasing = true; this.flowT = 0; this.onChaseStart?.(o); }
    // radio: nearby officers join
    for (const q of this.officers) if (q !== o && q.state !== 'chase' && Math.hypot(q.x - o.x, q.z - o.z) < 45 && (q.role !== 'guard' || Math.hypot(q.x - q.home.x, q.z - q.home.z) < 30)) { q.state = 'chase'; q.sus = 1; }
  }
  loseTrack() { // called by wanted system when the player has escaped sight long enough
    for (const o of this.officers) if (o.state === 'chase') { o.state = 'search'; o.target = this.lastSeen ? { x: this.lastSeen.x, z: this.lastSeen.z } : null; o.searchT = 18 + this.rnd() * 10; o.path = null; this.bark(o, 'lost'); }
    this.chasing = false;
  }
  calmDown() { for (const o of this.officers) { if (o.state === 'chase' || o.state === 'search' || o.state === 'suspicious') { o.state = 'return'; o.sus = 0; o.path = null; } o.sawHide = false; } this.lastSeen = null; }

  // ---------- behaviour ----------
  moveTo(o, tx, tz, speed, dt, ctx) {
    const dx = tx - o.x, dz = tz - o.z; const d = Math.hypot(dx, dz); if (d < 0.35) { o.speed = damp(o.speed, 0, 8, dt); return true; }
    let mx = dx / d, mz = dz / d;
    if (!this.nav.lineFree(o.x, o.z, tx, tz)) {
      if (!o.path || o.repath <= 0 || o.pathGoal?.x !== tx || o.pathGoal?.z !== tz) {
        if (this.nav.budget < 30000) { o.path = this.nav.findPath(o.x, o.z, tx, tz, 8000); o.pathGoal = { x: tx, z: tz }; }
        o.repath = 1.5 + this.rnd();
      }
      o.repath -= dt;
      const n = o.path && o.path[0];
      if (n) { const px = n.x - o.x, pz = n.z - o.z; const pd = Math.hypot(px, pz); if (pd < 0.8 && o.path.length > 1) o.path.shift(); mx = px / (pd || 1); mz = pz / (pd || 1); }
    }
    this.steer(o, mx, mz, speed, dt, ctx); return false;
  }
  steer(o, mx, mz, speed, dt, ctx) {
    // protester crowd slows / blocks
    const near = this.people.near(o.x, o.z, 1.6, this._pn || (this._pn = []), a => a.kind === 'protester');
    o.slow = clamp(1 - near.length * 0.17, 0.06, 1); o.blocked = near.length >= 5;
    if (o.blocked && (o.state === 'chase' || o.state === 'search')) this.bark(o, 'blocked');
    // separation from civilians & protesters (physical)
    let sx = 0, sz = 0; const ns = this.people.near(o.x, o.z, 0.9, this._pn2 || (this._pn2 = []));
    for (const a of ns) { const dx = o.x - a.x, dz = o.z - a.z; const d = Math.hypot(dx, dz) || 0.01; sx += dx / d * (0.9 - d); sz += dz / d * (0.9 - d); }
    for (const q of this.officers) { if (q === o) continue; const dx = o.x - q.x, dz = o.z - q.z; const d2 = dx * dx + dz * dz; if (d2 < 0.64 && d2 > 0) { const d = Math.sqrt(d2); sx += dx / d * (0.8 - d); sz += dz / d * (0.8 - d); } }
    const sp = speed * o.slow;
    o.vx = damp(o.vx, mx * sp + sx * 3, 8, dt); o.vz = damp(o.vz, mz * sp + sz * 3, 8, dt);
    const nx = o.x + o.vx * dt, nz = o.z + o.vz * dt;
    if (this.city.navFree(nx, o.z)) o.x = nx; if (this.city.navFree(o.x, nz)) o.z = nz;
    ctx.traffic && this.traffic.pushOut(o, 0.3);
    o.speed = Math.hypot(o.vx, o.vz);
    if (o.speed > 0.3) o.yaw = dampAngle(o.yaw, Math.atan2(o.vx, o.vz), 7, dt);
  }

  think(o, dt, ctx) {
    const P = ctx.player.pos; o.y = this.city.baseGround(o.x, o.z); const an = o.anim;
    switch (o.state) {
      case 'patrol': {
        if (!o.loop) { o.state = 'guard'; break; }
        const t = o.loop[o.li]; if (this.moveTo(o, t.x, t.z, 1.35, dt, ctx)) { o.li = (o.li + 1) % o.loop.length; o.lookT = this.rnd() < 0.25 ? 2.5 : 0; }
        if (o.lookT > 0) { o.speed = 0; o.yaw += Math.sin(ctx.time * 1.3 + o.slot) * dt * 0.8; }
        break;
      }
      case 'guard': {
        this.moveTo(o, o.home.x, o.home.z, 1.3, dt, ctx);
        if (o.speed < 0.2) o.yaw = dampAngle(o.yaw, o.guardYaw + Math.sin(ctx.time * 0.5 + o.slot) * 0.9, 2, dt);
        break;
      }
      case 'suspicious': {
        if (o.target) {
          const d = Math.hypot(o.target.x - o.x, o.target.z - o.z);
          if (o.vis > 0) { o.speed = damp(o.speed, 0, 6, dt); o.yaw = dampAngle(o.yaw, Math.atan2(P.x - o.x, P.z - o.z), 5, dt); if (Math.hypot(P.x - o.x, P.z - o.z) > 5) this.moveTo(o, o.target.x, o.target.z, 1.1, dt, ctx); }
          else if (d > 1.2) this.moveTo(o, o.target.x, o.target.z, 2.2, dt, ctx);
          else { o.target = null; o.searchT = 6; o.state = 'search'; }
        } else o.state = 'return';
        break;
      }
      case 'chase': {
        const d = Math.hypot(P.x - o.x, P.z - o.z);
        let mx = 0, mz = 0;
        if (d < 10 && this.nav.lineFree(o.x, o.z, P.x, P.z)) { mx = (P.x - o.x) / d; mz = (P.z - o.z) / d; }
        else if (this.flow.valid && this.lastSeen) { const dir = this.flow.dir(o.x, o.z, this._dir || (this._dir = { x: 0, z: 0 })); if (dir) { mx = dir.x; mz = dir.z; } }
        if (!this.anySees && this.lastSeen) { // run to last seen
          if (this.moveTo(o, this.lastSeen.x, this.lastSeen.z, 6.6, dt, ctx)) { o.state = 'search'; o.searchT = 15; o.target = null; }
        } else if (mx || mz) this.steer(o, mx, mz, d < 3 ? 4.2 : 5.5, dt, ctx);
        else this.moveTo(o, P.x, P.z, 7.2 * (ctx.diffSpeed || 1), dt, ctx);
        break;
      }
      case 'search': {
        o.searchT -= dt;
        if (!o.target || this.moveTo(o, o.target.x, o.target.z, o.rush ? 5.8 : 2.8, dt, ctx)) {
          o.rush = false;
          const base = this.lastSeen || o.home; let tries = 0;
          do { o.target = { x: base.x + (this.rnd() - 0.5) * 36, z: base.z + (this.rnd() - 0.5) * 36 }; } while (!this.city.navFree(o.target.x, o.target.z) && ++tries < 10);
          o.lookT = 1.2;
        }
        if (o.lookT > 0) { o.yaw += dt * 1.8; o.speed = 0; }
        if (o.searchT <= 0) { o.state = 'return'; o.path = null; this.bark(o, 'lost'); }
        break;
      }
      case 'board': { // walk back to the jeep and get in
        const j = o.jeep; if (!j || this.jeeps.indexOf(j) < 0) { this.removeOfficer(o); return; }
        if (this.moveTo(o, j.pos.x, j.pos.z, 2.2, dt, ctx) || Math.hypot(j.pos.x - o.x, j.pos.z - o.z) < j.wid / 2 + 1.2) { j.crew = (j.crew || 0) + 1; this.onDoor?.(j); this.removeOfficer(o); return; }
        break;
      }
      case 'return': {
        const t = o.role === 'patrol' && o.loop ? o.loop[o.li] : o.home;
        if (this.moveTo(o, t.x, t.z, 1.6, dt, ctx)) o.state = o.role === 'patrol' ? 'patrol' : 'guard';
        o.sus = Math.max(0, o.sus - dt * 0.2);
        break;
      }
    }
    an.speed = o.speed; an.phase += dt * (o.speed < 0.1 ? 0 : 2.4 + o.speed * 1.55); an.crouch = 0;
    an.phone = damp(an.phone || 0, o.state === 'search' && o.lookT > 0 ? 1 : 0, 3, dt);
  }

  // ---------- jeeps: patrol -> respond (lane routing, sirens) -> arrive (direct) -> deployed (crew dismounts) -> recall -> leave ----------
  updateJeeps(dt, ctx) {
    const P = ctx.player.pos; const stars = ctx.stars; const inVeh = !!ctx.player.vehicle;
    const tgt = this.lastSeen ? { x: this.lastSeen.x, z: this.lastSeen.z } : stars > 0 ? { x: P.x, z: P.z } : null;
    for (const j of [...this.jeeps]) {
      j.mode = j.mode || 'patrol';
      const dP = Math.hypot(j.pos.x - P.x, j.pos.z - P.z);
      const n = this.people.near(j.pos.x, j.pos.z, 4.5, this._jn || (this._jn = []), a => a.kind === 'protester').length;
      j.surrounded = n >= 6; j.surroundedSlow = j.surrounded ? 0 : 1;
      if (stars === 0) {
        if (j.mode === 'respond' || j.mode === 'arrive' || j.mode === 'pursuit') { j.mode = j.extra ? 'leave' : 'patrol'; j.pursuit = false; j.ptarget = null; j.chase = null; this.traffic.rejoin(j); }
        if (j.mode === 'deployed') {
          const out = this.officers.filter(o => o.jeep === j);
          for (const o of out) if (o.state !== 'board') { o.state = 'board'; o.path = null; }
          j.recallT = (j.recallT || 0) + dt;
          if (!out.length || j.recallT > 40) { for (const o of out) this.removeOfficer(o); j.deployed = false; j.mode = j.extra ? 'leave' : 'patrol'; j.recallT = 0; this.traffic.rejoin(j); }
        }
        if (j.mode === 'leave' && dP > 90) { this.removeJeep(j); continue; }
      } else if (inVeh && stars >= 2 && dP < 160 && !j.surrounded && j.mode !== 'deployed') {
        if (j.mode !== 'pursuit') { j.mode = 'pursuit'; j.pursuit = true; j.ptarget = null; j.pts = []; }
      } else if (j.mode === 'pursuit') { // player left his vehicle: stop next to him and deploy
        j.mode = 'arrive'; j.pursuit = true;
      } else if ((j.dispatched || (stars >= 1 && dP < 110 && j.mode === 'patrol')) && j.mode !== 'deployed' && j.mode !== 'arrive' && j.mode !== 'respond' && tgt) {
        j.mode = 'respond'; j.chase = tgt; j.pts = []; this.traffic.rejoin(j); j.respondT = 0; j.bestD = undefined; this.onDispatch?.(j);
      }
      if (j.mode === 'respond' && tgt) {
        j.chase = tgt; j.respondT += dt; const dT = Math.hypot(j.pos.x - tgt.x, j.pos.z - tgt.z);
        if (j.bestD === undefined || dT < j.bestD - 2) { j.bestD = dT; j.noProg = 0; } else j.noProg = (j.noProg || 0) + dt;
        const rp = this.roadPoint(tgt); const clear = Math.hypot(j.pos.x - rp.x, j.pos.z - rp.z) < 90 && this.nav.lineFree(j.pos.x, j.pos.z, rp.x, rp.z);
        if (clear || dT < 14 || (j.noProg > 6 && dT < 50)) { j.mode = 'arrive'; j.pursuit = true; j.stuckT = 0; j.bestD = undefined; }
      }
      if (j.mode === 'arrive') {
        const t0 = tgt || { x: P.x, z: P.z }; const t = this.roadPoint(t0); j.ptarget = { x: t.x, z: t.z, vx: 0, vz: 0 };
        const dT = Math.hypot(j.pos.x - t.x, j.pos.z - t.z); j.stuckT = j.speed < 1.2 ? (j.stuckT || 0) + dt : 0;
        if (!this.nav.lineFree(j.pos.x, j.pos.z, t.x, t.z) && dT > 25 && j.stuckT < 0.5) { j.mode = 'respond'; j.pursuit = false; j.chase = t; this.traffic.rejoin(j); j.respondT = 0; }
        else if (dT < 7 || j.stuckT > 1.6) { j.mode = 'deployed'; j.pursuit = false; j.deployed = true; j.vel.set(0, 0); j.speed = 0; j.dropT = 0.3; j.recallT = 0; this.onDeploy?.(j); }
      }
      if (j.mode === 'deployed') {
        if (stars > 0 && j.crew > 0 && !j.surrounded) { j.dropT -= dt; if (j.dropT <= 0) { j.dropT = 0.55; this.dropCrew(j, ctx); } }
        // crew all out and the player got away: drive on to the new last-seen point with whoever is left
        if (stars > 0 && j.crew > 0 && tgt && Math.hypot(j.pos.x - tgt.x, j.pos.z - tgt.z) > 70) { j.deployed = false; j.mode = 'respond'; j.chase = tgt; this.traffic.rejoin(j); j.respondT = 0; }
      }
      j.sirens = j.mode === 'respond' || j.mode === 'arrive' || j.mode === 'pursuit' || (j.mode === 'deployed' && stars > 0);
    }
    this.traffic.flash(ctx.time, this.jeeps.some(j => j.sirens));
  }
  // closest point on the road network to p (where a jeep can actually stop)
  roadPoint(p) {
    const nx = ROADS.reduce((b, x) => Math.abs(x - p.x) < Math.abs(b - p.x) ? x : b, ROADS[0]), nz = ROADS.reduce((b, z) => Math.abs(z - p.z) < Math.abs(b - p.z) ? z : b, ROADS[0]);
    return Math.abs(nx - p.x) < Math.abs(nz - p.z) ? { x: nx + Math.sign(p.x - nx) * Math.min(RH - 1.5, Math.abs(p.x - nx)), z: p.z } : { x: p.x, z: nz + Math.sign(p.z - nz) * Math.min(RH - 1.5, Math.abs(p.z - nz)) };
  }
  dropCrew(j, ctx) {
    j.crew--; const side = j.crew % 2 ? 1 : -1; const fx = Math.sin(j.yaw), fz = Math.cos(j.yaw);
    let x = j.pos.x + fz * side * (j.wid / 2 + 0.6), z = j.pos.z - fx * side * (j.wid / 2 + 0.6);
    if (!this.city.navFree(x, z)) { x = j.pos.x - fz * side * (j.wid / 2 + 0.6); z = j.pos.z + fx * side * (j.wid / 2 + 0.6); }
    if (!this.city.navFree(x, z)) { x = j.pos.x - fx * (j.len / 2 + 0.7); z = j.pos.z - fz * (j.len / 2 + 0.7); }
    const o = this.spawnOfficer({ x, z, role: 'responder' }); if (!o) return;
    o.jeep = j; o.yaw = Math.atan2(x - j.pos.x, z - j.pos.z); this.onDoor?.(j);
    const p = ctx.player.pos; const see = this.city.los(x, 1.6, z, p.x, p.y + 1.2, p.z) && Math.hypot(p.x - x, p.z - z) < 40;
    if (see || this.chasing) { o.state = 'chase'; o.sus = 1; this.chasing = true; this.flowT = 0; }
    else { o.state = 'search'; o.target = this.lastSeen ? { x: this.lastSeen.x, z: this.lastSeen.z } : { x: p.x, z: p.z }; o.searchT = 45; o.rush = true; }
    this.bark(o, see ? 'chase' : 'search');
  }
  removeJeep(j) { this.scene.remove(j.mesh); const k = this.traffic.vehicles.indexOf(j); if (k >= 0) this.traffic.vehicles.splice(k, 1); const i = this.jeeps.indexOf(j); if (i >= 0) this.jeeps.splice(i, 1); for (const o of [...this.officers]) if (o.jeep === j) o.jeep = null; }
  // send a jeep towards `near`: reuse the nearest idle patrol jeep, or bring one in from the edge of the area
  dispatch(near, crew = 3) {
    let best = null, bd = 260;
    for (const j of this.jeeps) if (j.mode === 'patrol' || j.mode === 'leave' || !j.mode) { const d = Math.hypot(j.pos.x - near.x, j.pos.z - near.z); if (d < bd) { bd = d; best = j; } }
    if (!best) { if (this.jeeps.filter(j => j.extra).length >= 7) return null; best = this.addJeep(true, near); best.extra = true; }
    best.dispatched = true; best.crew = Math.max(best.crew || 0, crew); best.mode = 'patrol'; best.deployed = false; return best;
  }
  activeResponse(near) { return this.jeeps.filter(j => j.mode === 'respond' || j.mode === 'arrive' || j.mode === 'pursuit' || (j.mode === 'deployed' && Math.hypot(j.pos.x - near.x, j.pos.z - near.z) < 70)).length; }
  // keep a few foot patrols around the player so the streets feel watched
  ambient(dt, ctx) {
    this.ambT = (this.ambT || 0) - dt; if (this.ambT > 0) return; this.ambT = 2.5;
    const p = ctx.player.pos; let near = 0, amb = 0;
    for (const o of [...this.officers]) {
      const d = Math.hypot(o.x - p.x, o.z - p.z);
      if (o.ambient) { amb++; if (d > 230 && o.state !== 'chase') { this.removeOfficer(o); amb--; continue; } }
      if (o.role === 'patrol' && d < 120) near++;
    }
    const want = Math.max(1, (ctx.night > 0.5 ? 3 : 5) + Math.min(3, ctx.stars) + (ctx.ambientBonus || 0));
    if (near >= want || amb >= 16 || ctx.noAmbient) return;
    const loops = this.city.patrolLoops.filter(L => { const d = Math.hypot(L[0].x - p.x, L[0].z - p.z); return d > 60 && d < 140; });
    if (!loops.length) return; const L = loops[Math.floor(this.rnd() * loops.length)]; const k = Math.floor(this.rnd() * L.length); const q = L[k];
    if (Math.hypot(q.x - p.x, q.z - p.z) < 55) return;
    for (let i = 0; i < 2; i++) { const o = this.spawnOfficer({ x: q.x + i * 0.9, z: q.z + i * 0.6, role: 'patrol', loop: L }); if (o) { o.ambient = true; o.li = (k + 1) % L.length; } }
  }

  spawnResponders(n, near) {
    const r = this.rnd; let made = 0;
    for (let k = 0; k < 40 && made < n; k++) {
      const a = r() * Math.PI * 2, d = 45 + r() * 35; const x = near.x + Math.cos(a) * d, z = near.z + Math.sin(a) * d;
      if (!this.city.navFree(x, z) || this.city.ground[this.city.cellIndex(x, z)] > 2) continue;
      const o = this.spawnOfficer({ x, z, role: 'responder' }); if (o) { o.state = 'search'; o.target = { x: near.x, z: near.z }; o.searchT = 40; o.rush = true; made++; }
    }
  }
  dismissResponders(p) {
    for (const o of [...this.officers]) if (o.role === 'responder' && !o.jeep && o.state !== 'chase' && Math.hypot(o.x - p.x, o.z - p.z) > 35) this.removeOfficer(o);
    for (const j of [...this.jeeps]) if (j.extra && !j.deployed && Math.hypot(j.pos.x - p.x, j.pos.z - p.z) > 90) { this.scene.remove(j.mesh); this.traffic.vehicles.splice(this.traffic.vehicles.indexOf(j), 1); this.jeeps.splice(this.jeeps.indexOf(j), 1); }
  }

  // for the HUD minimap
  coneInfo() { return this.officers.filter(o => !o.undercover || o.state === 'chase').map(o => ({ x: o.x, z: o.z, yaw: o.yaw, state: o.state, range: o.state === 'chase' ? 30 : 22 })); }
}
