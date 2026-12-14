// "הרשת" – the season layer on top of the open world:
// days & daily MP operations, city memory (heat), legal record + trial (שפיטה) and jail days,
// the network of bachurim (night raids, warnings, rescues), money, lookout kids, alert feed,
// social stealth spots, roof bridges, basement passages, Purim, achievements.
import * as THREE from 'three';
import { ROADS, HALF, OFF } from '../world/city.js';
import { outfit } from '../chars/body.js';

export const OPS = {
  quiet: { name: 'יום שקט יחסית', icon: '🌤', brief: 'לפי השמועות מ"צ עסוקים היום בבסיס. פחות סיורים ברחובות – יום טוב לסדר עניינים.' },
  roadblocks: { name: 'מחסומים בצירים', icon: '🚧', brief: 'מ"צ מציבים מחסומים קבועים בצמתים. נוסעים בזהירות, ועדיף ללכת בסמטאות.' },
  drone: { name: 'רחפן מעל השכונה', icon: '🛸', brief: 'רחפן עם מצלמה סורק את האזורים ה"חמים". הישאר מתחת לגגונים ובתוך המון.' },
  undercover: { name: 'בלשים בלבוש אזרחי', icon: '🕵', brief: 'שוטרים בלבוש אזרחי מסתובבים בשכונה. הם לא מופיעים במפה – תיזהר ממי שמסתכל עליך יותר מדי.' },
  market: { name: 'סריקה בשוק', icon: '🧺', brief: 'כוח גדול של מ"צ סורק את השוק והרחובות סביבו. עדיף להתרחק משם היום.' },
  station: { name: 'תצפית בתחנה המרכזית', icon: '🚌', brief: 'חיילים בתחנה המרכזית בודקים כל מי שעולה לאוטובוס.' },
};
const OP_ORDER = ['quiet', 'roadblocks', 'undercover', 'drone', 'market', 'station'];

export const NETWORK = [
  { id: 'baruch', name: 'ברוך', home: 'friend1' }, { id: 'nachman', name: 'נחמן', home: 'friend2' }, { id: 'zalman', name: 'זלמן', home: 'friend3' },
  { id: 'shlomo', name: 'שלמה', home: 'garage' }, { id: 'moishy', name: 'מוישי', home: 'chavruta' },
];
const X_STREETS = ['רחוב האמונה', 'רחוב התורה', 'רחוב החסד', 'רחוב השלום', 'רחוב הנביאים', 'רחוב המלאכה', 'רחוב הגפן', 'רחוב הזית'];
const Z_STREETS = ['שדרות הישיבות', 'רחוב התבור', 'רחוב הכרמל', 'רחוב הירדן', 'רחוב הגולן', 'רחוב הארזים', 'רחוב התמר', 'רחוב הדקל'];
export const KIDS = ['שמוליק', 'דודי', 'ארי', 'מנדי', 'יענקי', 'פישי', 'בנצי', 'חיימקה'];
export const SEASON_DAYS = 14;
export const PURIM_DAY = 7;

export const ACHIEVEMENTS = {
  firstDay: ['יום ראשון ברשת', 'שרדת את היום הראשון'],
  trial: ['בפני קצין שיפוט', 'עברת שפיטה ראשונה'],
  served: ['ישבתי ויצאתי', 'ריצית עונש עד הסוף'],
  escapeJail: ['בורח מכלא 4', 'ברחת מכלא 4 באמצע עונש'],
  warn: ['קול קורא', 'הזהרת חבר לפני פשיטה'],
  rescue: ['פודה שבויים', 'חילצת חבר מהכלא'],
  blend: ['אחד מהחבר\'ה', 'מ"צ עברו לידך בזמן שהשתלבת ולא זיהו אותך'],
  tunnel: ['עכבר של מרתפים', 'השתמשת במעבר תת-קרקעי'],
  roof: ['מלך הגגות', 'חצית בין גגות על קרש'],
  driver: ['נהג מקצועי', 'השלמת 3 נסיעות עם המונית'],
  lookout: ['עיניים בכל פינה', 'ילד תצפית התריע על ג\'יפ'],
  purim: ['ונהפוך הוא', 'עברת את פורים בלי להיעצר'],
  season: ['עונה שלמה', 'סיימת עונה של 14 ימים'],
  rich: ['קופת הרשת', 'צברת ₪500'],
};

const sectorOf = (x, z) => { const i = Math.max(0, Math.min(7, Math.floor((x + HALF) / 80))), j = Math.max(0, Math.min(7, Math.floor((z + HALF) / 80))); return j * 8 + i; };

export class Season {
  constructor(game) {
    this.g = game; this.reset();
    this.feedEl = null; this.markersT = [];
  }
  reset() {
    this.day = 1; this.money = 60; this.op = 'quiet'; this.raid = null; this.hero = 'yosi';
    this.record = { convictions: 0, arrests: 0, escapes: 0, served: 0, jeeps: 0, cars: 0, warned: 0, rescued: 0, fares: 0, tunnels: 0 };
    this.incident = this.freshIncident(); this.pendingEscape = false; this.sentence = null;
    this.heat = new Array(64).fill(0); this.net = NETWORK.map(n => ({ ...n, status: 'free', days: 0 }));
    this.lookouts = []; this.safehouse = false; this.bike = false; this.costume = false; this.tunnelsFound = {};
    this.ach = {}; this.purimClean = true; this.ended = false; this.lastHours = null; this.countDone = -1;
    this.feed = []; this.opObjs = { officers: [], blocks: [] };
  }
  freshIncident() { return { maxStars: 0, jeep: false, cars: 0, reckless: 0, base: false }; }

  // ---------- persistence ----------
  toJSON() {
    return { day: this.day, money: this.money, op: this.op, raid: this.raid, record: this.record, pendingEscape: this.pendingEscape, sentence: this.sentence, heat: this.heat.map(h => Math.round(h * 10) / 10),
      net: this.net.map(n => ({ id: n.id, status: n.status, days: n.days })), lookouts: this.lookouts.map(l => ({ x: l.x, z: l.z, name: l.name })), safehouse: this.safehouse, bike: this.bike, costume: this.costume,
      tunnelsFound: this.tunnelsFound, ach: this.ach, purimClean: this.purimClean, ended: this.ended, hero: this.hero };
  }
  fromJSON(d) {
    if (!d) return; this.clearOp();
    Object.assign(this, { day: d.day || 1, money: d.money ?? 60, op: d.op || 'quiet', raid: d.raid || null, pendingEscape: !!d.pendingEscape, sentence: d.sentence || null, safehouse: !!d.safehouse, bike: !!d.bike, costume: !!d.costume, tunnelsFound: d.tunnelsFound || {}, ach: d.ach || {}, purimClean: d.purimClean !== false, ended: !!d.ended });
    Object.assign(this.record, d.record || {}); if (d.heat) this.heat = d.heat.slice(0, 64);
    for (const s of d.net || []) { const n = this.net.find(q => q.id === s.id); if (n) { n.status = s.status; n.days = s.days; } }
    for (const l of this.lookouts) this.g.people.remove(l.a); this.lookouts = [];
    for (const l of d.lookouts || []) this.addLookout(l.x, l.z, true, l.name);
    this.applyOp(); this.syncJailFriends(); this.lastHours = null;
  }

  // ---------- helpers ----------
  streetAt(x, z) {
    let bi = 0, bd = 1e9, bj = 0, bd2 = 1e9; ROADS.forEach((r, i) => { const d = Math.abs(x - r); if (d < bd) { bd = d; bi = i; } const d2 = Math.abs(z - r); if (d2 < bd2) { bd2 = d2; bj = i; } });
    return bd < bd2 ? X_STREETS[bi] : Z_STREETS[bj];
  }
  homeOf(n) { const L = this.g.city.landmarks[n.home]; return L ? (L.door || L) : null; }
  addMoney(n, why) { this.money = Math.max(0, this.money + n); if (why) this.g.ui.toast(`${n >= 0 ? '+' : '−'}₪${Math.abs(n)} · ${why}`, n >= 0 ? '' : 'warn'); if (this.money >= 500) this.unlock('rich'); }
  spend(n, why) { if (this.money < n) { this.g.ui.toast(`אין מספיק כסף (צריך ₪${n})`, 'warn'); this.g.audio.ui('suspicious'); return false; } this.addMoney(-n, why); return true; }
  unlock(k) { if (this.ach[k] || !ACHIEVEMENTS[k]) return; this.ach[k] = this.day; const [t, d] = ACHIEVEMENTS[k]; this.g.ui.toast(`🏆 הישג: ${t} – ${d}`, 'ach'); this.g.audio.ui('complete'); }
  post(who, text, kind = '') {
    this.feed.unshift({ who, text, kind, t: this.g.state.time }); this.feed.length = Math.min(this.feed.length, 30);
    this.g.ui.feedPush?.(who, text, kind);
  }
  ping(x, z, color = '#ff9a3a', sec = 8) { this.markersT.push({ x, z, color, until: this.g.state.time + sec }); }
  get purim() { return this.day === PURIM_DAY; }
  heatAt(x, z) { return this.heat[sectorOf(x, z)] || 0; }

  // ---------- day cycle ----------
  update(dt, active) {
    const g = this.g; const h = g.state.hours;
    if (this.lastHours !== null && this.lastHours < 6 && h >= 6 && h < 7) this.newDay();
    if (this.lastHours !== null && this.lastHours < 7 && h >= 7 && h < 8) this.morningCount();
    if (this.lastHours !== null && this.raid && !this.raid.rumor && this.lastHours < 19.5 && h >= 19.5) this.raidRumor();
    if (this.raid && !this.raid.done && this.lastHours !== null && this.lastHours < 1.5 && h >= 1.5 && h < 3) this.raidHits();
    this.lastHours = h;
    // heat: being seen / chased marks the area
    const P = g.player.pos; if (g.police.anySees) this.heat[sectorOf(P.x, P.z)] = Math.min(6, this.heat[sectorOf(P.x, P.z)] + dt * (g.wanted.stars > 0 ? 0.08 : 0.02));
    this.updateLookouts(dt); this.updateBlend(dt, active); this.updateUndercover(dt);
    this.markersT = this.markersT.filter(m => m.until > g.state.time);
    if (g.wanted.stars > this.incident.maxStars) this.incident.maxStars = g.wanted.stars;
    if (g.wanted.stars === 0 && g.police.detection < 0.05 && !g.police.chasing) { this.calmT = (this.calmT || 0) + dt; if (this.calmT > 20) { this.incident = this.freshIncident(); this.calmT = 0; } } else this.calmT = 0;
  }
  // skip to the next morning (sleeping, jail days, trial)
  advanceToMorning(hour = 7) { const g = this.g; const h = g.state.hours; if (this.raid && !this.raid.done) { if (!this.raid.rumor) this.raidRumor(); if (this.raid) this.raidHits(); } const passedSix = h >= 6; g.setTime(hour); this.lastHours = hour; if (passedSix || h < 6) this.newDay(); }

  newDay() {
    const g = this.g; this.day++; if (this.day === 2) this.unlock('firstDay');
    for (let i = 0; i < 64; i++) this.heat[i] *= 0.55;
    // friends in jail count down
    for (const n of this.net) if (n.status === 'jail') { n.days--; if (n.days <= 0) { n.status = 'free'; this.post(n.name, 'השתחררתי מכלא 4. תודה לכל מי שהתפלל 🙏'); } } else if (n.status === 'hiding') n.status = 'free';
    // jail sentence
    if (this.sentence && g.jail.imprisoned) { this.sentence.served++; this.record.served++; }
    // lookout kids are paid daily
    if (this.lookouts.length) { const cost = this.lookouts.length * 10; if (this.money >= cost) this.addMoney(-cost, `שכר לילדי התצפית (${this.lookouts.length})`); else { this.post('המתאם', 'לא היה כסף לשלם לילדי התצפית – הם הלכו הביתה.'); for (const l of this.lookouts) g.people.remove(l.a); this.lookouts = []; } }
    this.addMoney(25, 'מלגה יומית מהכולל');
    // pick today's operation (harder as the season goes on; hot city => more aggressive)
    const totalHeat = this.heat.reduce((a, b) => a + b, 0);
    const pool = this.day <= 2 ? ['quiet', 'roadblocks', 'undercover'] : OP_ORDER.filter(k => k !== 'quiet' || totalHeat < 4);
    this.op = pool[Math.floor(Math.random() * pool.length)];
    this.raid = Math.random() < (this.day <= 2 ? 0.35 : 0.6) ? this.pickRaid() : null;
    if (this.day === PURIM_DAY + 1 && g.jail.imprisoned) this.purimClean = false;
    if (this.day === PURIM_DAY + 1) { if (this.purimClean) this.unlock('purim'); this.endPurim(); }
    if (this.purim) this.startPurim();
    this.applyOp(); this.syncJailFriends();
    if (this.sentence && g.jail.imprisoned && this.sentence.served >= this.sentence.days) setTimeout(() => g.jail.release(), 600);
    const O = OPS[this.op];
    if (g.state.mode === 'play') {
      g.ui.banner(`יום ${this.day}${this.purim ? ' · פורים!' : ''}`, `${O.icon} ${O.name}`, 4500); g.audio.ui('phone');
      g.ui.phoneMsg([['המתאם', `בוקר טוב. יום ${this.day} בעונה.`, true], ['המתאם', `${O.icon} ${O.brief}`], ...(this.purim ? [['המתאם', '🎭 פורים! כל העיר מחופשת – קשה לזהות אנשים. גם הבלשים מחופשים…']] : [])], 6500);
      this.post('המתאם', `יום ${this.day}: ${O.icon} ${O.name}`, 'op');
    }
    if (this.day > SEASON_DAYS && !this.ended) { this.ended = true; this.unlock('season'); setTimeout(() => g.ui.showSeasonEnd?.(this.summary()), 4000); }
    g.save();
  }
  pickRaid() { const free = this.net.filter(n => n.status === 'free'); if (!free.length) return null; const n = free[Math.floor(Math.random() * free.length)]; return { id: n.id, rumor: false, done: false, warned: false }; }
  raidRumor() {
    const r = this.raid; r.rumor = true; const n = this.net.find(q => q.id === r.id); if (!n || n.status !== 'free') { this.raid = null; return; }
    const h = this.homeOf(n);
    this.g.ui.phoneMsg([['המתאם', `⚠ שמועה: הלילה (בסביבות 1:30) פשיטה על הבית של ${n.name}!`, true], ['המתאם', `צריך להזהיר אותו – לגשת אליו הביתה (E ליד הדלת), או בטלפון אם יש ילד תצפית ליד הבית שלו.`]], 7000);
    this.post('המתאם', `⚠ פשיטה הלילה אצל ${n.name} (${this.streetAt(h.x, h.z)})`, 'warn'); this.g.audio.ui('phone');
    if (h) this.ping(h.x, h.z, '#ff4a4a', 600);
  }
  warnFriend(n, how) {
    if (!this.raid || this.raid.id !== n.id || this.raid.warned) return false;
    this.raid.warned = true; n.status = 'hiding'; this.record.warned++; this.unlock('warn');
    this.post(n.name, how === 'phone' ? 'קיבלתי את ההודעה מהילד. אני עובר לישון אצל דודים. תודה!' : 'תודה שבאת! אני אוסף תיק ונעלם עד הבוקר.');
    this.g.ui.toast(`${n.name} הוזהר ויישן הלילה במקום אחר`); this.g.audio.ui('objective'); this.addMoney(15, 'הרשת מודה לך');
    this.markersT = this.markersT.filter(m => m.color !== '#ff4a4a'); return true;
  }
  raidHits() {
    const g = this.g; const r = this.raid; r.done = true; const n = this.net.find(q => q.id === r.id); if (!n) return;
    const h = this.homeOf(n); if (h) { const j = g.police.dispatch({ x: h.x, z: h.z }, 3); if (j) j.raid = true; }
    if (r.warned || n.status === 'hiding') { this.post('המתאם', `ג'יפים הגיעו לבית של ${n.name} – ומצאו בית ריק. כל הכבוד! 👏`); return; }
    n.status = 'jail'; n.days = 10 + Math.floor(Math.random() * 2) * 10;
    this.post('המתאם', `💔 ${n.name} נעצר בפשיטה הלילה. נגזרו עליו ${n.days} ימים בכלא 4. אפשר לנסות לחלץ אותו…`, 'warn'); g.audio.ui('arrest');
    this.syncJailFriends();
  }

  // ---------- daily operations ----------
  clearOp() {
    const P = this.g.police; for (const o of this.opObjs.officers) P.removeOfficer(o); for (const b of this.opObjs.blocks) { const i = P.roadblocks.indexOf(b); if (i >= 0) { this.g.scene.remove(b.mesh); for (const q of b.guards) if (q) P.removeOfficer(q); P.roadblocks.splice(i, 1); } }
    this.opObjs = { officers: [], blocks: [] };
  }
  applyOp() {
    const g = this.g, P = g.police, L = g.city.landmarks; this.clearOp();
    const add = o => { if (o) { o.opTag = this.op; this.opObjs.officers.push(o); } return o; };
    if (this.op === 'roadblocks') {
      for (let k = 0; k < 3; k++) { const x = ROADS[1 + Math.floor(Math.random() * 6)], z = ROADS[1 + Math.floor(Math.random() * 6)]; const n0 = P.roadblocks.length; P.addRoadblock({ x: x + 60, z: z + 60 }); const b = P.roadblocks[n0]; if (b) { b.perm = true; this.opObjs.blocks.push(b); } }
    } else if (this.op === 'market') {
      const m = L.market; const loop = [{ x: m.x0 - 3, z: m.z0 - 3 }, { x: m.x1 + 3, z: m.z0 - 3 }, { x: m.x1 + 3, z: m.z1 + 3 }, { x: m.x0 - 3, z: m.z1 + 3 }];
      for (let i = 0; i < 6; i++) add(P.spawnOfficer({ x: loop[i % 4].x, z: loop[i % 4].z, role: 'patrol', loop: i % 2 ? [...loop].reverse() : loop }));
      for (let i = 0; i < 2; i++) add(P.spawnOfficer({ x: m.x + (i ? 4 : -4), z: m.z, role: 'guard', guardYaw: i * Math.PI }));
    } else if (this.op === 'station') {
      const s = L.station; for (let i = 0; i < 4; i++) add(P.spawnOfficer({ x: s.x - 9 + i * 6, z: s.z + 6, role: 'guard', guardYaw: Math.PI }));
    } else if (this.op === 'undercover') {
      const n = 4 + Math.min(3, Math.floor(this.day / 4));
      for (let i = 0; i < n; i++) { const Lp = g.city.patrolLoops[Math.floor(Math.random() * g.city.patrolLoops.length)]; const p = Lp[Math.floor(Math.random() * Lp.length)]; const o = add(P.spawnOfficer({ x: p.x, z: p.z, role: 'patrol', loop: Lp, undercover: true })); if (o && this.purim) { Object.assign(o.outfit, this.costumeColors()); o.crowd.setColors(o); } }
    }
    P.dronePatrol = this.op === 'drone';
  }
  updateUndercover(dt) {
    // reveal: an undercover agent who starts a chase shows an armband
    for (const o of this.opObjs.officers) if (o.undercover && o.state === 'chase' && !o.revealed) { o.revealed = true; this.g.ui.toast('🕵 בלש בלבוש אזרחי זיהה אותך!', 'warn'); }
  }

  // ---------- legal: record, trial, sentence ----------
  offense(kind) {
    const I = this.incident;
    if (kind === 'jeep') { I.jeep = true; this.record.jeeps++; }
    else if (kind === 'carjack') { I.cars++; this.record.cars++; }
    else if (kind === 'crash' || kind === 'scare') I.reckless++;
    else if (kind === 'base') I.base = true;
  }
  charges() {
    const I = this.incident; const conv = this.record.convictions; const out = [];
    out.push({ t: 'עריקות – אי-התייצבות לשירות', d: conv === 0 ? 10 : conv === 1 ? 20 : 30, note: conv === 0 ? 'עבירה ראשונה' : conv === 1 ? 'עבירה שנייה' : 'עבריין חוזר' });
    if (this.pendingEscape) out.push({ t: 'בריחה ממשמורת (כלא 4)', d: 10 });
    if (I.jeep) out.push({ t: 'שימוש ברכב צבאי ללא רשות', d: 7 });
    if (I.cars) out.push({ t: `נטילת רכב ללא רשות${I.cars > 1 ? ` (${I.cars} פעמים)` : ''}`, d: Math.min(8, I.cars * 3) });
    if (I.reckless) out.push({ t: 'נהיגה פרועה', d: 3 });
    if (I.base) out.push({ t: 'כניסה ללא רשות לבסיס צבאי', d: 5 });
    if (I.maxStars >= 3) out.push({ t: 'הימלטות ממעצר', d: 3 });
    return out;
  }
  // called when the player is caught in free roam → trial → jail
  startTrial(done) {
    const g = this.g; this.record.arrests++; if (this.purim) this.purimClean = false;
    const ch = this.charges(); const total = ch.reduce((a, c) => a + c.d, 0);
    const rep = g.state.rep;
    const opts = [
      { k: 'silent', label: 'לשתוק', sub: 'לא אומר מילה. גזר הדין לפי החוק.', mult: 1 },
      { k: 'explain', label: '"אני לומד תורה בישיבה"', sub: rep >= 8 ? 'יש לך מכתב מראש הישיבה – הקצין מתחשב' : 'בלי מכתב – הקצין לא כל כך מתרשם', mult: rep >= 8 ? 0.75 : 0.9 },
      { k: 'lawyer', label: 'עורך דין מטעם הישיבה', sub: `עולה ₪120 · יש לך ₪${this.money}`, mult: 0.6, cost: 120, disabled: this.money < 120 },
    ];
    g.ui.showTrial({ charges: ch, total, day: this.day, record: this.record, options: opts }, (opt) => {
      if (opt.cost) this.addMoney(-opt.cost, 'שכר טרחה לעורך הדין');
      const days = Math.max(7, Math.round(total * opt.mult));
      this.sentence = { days, served: 0, charges: ch.map(c => c.t) };
      this.record.convictions++; this.pendingEscape = false; this.incident = this.freshIncident(); this.unlock('trial');
      return { days, text: opt.k === 'lawyer' ? 'עורך הדין טען בלהט, והקצין הקל בעונש.' : opt.k === 'explain' ? (opt.mult < 0.8 ? 'הקצין קרא את המכתב מראש הישיבה והקל בעונש.' : 'הקצין שמע, הנהן, ולא שינה הרבה.') : 'הקצין קרא את כתב האישום וגזר את הדין.' };
    }, () => done?.());
  }
  // jail hooks
  onEscape() { this.record.escapes++; this.pendingEscape = true; this.sentence = null; this.unlock('escapeJail'); this.post('המתאם', 'שמענו שברחת מכלא 4! תחליף בגדים מהר אצל אחד החברים.'); }
  onRelease() { if (this.sentence) { this.unlock('served'); } this.sentence = null; }
  morningCount() {
    const g = this.g; if (this.countDone === this.day) return; this.countDone = this.day;
    if (g.jail.imprisoned && !g.jail.inCell() && g.jail.inside) { g.ui.toast('🔔 ספירת בוקר! הסוהרים מגלים שאינך בתא!', 'warn'); g.jail.raiseAlarm(); }
    else if (g.jail.imprisoned) g.ui.toast(`🔔 ספירת בוקר בכלא 4 · יום ${this.sentence ? this.sentence.served + 1 : '?'} מתוך ${this.sentence ? this.sentence.days : '?'}`);
  }
  // jailed friends sit in cells; picking their door frees them
  syncJailFriends() {
    const g = this.g, J = g.city.landmarks.jail; if (!J) return; const cells = [0, 4, 5, 1];
    this.jailNPCs = this.jailNPCs || {};
    const jailed = this.net.filter(n => n.status === 'jail');
    for (const id of Object.keys(this.jailNPCs)) if (!jailed.some(n => n.id === id)) { const a = this.jailNPCs[id]; if (!a.fleeing) g.people.remove(a); delete this.jailNPCs[id]; }
    jailed.forEach((n, k) => {
      if (this.jailNPCs[n.id] || k >= cells.length) return; const c = J.cells[cells[k]];
      // replace the random prisoner in that cell
      for (const a of g.jail.npcs) if (!a.dead && a.x > c.x0 && a.x < c.x1 && a.z > c.z0 && a.z < c.z1 && a !== g.jail.avrimi) { g.people.remove(a); a.dead = true; }
      const a = g.people.addNPC(c.x + 0.6, c.z - 0.4, 0, { colors: { jacket: 0x3a4a63, trousers: 0x3a4a63, belt: 0x3a4a63 }, show: { hat: false, kippa: true }, name: n.name });
      if (a) { a.prisoner = true; a.sitting = true; a.lookAtPlayer = true; a.friendId = n.id; a.cell = c; this.jailNPCs[n.id] = a; }
    });
  }
  onCellOpened(cell) {
    for (const [id, a] of Object.entries(this.jailNPCs || {})) if (a.cell === cell && !a.fleeing) {
      const n = this.net.find(q => q.id === id); a.fleeing = true; a.sitting = false; a.home = { x: this.g.city.landmarks.jail.release.x, z: this.g.city.landmarks.jail.release.z + 40 }; a.follow = true;
      n.status = 'free'; n.days = 0; this.record.rescued++; this.unlock('rescue'); this.g.state.rep += 1; this.g.protest.reputation = this.g.state.rep;
      this.g.ui.toast(`${n.name}: "ידעתי שתבוא! אני בורח – נפגש בחוץ!"`); this.post(n.name, 'חולצתי מכלא 4! אתם הכי טובים 💪');
      setTimeout(() => { this.g.people.remove(a); delete this.jailNPCs[id]; }, 20000);
    }
  }

  // ---------- lookout kids ----------
  addLookout(x, z, free = false, name = null) {
    const g = this.g; if (!free && !this.spend(20, 'גיוס ילד תצפית')) return null;
    const used = this.lookouts.map(l => l.name); name = name || KIDS.find(k => !used.includes(k)) || 'ילד';
    const o = outfit('civ', Math.random); const a = g.people.add({ kind: 'npc', outfit: { ...o, boy: true, show: { hat: false, kippa: true, beard: false, hair: true, tzitzit: true, cuffL: true, cuffR: true }, jacket: 0x1d2230 }, x, z, yaw: 0, home: { x, z }, talkT: 0, scale: 0.66, name });
    if (!a) return null; a.lookout = true;
    const l = { x, z, name, a, cd: 0 }; this.lookouts.push(l);
    if (!free) { this.post(name, `אני עומד ב${this.streetAt(x, z)}. אם עובר ג'יפ – אני מודיע!`); }
    return l;
  }
  removeLookout(l) { this.g.people.remove(l.a); this.lookouts.splice(this.lookouts.indexOf(l), 1); }
  updateLookouts(dt) {
    const g = this.g;
    for (const l of this.lookouts) {
      l.cd -= dt; if (l.cd > 0) continue;
      let seen = null; for (const j of g.police.jeeps) if (Math.hypot(j.pos.x - l.x, j.pos.z - l.z) < 38 && !j.parked) { seen = { x: j.pos.x, z: j.pos.z, what: j.sirens ? 'ג\'יפ עם סירנה' : 'ג\'יפ של מ"צ' }; break; }
      if (!seen) for (const o of g.police.officers) if (!o.undercover && o.role !== 'guard' && Math.hypot(o.x - l.x, o.z - l.z) < 24) { seen = { x: o.x, z: o.z, what: 'חיילי מ"צ ברגל' }; break; }
      if (!seen) for (const o of g.police.officers) if (o.undercover && Math.hypot(o.x - l.x, o.z - l.z) < 10 && Math.random() < 0.3) { seen = { x: o.x, z: o.z, what: 'מישהו חשוד שמסתכל על כולם (בלש?)' }; break; }
      if (seen) { l.cd = 25; this.post('🧒 ' + l.name, `${seen.what} ב${this.streetAt(seen.x, seen.z)}!`, 'kid'); this.ping(seen.x, seen.z, '#ff9a3a', 10); g.audio.ui('phone'); this.unlock('lookout'); }
      else l.cd = 1.5;
    }
    // false alarms in the group once in a while
    this.rumorT = (this.rumorT ?? 60) - dt;
    if (this.rumorT <= 0) { this.rumorT = 70 + Math.random() * 90; const x = ROADS[Math.floor(Math.random() * 8)], z = ROADS[Math.floor(Math.random() * 8)];
      const real = g.police.jeeps.find(j => !j.parked && Math.random() < 0.6);
      if (real) this.post('קבוצת התראות', `ג'יפ נראה ב${this.streetAt(real.pos.x, real.pos.z)}`, 'kid'); else this.post('קבוצת התראות', `מישהו כתב: "ג'יפים ב${this.streetAt(x, z)}!" (לא מאומת)`, 'rumor'); }
  }
  // can the coordinator reach a friend by phone (a lookout near his house)?
  canPhoneWarn(n) { const h = this.homeOf(n); return !!h && this.lookouts.some(l => Math.hypot(l.x - h.x, l.z - h.z) < 80); }

  // ---------- social stealth (blending in) ----------
  blendSpots() {
    if (this._blend) return this._blend; const L = this.g.city.landmarks; const out = [];
    const grp = (x, z, label, kind) => out.push({ x, z, label, kind });
    grp(L.yeshiva.x - 6, L.yeshiva.z + 4, 'להצטרף לחבורה שמדברת בלימוד', 'group'); grp(L.yeshiva.x + 7, L.yeshiva.z + 6, 'להצטרף לחבורה שמדברת בלימוד', 'group');
    grp(L.station.x - 10, L.station.z + 8, 'לעמוד עם הממתינים לאוטובוס', 'group'); grp(L.station.x + 10, L.station.z + 12, 'לעמוד עם הממתינים לאוטובוס', 'group');
    grp(L.beitmidrash.x + 4, L.beitmidrash.z + 1, 'להצטרף למניין בחוץ', 'group'); grp(L.shtiebel.x - 3, L.shtiebel.z + 1, 'להצטרף למניין בחוץ', 'group');
    grp(L.hall.x, L.hall.z + 2, 'להתערבב באורחי השמחה', 'group'); grp(L.park.x + 5, L.park.z, 'להצטרף לשיחה בפארק', 'group');
    for (let i = 0; i < 4; i++) grp(L.yeshiva.x - 9 + i * 6, L.yeshiva.z + 8, 'לשבת על הספסל וללמוד גמרא', 'learn');
    for (let i = 0; i < 8; i += 2) { const a = i / 8 * Math.PI * 2; grp(L.park.x + Math.cos(a) * 9.5, L.park.z - 11 + Math.sin(a) * 9.5, 'לשבת על הספסל וללמוד גמרא', 'learn'); }
    const m = L.market; for (let i = 0; i < 4; i++) grp(m.x0 + 4 + i * (m.x1 - m.x0 - 8) / 3, m.z0 + 2, 'לסחוב ארגז ירקות (להיראות כמו פועל)', 'carry');
    return (this._blend = out.filter(s => this.g.city.navFree(s.x, s.z)));
  }
  startBlend(s) {
    const P = this.g.player; P.blend = { kind: s.kind, x: s.x, z: s.z, t: 0 };
    if (s.kind === 'learn') { P.pos.set(s.x, P.pos.y, s.z); P.anim.sit = 1; this.book(true); }
    if (s.kind === 'carry') { this.crate(true); this.g.ui.toast('אתה סוחב ארגז. לך לאט – אף אחד לא מסתכל על פועל.'); }
    else this.g.ui.toast(s.kind === 'learn' ? 'פתחת גמרא. כל עוד אתה יושב ולומד – אתה אחד מהם.' : 'השתלבת בחבורה. אל תזוז ואל תבלוט.');
  }
  stopBlend() { const P = this.g.player; if (!P.blend) return; if (P.blend.kind === 'carry') this.crate(false); this.book(false); P.blend = null; P.anim.sit = 0; }
  crate(on) {
    const P = this.g.player; if (on) { if (!this._crate) { this._crate = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.32, 0.4), new THREE.MeshStandardMaterial({ color: 0x9a7a52, roughness: 0.9 })); this._crate.castShadow = true; } this.g.scene.add(this._crate); }
    else if (this._crate) this.g.scene.remove(this._crate);
  }
  book(on) {
    if (on) { if (!this._book) { const g = new THREE.Group(); const m1 = new THREE.MeshStandardMaterial({ color: 0x5a2a1a, roughness: 0.6 }), m2 = new THREE.MeshStandardMaterial({ color: 0xeee6d0, roughness: 0.9 });
      for (const sx of [-1, 1]) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.28), m1); c.position.set(sx * 0.105, 0, 0); c.rotation.z = -sx * 0.18; g.add(c); const pg = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.03, 0.26), m2); pg.position.set(sx * 0.1, 0.02, 0); pg.rotation.z = -sx * 0.18; g.add(pg); } this._book = g; }
      this.g.scene.add(this._book); }
    else if (this._book) this.g.scene.remove(this._book);
  }
  updateBlend(dt, active) {
    const g = this.g, P = g.player; const B = P.blend; if (!B) return;
    B.t += dt;
    if (B.kind === 'carry') {
      if (this._crate) { const f = Math.sin(P.yaw), c = Math.cos(P.yaw); this._crate.position.set(P.pos.x + f * 0.35, P.pos.y + 1.25, P.pos.z + c * 0.35); this._crate.rotation.y = P.yaw; }
      if (P.sprinting || P.vehicle || P.ladder || !P.onGround) { this.stopBlend(); g.ui.toast('הפלת את הארגז!', 'warn'); }
    } else {
      const moved = Math.hypot(P.pos.x - B.x, P.pos.z - B.z) > 1.4; if (moved || P.vehicle) { this.stopBlend(); return; }
      if (B.kind === 'learn') { P.anim.sit = 1; P.speed = 0; if (this._book) { const f = Math.sin(P.yaw), c = Math.cos(P.yaw); this._book.position.set(P.pos.x + f * 0.42, P.pos.y + 0.78, P.pos.z + c * 0.42); this._book.rotation.set(-0.5, P.yaw, 0, 'YXZ'); } }
    }
    // an officer passing close while you blend in
    if (!B.passed) for (const o of g.police.officers) if (Math.hypot(o.x - P.pos.x, o.z - P.pos.z) < 6 && o.state !== 'chase') { B.passed = true; this.unlock('blend'); break; }
  }
  blendFactor(o) { // detection multiplier for an officer looking at a blending player
    const P = this.g.player; if (!P.blend) return 1; const d = Math.hypot(o.x - P.pos.x, o.z - P.pos.z);
    if (o.state === 'chase' && d < 6) return 1; if (o.undercover) return d < 5 ? 0.6 : 0.2;
    return P.blend.kind === 'carry' ? 0.25 : 0.08;
  }

  // ---------- Purim ----------
  costumeColors() {
    const sets = [{ jacket: 0xb8302a, trousers: 0x202024, hat: 0xd4a020 }, { jacket: 0x2a62b8, trousers: 0xeeeeee, hat: 0xeeeeee }, { jacket: 0x2e8a3e, trousers: 0x1a1a1a, hat: 0x6a2a8a }, { jacket: 0xe0b020, trousers: 0x3a2a1a, hat: 0xb8302a }, { jacket: 0x7a2a8a, trousers: 0x1a1a1a, hat: 0xe0b020 }, { jacket: 0xeeeeee, trousers: 0x2a62b8, hat: 0x2a62b8 }];
    return sets[Math.floor(Math.random() * sets.length)];
  }
  startPurim() {
    const g = this.g; this._purimSaved = [];
    for (const a of g.people.agents) if ((a.kind === 'ped' || a.kind === 'idle' || a.kind === 'shopper') && Math.random() < 0.75) { this._purimSaved.push([a, { jacket: a.outfit.jacket, trousers: a.outfit.trousers, hat: a.outfit.hat }]); Object.assign(a.outfit, this.costumeColors()); g.people.crowd.setColors?.(a); }
    for (const o of this.opObjs.officers) if (o.undercover) { Object.assign(o.outfit, this.costumeColors()); o.crowd.setColors(o); }
    this.purimClean = true;
  }
  endPurim() {
    const g = this.g; for (const [a, c] of this._purimSaved || []) { Object.assign(a.outfit, c); g.people.crowd.setColors?.(a); } this._purimSaved = null;
    if (this.g.player.outfitKey === 'purim') this.g.player.setOutfit('default');
  }

  // ---------- season end ----------
  summary() {
    const free = this.net.filter(n => n.status !== 'jail').length; const R = this.record;
    let grade = 'הרשת שרדה'; if (free === this.net.length && R.convictions === 0) grade = 'רשת ברזל – אף אחד לא נתפס!'; else if (free <= 2) grade = 'עונה קשה – הרבה חברים בכלא';
    return { days: this.day - 1, free, total: this.net.length, record: R, money: this.money, ach: Object.keys(this.ach).length, achTotal: Object.keys(ACHIEVEMENTS).length, grade };
  }
}
