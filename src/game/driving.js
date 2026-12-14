// Player driving: enter/exit any vehicle, arcade physics with drift, collisions, pedestrians leaping aside (never hit)
import * as THREE from 'three';
import { clamp, damp } from '../engine/util.js';
import { computePose } from '../chars/body.js';

const COMPLAIN = ['היי! זה האוטו שלי!', 'בחור, לאן?! תחזיר את זה!', 'נו באמת… שוב?', 'רק תחזיר עם דלק מלא!', 'אני מתקשר לגיס שלי!', 'הנה, קח, רק בלי שריטות…'];
const JEEP_LINES = ['רגע… איפה הג\'יפ?!', 'מישהו לקח את הג\'יפ!', 'זה רכב צבאי! תעצור!'];

export class Driving {
  constructor(game) {
    this.g = game; this.v = null; this.lastImpactT = 0; this.reckless = 0; this.pinned = 0;
    // headlights of the player's vehicle (real light on the road at night)
    this.head = new THREE.SpotLight(0xfff0d0, 0, 55, 0.48, 0.5, 1.2); this.head.castShadow = false; game.scene.add(this.head); game.scene.add(this.head.target);
  }
  get active() { return !!this.v; }

  canEnter() { const P = this.g.player; if (P.hidden || P.ladder || P.mantle || P.pos.y > 1.2 || P.boarded) return null; return this.g.traffic.nearestEnterable(P.pos, 3.0); }

  enter(v) {
    const g = this.g, P = g.player, A = g.audio;
    if (v.hasDriver && !v.parked) { // driver steps out, protesting (no force involved)
      const side = -1; const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); const lx = -fz * side, lz = fx * side;
      if (v.rider) { const r = v.rider; v.rider = null; r.kind = 'npc'; r.home = { x: r.x + lx * 1.5, z: r.z + lz * 1.5 }; r.anim.ride = 0; r.talkT = 0; g.ui.bubble(r, COMPLAIN[Math.floor(Math.random() * COMPLAIN.length)], 'civ', 2600); r.leaveT = 20; g.people.temp.push(r); }
      else if (!v.police) { const x = v.pos.x + lx * (v.wid / 2 + 0.8), z = v.pos.z + lz * (v.wid / 2 + 0.8); const a = g.people.addNPC(x, z, v.yaw + Math.PI / 2); if (a) { a.home = { x: x + lx * 3, z: z + lz * 3 }; g.ui.bubble(a, COMPLAIN[Math.floor(Math.random() * COMPLAIN.length)], 'civ', 2600); a.leaveT = 20; g.people.temp.push(a); A.voice(3, 1, 7, 0.8); } }
      g.suspiciousAct(4); g.reportCrime(v.pos.x, v.pos.z, 'carjack', 1); v.stolen = true;
    }
    if (v.type === 'jeep') g.season?.offense('jeep');
    if (v.police) { const j = g.police.jeeps.indexOf(v); if (j >= 0) g.police.jeeps.splice(j, 1); v.police = false; v.sirens = false; if (g.wanted.stars < 2) g.wanted.set(2); g.ui.toast(JEEP_LINES[Math.floor(Math.random() * JEEP_LINES.length)], 'warn'); g.stolenJeep = v; }
    v.parked = false; v.abandoned = false; v.hasDriver = false; v.scripted = false; v.pursuit = false; v.pts = []; v.vel.set(Math.sin(v.yaw) * v.speed, Math.cos(v.yaw) * v.speed);
    this.v = v; P.vehicle = v; P.crouch = false; P.unhide();
    P.char.root.visible = !!v.T.open; A.door(v.T.open ? 'none' : 'car'); A.keys();
    g.ui.toast(`${v.name} · W/S נסיעה · A/D היגוי · רווח בלם יד · H צופר · F לרדת`);
  }

  // F while driving: brake to a stop automatically, then step out
  requestExit() { if (!this.v) return; this.wantExit = !this.wantExit || true; if (Math.hypot(this.v.vel.x, this.v.vel.y) > 3.2) this.g.ui.toast('בולם ויורד…'); }
  exit(force = false) {
    const g = this.g, P = g.player, v = this.v; if (!v) return false;
    const sp = Math.hypot(v.vel.x, v.vel.y); if (sp > 4 && !force) { g.ui.toast('צריך להאט כדי לרדת', 'warn'); return false; }
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); const lx = fz, lz = -fx; // left = -right; right=(-fz, fx)
    const tries = [[lx, lz, v.wid / 2 + 0.7], [-lx, -lz, v.wid / 2 + 0.7], [-fx, -fz, v.len / 2 + 0.8], [fx, fz, v.len / 2 + 0.8]];
    let spot = null;
    for (const [dx, dz, d] of tries) { const x = v.pos.x + dx * d, z = v.pos.z + dz * d; if (g.city.navFree(x, z) && !g.city.solidAt(x, 1, z)) { spot = { x, z }; break; } }
    if (!spot) spot = { x: v.pos.x + lx * (v.wid / 2 + 0.7), z: v.pos.z + lz * (v.wid / 2 + 0.7) };
    v.abandoned = true; v.speed = 0; v.vel.set(0, 0); v.mesh.rotation.set(0, v.yaw, 0);
    this.v = null; this.wantExit = false; P.vehicle = null; P.char.root.visible = true; P.anim.ride = 0; this.head.intensity = 0; this.head.visible = false;
    P.teleport(spot.x, spot.z, v.yaw); g.audio.door(v.T.open ? 'none' : 'car'); g.audio.setEngine(null);
    return true;
  }

  update(dt, active) {
    const g = this.g, v = this.v, P = g.player, inp = g.input, T = v.T, A = g.audio;
    let ax = active ? inp.moveAxis() : { x: 0, y: 0 }; let hand = active && inp.down('jump');
    if (this.wantExit) { const f0 = v.vel.x * Math.sin(v.yaw) + v.vel.y * Math.cos(v.yaw); ax = { x: ax.x, y: f0 > 0.5 ? -1 : f0 < -0.5 ? 1 : 0 }; hand = false; }
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    let fs = v.vel.x * fx + v.vel.y * fz; let lat = v.vel.x * fz - v.vel.y * fx; // forward & lateral (left positive)
    const k = g.city.cellIndex(v.pos.x, v.pos.z); const gr = k >= 0 ? g.city.ground[k] : 0; const rough = gr === 3 || gr === 5 ? 0.6 : 1;
    const maxF = T.max * rough * (v.damage > 3 ? 0.75 : 1), maxR = Math.min(7, T.max * 0.3);
    // throttle / brake / reverse
    if (ax.y > 0.05) { if (fs < -0.5) fs += 14 * dt * ax.y; else fs += T.accel * ax.y * dt * (1 - Math.max(0, fs) / maxF); }
    else if (ax.y < -0.05) { if (fs > 0.5) fs -= 16 * dt * -ax.y; else fs -= T.accel * 0.6 * -ax.y * dt * (1 - Math.max(0, -fs) / maxR); }
    else fs = damp(fs, 0, 0.35, dt);
    if (hand) fs = damp(fs, 0, 1.2, dt);
    fs -= fs * Math.abs(fs) * 0.0009 * dt * 60 * 0.016; // air drag
    // steering (yaw rate grows with speed, softened at high speed)
    const steerIn = -ax.x; v.steer = damp(v.steer, steerIn, 8, dt);
    const maxSteer = T.open ? 0.62 : 0.55; const sp = Math.abs(fs);
    const yawRate = (fs / T.wb) * Math.tan(v.steer * maxSteer * (1 / (1 + sp * 0.035))) * (hand ? 1.5 : 1);
    v.yaw += yawRate * dt;
    // grip: kill lateral speed (less with handbrake -> drift)
    const grip = hand ? 1.4 : T.open ? 12 : 7.5; lat *= Math.exp(-grip * dt);
    const nfx = Math.sin(v.yaw), nfz = Math.cos(v.yaw);
    v.vel.set(nfx * fs + nfz * lat, nfz * fs - nfx * lat);
    v.pos.x += v.vel.x * dt; v.pos.z += v.vel.y * dt;
    // collisions
    const imp1 = g.traffic.collideStatic(v); const [imp2, other] = g.traffic.collideVehicles(v); const imp = Math.max(imp1, imp2);
    this.lastImpactT -= dt;
    if (imp > 3.5 && this.lastImpactT <= 0) {
      this.lastImpactT = 0.35; A.crash(imp, 0); g.rig.shake = Math.min(2, imp * 0.12); g.police.noise(v.pos.x, v.pos.z, 10 + imp * 2, 'crash'); v.damage += imp / 10;
      if (other?.police) { if (g.wanted.stars < 2) g.wanted.set(2); g.police.lastSeen = { x: v.pos.x, z: v.pos.z, t: g.state.time }; }
      else if (imp > 7 && other && !other.parked) g.reportCrime(v.pos.x, v.pos.z, 'crash', 1);
      if (other && !other.parked && !other.police && !other.pursuit) { other.honkT = 0; other.blockedT = 2; A.horn(4, other.type); }
    }
    // people and officers jump aside; the vehicle brakes hard if someone is right in front
    const dodged = g.people.dodgeVehicle(v) + g.police.dodgeVehicle(v);
    if (dodged >= 2 && sp > 9) { this.scareT = (this.scareT || 0) + dt; if (this.scareT > 0.6) { this.scareT = -8; g.reportCrime(v.pos.x, v.pos.z, 'reckless', 1); } }
    if (dodged >= 2 && sp > 3) { const nf = damp(fs, 0, 3.5, dt); v.vel.set(nfx * nf + nfz * lat, nfz * nf - nfx * lat); }
    // ground height (curbs)
    v.pos.y = damp(v.pos.y, g.city.baseGround(v.pos.x, v.pos.z), 12, dt);
    // reckless driving near officers raises suspicion
    this.reckless = damp(this.reckless, (sp > 15 ? 1 : 0) + (imp > 3.5 ? 2 : 0) + (dodged ? 1 : 0), 2, dt);
    // visuals: body roll & pitch
    const accelF = (fs - (this._lastFs ?? fs)) / Math.max(dt, 1e-3); this._lastFs = fs;
    v.mesh.position.copy(v.pos); v.mesh.rotation.set(clamp(-accelF * 0.004, -0.06, 0.06), v.yaw, T.open ? clamp(-yawRate * sp * 0.04, -0.45, 0.45) : clamp(yawRate * sp * 0.012, -0.07, 0.07), 'YXZ');
    // player follows the seat
    const s = T.seat; P.pos.set(v.pos.x + nfx * s.z - nfz * s.x, v.pos.y, v.pos.z + nfz * s.z + nfx * s.x); P.yaw = v.yaw; P.speed = sp; P.vel.set(v.vel.x, 0, v.vel.y);
    P.noise = T.type === 'bicycle' ? 2 : 6 + sp * 0.6; P.sprinting = false; P.stamina = Math.min(1, P.stamina + dt * 0.2);
    P.anim.ride = T.open ? 1 : 0; P.anim.seatY = s.y; P.anim.pedal = T.pedal ? 1 : 0; P.anim.phase += dt * (T.pedal ? sp * 2.2 : 0); P.anim.speed = 0; P.anim.t += dt;
    P.char.root.visible = !!T.open; if (T.open) { P.char.root.position.copy(P.pos); P.char.root.rotation.set(0, v.yaw, v.mesh.rotation.z, 'YXZ'); P.char.apply(computePose(P.anim, P.char.pose)); }
    // headlights
    const night = g.env.night; const hl = this.head; hl.intensity = night > 0.15 ? 260 * Math.min(1, night * 1.5) : 0; hl.visible = hl.intensity > 0;
    if (hl.visible) { hl.position.set(v.pos.x + nfx * (v.len / 2), v.pos.y + 0.8, v.pos.z + nfz * (v.len / 2)); hl.target.position.set(v.pos.x + nfx * (v.len / 2 + 14), 0, v.pos.z + nfz * (v.len / 2 + 14)); }
    // horn
    if (active && inp.hit('horn')) { A.horn(0, v.type, 0.45); g.police.noise(v.pos.x, v.pos.z, 25, 'horn'); for (const a of g.people.near(v.pos.x, v.pos.z, 14, this._hn || (this._hn = []))) if (a.kind === 'ped' && Math.random() < 0.3) g.ui.bubble(a, ['נו, נו!', 'מה הרעש הזה?', 'שקט, יש פה ישיבה!'][Math.floor(Math.random() * 3)], 'civ', 1500); }
    // engine audio
    const gearSpan = T.max / 4; const gear = Math.min(3, Math.floor(sp / gearSpan)); const rpm = clamp((sp - gear * gearSpan) / gearSpan * 0.75 + 0.15 + (ax.y > 0 ? 0.1 : 0), 0, 1);
    A.setEngine({ type: v.type, rpm: v.type === 'scooter' ? clamp(sp / T.max + 0.1, 0, 1) : rpm, throttle: Math.max(0, ax.y), speed: sp, slip: Math.abs(lat) + (hand && sp > 6 ? 5 : 0) }, dt);
    v.speed = sp;
    return { speed: sp };
  }
}
