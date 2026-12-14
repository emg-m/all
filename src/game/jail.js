// "כלא 4" — military prison gameplay: imprisonment, lock picking, searchlights, laundry-truck escape, serving the sentence
import * as THREE from 'three';
import { damp } from '../engine/util.js';

const PRISON_COLORS = { jacket: 0x3a4a63, trousers: 0x3a4a63, hat: 0x101010, belt: 0x3a4a63 };

export class Jail {
  constructor(game) {
    this.g = game; this.J = game.city.landmarks.jail; this.imprisoned = false; this.cell = 2; this.pick = 0; this.pickT = 0; this.alarm = false; this.buzzT = 0; this.escapeT = 0;
    this.lights = []; this.truck = null; this.ride = null; this.npcs = [];
    this.makeSearchlights();
  }

  makeSearchlights() {
    const g = this.g; const J = this.J; const Y = J.yard;
    for (let i = 0; i < J.towers.length; i++) {
      const t = J.towers[i];
      const spot = new THREE.SpotLight(0xfff4d8, 0, 60, 0.16, 0.5, 1.2); spot.position.set(t.x, t.y, t.z); spot.castShadow = false; g.scene.add(spot); g.scene.add(spot.target);
      const beam = new THREE.Mesh(new THREE.ConeGeometry(4.5, 1, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff4c8, transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      beam.geometry.translate(0, -0.5, 0); g.scene.add(beam);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(4.6, 24), new THREE.MeshBasicMaterial({ color: 0xfff1c0, transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending }));
      disc.rotation.x = -Math.PI / 2; g.scene.add(disc);
      this.lights.push({ t, spot, beam, disc, ph: i * 2.1, pos: new THREE.Vector3((Y.x0 + Y.x1) / 2, 0.2, (Y.z0 + Y.z1) / 2), r: 4.6 });
    }
  }

  populate() {
    const g = this.g, J = this.J, P = g.police;
    const yl = J.yardLoop;
    for (let i = 0; i < 2; i++) P.spawnOfficer({ x: yl[i * 2].x, z: yl[i * 2].z, role: 'patrol', loop: yl, tag: 'jail' });
    P.spawnOfficer({ x: J.corridor[0].x, z: J.corridor[0].z, role: 'patrol', loop: J.corridor, tag: 'jail' });
    P.spawnOfficer({ x: J.gate.x - 3, z: J.gate.z + 2, role: 'guard', guardYaw: 0, tag: 'jailgate' });
    P.spawnOfficer({ x: J.gate.x + 3, z: J.gate.z + 2, role: 'guard', guardYaw: 0, tag: 'jailgate' });
    P.spawnOfficer({ x: J.office.x, z: J.office.z + 1, role: 'guard', guardYaw: 0, tag: 'jail' });
    // prisoners in the yard and in cells
    const Y = J.yard; const people = g.people;
    for (const [x, z] of [[(Y.x0 + Y.x1) / 2 - 6, Y.z0 + 8], [(Y.x0 + Y.x1) / 2 + 7, Y.z0 + 14]]) for (const a of people.spawnGroup(x, z, 5, 1.5)) { Object.assign(a.outfit, PRISON_COLORS); a.outfit.show.hat = false; a.outfit.show.kippa = true; people.crowd.setColors(a); a.prisoner = true; }
    for (const c of J.cells) if (c.i !== this.cell && c.i % 2 === 1) { const a = people.addNPC(c.i === 3 ? c.x0 + 0.9 : c.x - 0.8, c.z - 0.6, c.i === 3 ? -Math.PI / 2 : 0, { colors: PRISON_COLORS, show: { hat: false, kippa: true } }); if (a) { a.prisoner = true; a.anim.sit = 1; this.npcs.push(a); if (c.i === 3) this.avrimi = a; } }
    // laundry truck, parked inside by the service gate
    const tr = J.truck; this.truck = g.traffic.spawn('truck', { parked: true, x: tr.x, z: tr.z, ry: tr.ry, color: 0xeeeeea }); this.truck.noEnter = true; this.truck.laundry = true;
  }

  get inside() { const p = this.g.player.pos, R = this.J.inside; return p.x > R.x0 && p.x < R.x1 && p.z > R.z0 && p.z < R.z1; }
  inCell() { const c = this.J.cells[this.cell]; const p = this.g.player.pos; return p.x > c.x0 && p.x < c.x1 && p.z > c.z0 && p.z < c.z1; }
  // player is behaving like an ordinary inmate: in his cell, not picking the lock
  legit() { return this.imprisoned && this.inCell() && this.pickT <= 0; }

  imprison({ story = false } = {}) {
    const g = this.g, J = this.J, c = J.cells[this.cell];
    if (g.driving.active) g.driving.exit(true);
    g.ui.fade(1);
    setTimeout(() => {
      for (const cc of J.cells) g.city.setDoor(cc.door, false);
      g.city.setGate(J.gates.main, false); g.city.setGate(J.gates.service, false);
      g.wanted.reset(); g.police.calmDown(); g.police.clearRoadblocks(); g.police.arrest = 0;
      for (const o of [...g.police.officers]) if (o.role === 'responder') g.police.removeOfficer(o);
      g.player.unhide(); g.player.setOutfit('prisoner'); g.player.teleport(c.x - 0.5, c.z, Math.PI); g.rig.yaw = 0; g.rig.pitch = -0.15;
      this.imprisoned = true; this.pick = 0; this.alarm = false; this.story = story; this.badMarks = 0;
      g.state.mode = 'play'; g.ui.hideArrest(); g.ui.showHUD(true); g.input.requestLock(); g.audio.door('metal');
      g.ui.fade(0); if (!story) { const S = g.season?.sentence; g.ui.banner('כלא 4', S ? `${S.days} ימי מחבוש` : 'התא נסגר מאחוריך'); setTimeout(() => g.ui.tip('כל לילה על הדרגש (E) = יום של העונש. התנהגות טובה = שחרור אחרי שני שליש. אפשר גם לברוח: לפרוץ את מנעול התא (החזק E ליד הדלת) כשאף שומר לא מסתכל – אבל זה יוסיף 10 ימים בשפיטה הבאה.'), 1500); }
    }, 700);
  }

  release() { // served the sentence
    const g = this.g; if (this.releasing || !this.imprisoned) return; this.releasing = true; g.ui.fade(1);
    setTimeout(() => {
      const S = g.season; const days = S?.sentence?.days; const early = S?.sentence && S.sentence.served < S.sentence.days;
      this.releasing = false; this.imprisoned = false; if (!S?.sentence) g.setTime(g.state.hours + 10); else g.setTime(9); S?.onRelease(); g.state.rep = Math.max(0, g.state.rep - 1); g.protest.reputation = g.state.rep;
      g.player.setOutfit('default'); g.player.teleport(this.J.release.x, this.J.release.z, 0); for (const cc of this.J.cells) g.city.setDoor(cc.door, false);
      g.ui.fade(0); g.ui.banner(early ? 'שחרור מוקדם!' : 'שוחררת', days ? (early ? 'ועדת שליש אישרה שחרור על התנהגות טובה' : `אחרי ${days} ימים בכלא 4`) : 'אחרי לילה ארוך בכלא 4'); g.ui.toast('מוניטין −1 · החבר\'ה דאגו לך'); g.save();
    }, 900);
  }

  escaped() {
    const g = this.g; this.imprisoned = false; this.pick = 0;
    g.ui.banner('ברחת מכלא 4!', this.alarm ? 'האזעקה צועקת מאחוריך' : 'אף אחד עוד לא שם לב'); g.audio.ui('complete');
    if (!this.story) { g.season?.onEscape(); g.state.rep += 1; g.protest.reputation = g.state.rep; g.ui.tip('בגדי האסיר בולטים מאוד. רוץ לאחד החברים (מסומנים במפה) כדי להחליף בגדים.'); }
    g.wanted.set(this.alarm ? 3 : 1);
  }

  // interactions offered by the jail (used by game.gatherInteract)
  interacts() {
    const out = []; const g = this.g, J = this.J;
    for (const c of J.cells) if (!c.door.open) out.push({ x: c.door.x, z: c.door.z, radius: 1.5, label: this.pickT > 0 ? `פורץ את המנעול… ${Math.round(this.pickOf(c) * 100)}%` : 'החזק E: לפרוץ את המנעול', hold: true, cell: c });
    if (this.imprisoned && !this.story) { const b = J.cells[this.cell].bunk; const S = this.g.season?.sentence; out.push({ x: b.x, z: b.z, radius: 1.4, label: S ? `לישון עד הבוקר · יום ${S.served + 1} מתוך ${S.days}` : 'לשכב על הדרגש ולחכות לשחרור', cb: () => (S ? this.sleep() : this.release()) }); }
    return out;
  }
  // one night on the bunk = one day of the sentence
  sleep() {
    const g = this.g, S = g.season; if (this.alarm) { g.ui.toast('אי אפשר לישון כשהאזעקה צועקת', 'warn'); return; }
    g.ui.fade(1); g.audio.ui('click');
    setTimeout(() => {
      S.advanceToMorning(7); const s = S.sentence; if (!s) { g.ui.fade(0); return; }
      const goodBehaviour = !this.badMarks; const third = Math.ceil(s.days * 2 / 3);
      if (s.served >= s.days || (goodBehaviour && s.served >= third)) { this.release(); return; }
      g.ui.fade(0); g.ui.toast(`🔔 בוקר בכלא 4 · עברו ${s.served} מתוך ${s.days} ימים${goodBehaviour ? ` · שחרור מוקדם אפשרי אחרי ${third}` : ''}`);
    }, 700);
  }
  pickOf(c) { return c === this.pickCell ? this.pick : 0; }

  update(dt) {
    const g = this.g, P = g.player, inp = g.input, J = this.J; const night = g.env.night;
    // searchlights sweep the yard
    const Y = J.yard; const T = g.state.time;
    for (const L of this.lights) {
      const u = (Math.sin(T * 0.23 + L.ph) * 0.5 + 0.5), v = (Math.sin(T * 0.37 + L.ph * 1.7) * 0.5 + 0.5);
      L.pos.set(Y.x0 + u * (Y.x1 - Y.x0), 0.25, Y.z0 + v * (Y.z1 - Y.z0) - 6);
      const vis = Math.max(0.15, night);
      L.spot.intensity = this.blackout ? 0 : 400 * night; L.beam.visible = L.disc.visible = !this.blackout; L.spot.target.position.copy(L.pos);
      const top = new THREE.Vector3(L.t.x, L.t.y, L.t.z); const len = top.distanceTo(L.pos);
      L.beam.position.copy(top); L.beam.scale.set(1, len, 1); L.beam.lookAt(L.pos); L.beam.rotateX(-Math.PI / 2); L.beam.material.opacity = 0.05 + 0.12 * night;
      L.disc.position.set(L.pos.x, 0.22, L.pos.z); L.disc.material.opacity = 0.12 + 0.35 * vis;
      // detection: anyone out of place inside the walls (or on them) caught in the beam
      if (!this.blackout && !this.legit() && this.insideOrOnWall() && !P.hidden && Math.hypot(P.pos.x - L.pos.x, P.pos.z - L.pos.z) < L.r) this.raiseAlarm('הזרקור תפס אותך!');
    }
    // lock picking (hold E next to a closed cell door)
    const it = g.curInteract; const holding = it && it.hold && inp.down('interact') && g.state.mode === 'play' && !g.ui.inDialog;
    if (holding) {
      if (this.pickCell !== it.cell) { this.pickCell = it.cell; this.pick = 0; }
      this.pick += dt / 5; this.pickT = 0.6; this.tickT = (this.tickT || 0) - dt; if (this.tickT <= 0) { this.tickT = 0.28; g.audio.pick(); g.police.noise(P.pos.x, P.pos.z, 4, 'pick'); }
      P.crouch = true;
      if (this.pick >= 1) { g.city.setDoor(it.cell.door, true); g.audio.door('metal'); g.ui.toast('הדלת נפתחה! עכשיו בשקט…'); this.pick = 0; this.onDoorOpen?.(it.cell); g.season?.onCellOpened(it.cell); if (this.imprisoned) this.badMarks = (this.badMarks || 0) + 1; }
    } else this.pickT = Math.max(0, this.pickT - dt);
    // laundry cart -> truck leaves through the service gate
    if (P.hidden?.laundry && !this.ride && this.truck) { this.ride = { t: 0, phase: 'wait' }; g.ui.toast('שקט… המשאית של המכבסה עומדת לצאת'); }
    if (this.ride) this.updateRide(dt);
    // escape check
    if (this.imprisoned && !this.inside && !P.boarded && P.pos.y < 3) this.escaped();
    // alarm buzzer
    if (this.alarm) { this.buzzT -= dt; if (this.buzzT <= 0 && this.inside) { this.buzzT = 2.2; g.audio.buzzer(0.12); } if (!this.imprisoned && !this.inside) this.alarm = g.wanted.stars > 0 && this.alarm; }
    // being seen out of place inside the walls (like the MP base)
    if (this.insideOrOnWall() && !this.legit() && g.police.anySees && g.wanted.stars < 3 && !P.boarded) this.raiseAlarm();
  }
  insideOrOnWall() { const p = this.g.player.pos, R = this.J.inside; return p.x > R.x0 - 1 && p.x < R.x1 + 1 && p.z > R.z0 - 1 && p.z < R.z1 + 1; }
  raiseAlarm(msg) {
    const g = this.g; if (this.imprisoned) this.badMarks = (this.badMarks || 0) + 1; if (!this.alarm) { this.alarm = true; g.audio.buzzer(0.15); if (msg) g.ui.toast(msg, 'warn'); }
    if (g.wanted.stars < 3) g.wanted.set(3);
    const o = g.police.nearestOfficer(g.player.pos, 120); if (o && !g.police.chasing) g.police.startChase(o);
  }

  updateRide(dt) {
    const g = this.g, P = g.player, R = this.ride, tr = this.truck, J = this.J;
    R.t += dt;
    if (R.phase === 'wait' && R.t > 3.5) {
      if (!P.hidden?.laundry) { this.ride = null; return; } // climbed out
      R.phase = 'drive'; R.t = 0; g.city.setGate(J.gates.service, true); P.boarded = tr; P.hidden = { full: true, label: 'בעגלת הכביסה', laundry: true }; P.char.root.visible = false; g.audio.door('car');
      tr.scripted = true; R.path = [{ x: J.service.x - 6, z: J.service.z }, { x: J.service.x - 18, z: J.service.z }, { x: J.service.x - 18, z: J.service.z + 30 }];
    }
    if (R.phase === 'drive') {
      const t = R.path[0]; const dx = t.x - tr.pos.x, dz = t.z - tr.pos.z; const d = Math.hypot(dx, dz);
      if (d < 1) R.path.shift();
      if (!R.path.length) { // arrived: hop out
        tr.speed = 0; R.phase = 'done'; P.boarded = null; P.hidden = null; P.char.root.visible = true; P.teleport(tr.pos.x + 2.6, tr.pos.z, 0); g.city.setGate(J.gates.service, false);
        g.ui.toast('קפצת מהמשאית. אף אחד לא ראה!'); this.ride = null;
        // truck goes back later
        setTimeout(() => { tr.pos.set(J.truck.x, 0, J.truck.z); tr.yaw = J.truck.ry; tr.scripted = false; tr.parked = true; }, 30000);
        return;
      }
      tr.speed = damp(tr.speed || 0, 6, 1.5, dt); const want = Math.atan2(dx, dz); let a = want - tr.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); tr.yaw += a * Math.min(1, dt * 2.5);
      tr.pos.x += Math.sin(tr.yaw) * tr.speed * dt; tr.pos.z += Math.cos(tr.yaw) * tr.speed * dt; P.pos.copy(tr.pos);
    }
  }
}
