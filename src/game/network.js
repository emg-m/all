// Game methods for "הרשת": hero switching (יוסי / שמעון הנהג), coordinator room, taxi pickups & fares,
// shop items, safe apartment, interactions offered by the season layer, HUD chip.
import * as THREE from 'three';
import { PLAYER_OUTFITS } from './player.js';
import { OPS, SEASON_DAYS, ACHIEVEMENTS } from './season.js';

export const HEROES = {
  yosi: { name: 'יוסי', full: 'יוסי – הבחור', icon: '🎩', outfit: 'default' },
  shimon: { name: 'שמעון', full: 'שמעון – נהג המונית', icon: '🚕', outfit: 'driver' },
};
const DESTS = [['home', 'הבית'], ['yeshiva', 'הישיבה הגדולה'], ['beitmidrash', 'בית המדרש'], ['friend1', 'הבית של ברוך'], ['friend2', 'הבית של נחמן'], ['friend3', 'הבית של זלמן'], ['station', 'התחנה המרכזית'], ['market', 'השוק'], ['hall', 'אולמי שמחה'], ['shtiebel', 'השטיבלך']];

export function installNetwork(G) {
  // ---------- heroes ----------
  G.initHeroes = function () {
    const L = this.city.landmarks; const c = this.curbNear(L.station.x + 30, L.station.z - 14);
    const taxi = this.traffic.spawn('taxi', { parked: true, ...c }); taxi.mine = true; taxi.curb = false; taxi.keep = true; this.shimonTaxi = taxi;
    this.heroes = { yosi: { x: 0, z: 0, yaw: 0, outfit: 'default', npc: null }, shimon: { x: c.x + Math.cos(c.ry) * 2.2, z: c.z - Math.sin(c.ry) * 2.2, yaw: c.ry, outfit: 'driver', npc: null } };
    this.placeHeroNPC('shimon');
  };
  G.placeHeroNPC = function (key) {
    const h = this.heroes[key]; if (h.npc) this.people.remove(h.npc);
    const o = PLAYER_OUTFITS[h.outfit]; const a = this.people.addNPC(h.x, h.z, h.yaw, { colors: { jacket: o.jacket, trousers: o.trousers, hat: o.hat, hair: o.hair, skin: o.skin, belt: o.belt }, show: { ...o.show }, name: HEROES[key].name });
    if (a) { a.heroNPC = key; a.lookAtPlayer = true; } h.npc = a;
  };
  G.restoreHero = function () { if (this.season.hero !== 'yosi') { this.season.hero = 'yosi'; this.player.setOutfit('default'); } if (this.heroes?.yosi.npc) { this.people.remove(this.heroes.yosi.npc); this.heroes.yosi.npc = null; } if (this.heroes && !this.heroes.shimon.npc) this.placeHeroNPC('shimon'); };
  G.canSwitchHero = function () {
    if (this.mission) return 'לא באמצע משימה'; if (this.wanted.stars > 0) return 'לא כשמחפשים אותך'; if (this.jail.imprisoned) return 'לא מהכלא';
    if (this.player.boarded || this.ride) return 'לא באמצע נסיעה'; if (this.player.blend) return 'קודם לקום';
    return null;
  };
  G.switchHero = function () {
    const why = this.canSwitchHero(); if (why) { this.ui.toast('אי אפשר להחליף דמות עכשיו – ' + why, 'warn'); return; }
    const cur = this.season.hero, nxt = cur === 'yosi' ? 'shimon' : 'yosi'; const P = this.player;
    if (this.driving.active) this.driving.exit(true);
    P.unhide();
    const hc = this.heroes[cur]; hc.x = P.pos.x; hc.z = P.pos.z; hc.yaw = P.yaw; hc.outfit = P.outfitKey; this.placeHeroNPC(cur);
    const hn = this.heroes[nxt]; if (hn.npc) { this.people.remove(hn.npc); hn.npc = null; }
    this.ui.fade(1);
    setTimeout(() => {
      P.setOutfit(hn.outfit); P.teleport(hn.x, hn.z, hn.yaw); this.season.hero = nxt; this.rig.yaw = hn.yaw + Math.PI; this.rig.pitch = -0.2;
      this.police.calmDown(); this.ui.fade(0); this.ui.banner(HEROES[nxt].full, nxt === 'shimon' ? 'מ"צ לא מחפשים אותך – אבל נהיגה פרועה תמשוך תשומת לב' : 'הבחור. תיזהר מכל ג\'יפ', 3000);
      if (nxt === 'shimon') this.ui.tip('אתה שמעון, נהג מונית ותיק. המונית שלך חונה לידך (F). אפשר לקחת נוסעים (נקודה כחולה במפה) ולהרוויח כסף לקופת הרשת. X = חזרה ליוסי.');
      this.audio.ui('objective');
    }, 450);
  };

  // ---------- taxi fares (Shimon) ----------
  G.updateFares = function (dt) {
    const S = this.season; if (S.hero !== 'shimon') { if (S.fare?.npc) { this.people.remove(S.fare.npc); } S.fare = null; return; }
    const v = this.driving.v; const P = this.player.pos;
    if (!S.fare) {
      S.fareT = (S.fareT ?? 3) - dt; if (S.fareT > 0) return; S.fareT = 4;
      const keys = Object.keys(this.city.landmarks).filter(k => this.city.landmarks[k].door && !['base', 'jail'].includes(k));
      const k = keys[Math.floor(Math.random() * keys.length)]; const Lm = this.city.landmarks[k]; if (Math.hypot(Lm.x - P.x, Lm.z - P.z) < 60) return;
      const c = this.curbNear(P.x + (Math.random() - 0.5) * 220, P.z + (Math.random() - 0.5) * 220); const sx = c.x + Math.cos(c.ry) * 2.4, sz = c.z - Math.sin(c.ry) * 2.4;
      const keys2 = keys.filter(q => q !== k); const dk = keys2[Math.floor(Math.random() * keys2.length)];
      const a = this.people.addNPC(sx, sz, 0, {}); if (!a) return; a.lookAtPlayer = true; a.anim.cheer = 0.6;
      S.fare = { npc: a, x: sx, z: sz, dest: dk, phase: 'wait' }; this.ui.toast('🙋 נוסע מחכה למונית (סמן כחול במפה)'); return;
    }
    const F = S.fare;
    if (F.phase === 'wait') {
      if (v && v.mine && Math.hypot(v.pos.x - F.x, v.pos.z - F.z) < 7 && v.speed < 2) { this.people.remove(F.npc); F.npc = null; F.phase = 'ride'; const D = this.city.landmarks[F.dest]; F.tx = (D.door || D).x; F.tz = (D.door || D).z; F.dist = Math.hypot(F.tx - v.pos.x, F.tz - v.pos.z);
        const name = DESTS.find(d => d[0] === F.dest)?.[1] || D.name || 'היעד'; F.name = name; this.ui.toast(`🚕 הנוסע עלה: "ל${name}, בבקשה"`); this.audio.door('car', 2); }
    } else if (F.phase === 'ride') {
      if (!v || !v.mine) return;
      if (Math.hypot(v.pos.x - F.tx, v.pos.z - F.tz) < 14 && v.speed < 2) { const pay = Math.round(18 + F.dist / 12 + (v.damage ? -5 : 0)); S.addMoney(pay, `נסיעה ל${F.name}`); S.record.fares++; if (S.record.fares >= 3) S.unlock('driver');
        const a = this.people.addNPC(v.pos.x + 2, v.pos.z, 0, {}); if (a) { a.home = { x: F.tx, z: F.tz }; a.leaveT = 15; this.people.temp.push(a); } S.fare = null; S.fareT = 6; }
    }
  };
  G.fareMarker = function () { const F = this.season.fare; if (!F) return null; return F.phase === 'wait' ? { x: F.x, z: F.z, color: '#5ab8ff' } : { x: F.tx, z: F.tz, color: '#5ab8ff' }; };

  // ---------- Shimon picks Yosi up: safe ride ----------
  G.requestPickup = function () {
    if (this.season.hero !== 'yosi') { this.ui.toast('צריך להיות יוסי כדי להזמין את שמעון', 'warn'); return; }
    if (this.pickupT || this.ride) return; this.pickupT = 15; this.ui.toast('📞 שמעון: "אני בדרך אליך, 15 שניות. תחכה ליד הכביש."');
    this.closeCoord?.();
  };
  G.updatePickup = function (dt) {
    if (this.pickupT) { this.pickupT -= dt; if (this.pickupT <= 0) { this.pickupT = 0; const P = this.player.pos; const c = this.curbNear(P.x + 4, P.z + 4);
      const v = this.shimonTaxi; v.pos.set(c.x, 0, c.z); v.yaw = c.ry; v.vel.set(0, 0); v.speed = 0; v.parked = true; v.scripted = false; v.withShimon = true;
      const hs = this.heroes.shimon; if (hs.npc) { this.people.remove(hs.npc); hs.npc = null; } hs.x = c.x; hs.z = c.z;
      this.navTarget = { x: c.x, z: c.z, label: 'המונית של שמעון', vehicle: v }; this.ui.toast('🚕 שמעון הגיע! גש למונית ולחץ E כדי לעלות מאחור'); this.audio.horn(8, 'taxi'); } }
    const R = this.ride; if (!R) return;
    const v = R.v; const P = this.player;
    if (!R.pts.length) { // arrived
      v.scripted = false; v.parked = true; P.boarded = null; P.hidden = null; P.char.root.visible = true; this.ride = null;
      const fx = Math.cos(v.yaw), fz = -Math.sin(v.yaw); P.teleport(v.pos.x + fx * 2.3, v.pos.z + fz * 2.3, v.yaw);
      v.withShimon = false; const hs = this.heroes.shimon; hs.x = v.pos.x - fx * 2.3; hs.z = v.pos.z - fz * 2.3; hs.yaw = v.yaw; this.placeHeroNPC('shimon');
      const L = this.city.landmarks[R.to]; const dd = L && (L.door || L); if (dd && Math.hypot(dd.x - P.pos.x, dd.z - P.pos.z) > 8) this.navTarget = { x: dd.x, z: dd.z, label: L.name };
      this.ui.toast('שמעון: "הגענו. שמור על עצמך!"'); this.audio.door('car', 2); return;
    }
    const t = R.pts[0]; const dx = t.x - v.pos.x, dz = t.z - v.pos.z; const d = Math.hypot(dx, dz);
    if (d < 2.5) { R.pts.shift(); return; }
    const want = Math.atan2(dx, dz); let a = want - v.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); v.yaw += a * Math.min(1, dt * 3);
    const sp = Math.min(14, 4 + d * 0.6) * (Math.abs(a) > 0.6 ? 0.45 : 1); v.speed = sp; v.vel.set(Math.sin(v.yaw) * sp, Math.cos(v.yaw) * sp);
    v.pos.x += Math.sin(v.yaw) * sp * dt; v.pos.z += Math.cos(v.yaw) * sp * dt; P.pos.copy(v.pos);
  };
  G.boardShimon = function () {
    const v = this.shimonTaxi; if (!v.withShimon) return;
    const apps = DESTS.map(([k, name]) => { const L = this.city.landmarks[k]; return L ? { icon: '📍', label: name, sub: `${Math.round(Math.hypot(L.x - v.pos.x, L.z - v.pos.z))} מ'`, fn: () => this.startRide(k) } : null; }).filter(Boolean).slice(0, 6);
    this._apps = apps; this.ui.showPhone(true, apps, 'לאן נוסעים?'); this.player.anim.phone = 1; this.audio.ui('click');
  };
  G.startRide = function (k) {
    this.togglePhone(false); const v = this.shimonTaxi; const P = this.player; const L = this.city.landmarks[k]; const to = L.door || L;
    const route = this.gpsRoute({ x: v.pos.x, z: v.pos.z }, { x: to.x, z: to.z }); const pts = []; for (const q of route.slice(1)) { if (!pts.length || Math.hypot(q.x - pts[pts.length - 1].x, q.z - pts[pts.length - 1].z) > 3) pts.push({ x: q.x, z: q.z }); }
    // stay on the road: drop the final footpath points (walk the rest)
    while (pts.length > 2 && !this.onRoad(pts[pts.length - 1])) pts.pop();
    this.ride = { v, pts, to: k }; v.scripted = true; v.parked = false; P.unhide(); P.boarded = v; P.hidden = { full: true, label: 'במונית של שמעון' }; P.char.root.visible = false; this.navTarget = null;
    this.ui.toast(`🚕 נוסעים ל${DESTS.find(d => d[0] === k)?.[1] || L.name}. מ"צ לא רואים אותך מאחור.`); this.audio.door('car', 2);
  };
  G.onRoad = function (p) { const k = this.city.cellIndex(p.x, p.z); return k >= 0 && this.city.ground[k] === 0; };

  // ---------- coordinator room ----------
  G.openCoord = function () { this.togglePhone(false); this._noPauseOnUnlock = true; this.input.exitLock(); setTimeout(() => (this._noPauseOnUnlock = false), 300); this.audio.ui('click');
    this.ui.showCoord(() => this.coordState(), { placeLookout: (x, z) => this.placeLookout(x, z), removeLookout: i => this.season.removeLookout(this.season.lookouts[i]), warn: i => this.phoneWarn(i), buy: i => this.buyItem(i), pickup: () => this.requestPickup(), switch: () => { this.closeCoord(); this.switchHero(); } }); };
  G.closeCoord = function () { this.ui.hideCoord(); this.input.requestLock(); };
  G.maxLookouts = function () { return 2 + Math.min(4, Math.floor(this.state.rep / 4)); };
  G.placeLookout = function (x, z) {
    const S = this.season; if (S.lookouts.length >= this.maxLookouts()) { this.ui.toast(`אפשר עד ${this.maxLookouts()} ילדי תצפית (יותר מוניטין = יותר ילדים)`, 'warn'); return; }
    // snap to a sidewalk next to the nearest street
    let best = null; for (let dx = -18; dx <= 18; dx += 2) for (let dz = -18; dz <= 18; dz += 2) { const px = x + dx, pz = z + dz; const k = this.city.cellIndex(px, pz); if (k < 0 || this.city.ground[k] !== 1 || !this.city.navFree(px, pz)) continue; const d = dx * dx + dz * dz; if (!best || d < best.d) best = { x: px, z: pz, d }; }
    if (!best) { this.ui.toast('צריך ללחוץ קרוב למדרכה של רחוב', 'warn'); return; }
    S.addLookout(best.x, best.z);
  };
  G.phoneWarn = function (i) { const S = this.season; const n = S.net[i]; if (!n || !S.canPhoneWarn(n)) return; S.warnFriend(n, 'phone'); };
  G.shopItems = function () {
    const S = this.season, P = this.player;
    return [
      { icon: '🚲', label: 'אופניים', sub: S.bike ? 'כבר קנית – חונים ליד הבית' : '₪80 · מהירים ושקטים', disabled: S.bike, fn: () => { if (!S.spend(80, 'אופניים')) return; S.bike = true; this.spawnBike(); } },
      { icon: '👟', label: 'נעלי ריצה', sub: S.shoes ? 'כבר עליך' : '₪60 · הסיבולת מחזיקה 30% יותר', disabled: S.shoes, fn: () => { if (!S.spend(60, 'נעלי ריצה')) return; S.shoes = true; P.staminaMul = 0.7; } },
      { icon: '📻', label: 'סורק קשר', sub: S.scanner ? 'פעיל – בלשים מסומנים במפה' : '₪100 · מגלה בלשים בלבוש אזרחי במפה', disabled: S.scanner, fn: () => { if (!S.spend(100, 'סורק קשר')) return; S.scanner = true; } },
      { icon: '🏠', label: 'דירת מסתור', sub: S.safehouse ? 'יש לרשת דירה (במפה)' : '₪150 · נכנסים ותוך 8 שנ\' המעקב מתאפס', disabled: S.safehouse, fn: () => { if (!S.spend(150, 'שכירות דירת מסתור')) return; S.safehouse = true; this.addSafehouse(); } },
      { icon: '🎭', label: 'תחפושת פורים', sub: S.purim ? '₪30 · כמעט אי אפשר לזהות אותך' : 'רק בפורים (יום 7)', disabled: !S.purim || P.outfitKey === 'purim' || S.hero !== 'yosi', fn: () => { if (!S.spend(30, 'תחפושת')) return; P.setOutfit('purim'); this.wanted.reduce(1); } },
    ];
  };
  G.buyItem = function (i) { const it = this.shopItems()[i]; if (it && !it.disabled) it.fn(); };
  G.spawnBike = function () { const h = this.city.landmarks.home; const c = this.curbNear(h.x, h.z); const v = this.traffic.spawn('bicycle', { parked: true, ...c }); v.keep = true; this.ui.toast('🚲 האופניים מחכים ליד הבית'); };
  G.addSafehouse = function () {
    if (this._safe) return; const L = this.city.landmarks.chavruta || this.city.landmarks.home; const d = L.door || L;
    const spot = { x: d.x + 3, z: d.z, type: 'safe', label: 'להיכנס לדירת המסתור של הרשת', full: true, ry: 0, safe: true }; this.city.hideSpots.push(spot); this._safe = spot;
    this.season.ping(spot.x, spot.z, '#7aff9a', 20); this.ui.toast('🏠 דירת המסתור ליד בית החברותא (מסומן במפה)');
  };
  G.coordState = function () {
    const S = this.season; const O = OPS[S.op];
    return { day: S.day, seasonDays: SEASON_DAYS, opIcon: O.icon, opName: O.name, money: S.money, purim: S.purim, mapImage: this.city.mapCanvas, heat: S.heat,
      blocks: this.police.roadblocks.map(r => ({ x: r.x, z: r.z })), jeeps: this.police.jeeps.map(j => ({ x: j.pos.x, z: j.pos.z, sirens: j.sirens })),
      officers: this.police.officers.filter(o => !o.undercover || S.scanner || o.state === 'chase').map(o => ({ x: o.x, z: o.z, state: o.state })),
      net: S.net.map(n => ({ name: n.name, status: n.status, days: n.days, home: S.homeOf(n), raid: S.raid && S.raid.rumor && !S.raid.warned && !S.raid.done && S.raid.id === n.id, canPhone: S.canPhoneWarn(n) })),
      lookouts: S.lookouts.map(l => ({ x: l.x, z: l.z, name: l.name, street: S.streetAt(l.x, l.z) })), maxLookouts: this.maxLookouts(),
      tunnels: (this.tunnels || []).filter(t => S.tunnelsFound[t.id]),
      heroes: Object.entries(this.heroes || {}).map(([k, h]) => k === S.hero ? { x: this.player.pos.x, z: this.player.pos.z, icon: HEROES[k].name[0], active: true } : { x: h.x, z: h.z, icon: HEROES[k].name[0] }),
      canPickup: S.hero === 'yosi' && !this.pickupT && !this.ride && !this.jail.imprisoned, pickupWhy: S.hero !== 'yosi' ? 'רק כשאתה יוסי' : 'כבר בדרך',
      canSwitch: !this.canSwitchHero(), switchWhy: this.canSwitchHero() || '', otherHero: HEROES[S.hero === 'yosi' ? 'shimon' : 'yosi'].full,
      shop: this.shopItems(), ach: Object.entries(ACHIEVEMENTS).map(([k, [t, d]]) => ({ t, d, done: !!S.ach[k] })), achDone: Object.keys(S.ach).length, achTotal: Object.keys(ACHIEVEMENTS).length };
  };

  // ---------- interactions from the season layer ----------
  G.seasonInteracts = function (consider) {
    const S = this.season, P = this.player.pos;
    // warn a friend at his door
    if (S.raid && S.raid.rumor && !S.raid.warned && !S.raid.done) { const n = S.net.find(q => q.id === S.raid.id); const h = n && S.homeOf(n); if (h) consider({ x: h.x, z: h.z, radius: 2.6, label: `להזהיר את ${n.name} מהפשיטה` }, () => S.warnFriend(n, 'door')); }
    // Shimon's taxi waiting for Yosi
    const v = this.shimonTaxi; if (v?.withShimon && S.hero === 'yosi') consider({ x: v.pos.x, z: v.pos.z, radius: 3.2, label: 'לעלות למונית של שמעון (נסיעה בטוחה)' }, () => this.boardShimon());
    // blend in
    if (this.player.blend) consider({ x: P.x, z: P.z, radius: 5, label: this.player.blend.kind === 'carry' ? 'להניח את הארגז' : 'לקום / להפסיק להשתלב' }, () => S.stopBlend());
    else if (!this.player.vehicle) for (const b of S.blendSpots()) consider({ x: b.x, z: b.z, radius: 1.6, label: b.label }, () => S.startBlend(b));
    // basement passages
    for (const t of this.tunnels || []) consider({ x: t.x, z: t.z, radius: 1.6, label: S.tunnelsFound[t.id] ? 'לרדת למרתף (מעבר תת-קרקעי)' : 'דלת מרתף… לבדוק לאן היא מובילה' }, () => this.useTunnel(t));
  };

  // ---------- HUD ----------
  G.updateSeasonHUD = function () {
    const S = this.season; const O = OPS[S.op];
    this.ui.setChip(`<b>יום ${S.day}</b>${S.purim ? ' 🎭' : ''} · ${O.icon} ${O.name} · ₪${S.money}${S.sentence && this.jail.imprisoned ? ` · ⛓ ${S.sentence.served}/${S.sentence.days} ימים` : ''}`);
    this.ui.setHero(`${HEROES[S.hero].icon} ${HEROES[S.hero].full} <span>X החלפה · N המתאם</span>`);
  };
}
