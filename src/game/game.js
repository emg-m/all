// Game orchestrator: world systems, modes (menu/play/pause/arrest), missions runner, saving
import * as THREE from 'three';
import { Renderer } from '../engine/renderer.js';
import { Environment } from '../engine/sky.js';
import { Weather } from '../engine/weather.js';
import { Input } from '../engine/input.js';
import { Audio } from '../engine/audio.js';
import { City, ROADS, RH, LANDMARK_NAMES } from '../world/city.js';
import { Nav } from '../world/nav.js';
import { Traffic } from '../world/traffic.js';
import { makePartGeometries, partMaterials } from '../chars/body.js';
import { Player } from './player.js';
import { CameraRig, CAM_MODES } from './camera.js';
import { People } from './people.js';
import { Police } from './police.js';
import { Wanted } from './wanted.js';
import { Protest } from './protest.js';
import { MAIN, SIDE } from './missions.js';
import { UI } from '../ui/ui.js';
import { Driving } from './driving.js';
import { Jail } from './jail.js';
import { outfit } from '../chars/body.js';
import { clamp } from '../engine/util.js';
import { Season, OPS, SEASON_DAYS, ACHIEVEMENTS, KIDS } from './season.js';
import { installSeasonUI } from '../ui/seasonui.js';
import { installNetwork } from './network.js';
import { installExtras } from './extras.js';
import { installTouch } from '../ui/touch.js';

const SAVE_KEY = 'habachur-save-v1', SET_KEY = 'habachur-settings-v1';
const tick = () => new Promise(r => setTimeout(r, 0));
const DISGUISES = ['disguise1', 'disguise2', 'disguise3'];

export class Game {
  async boot(progress) {
    this.settings = Object.assign({ quality: 'medium', sens: 1, invertY: false, master: 0.8, music: 0.4, sfx: 0.9, camera: 'third', fps: false }, JSON.parse(localStorage.getItem(SET_KEY) || '{}'));
    const q = new URLSearchParams(location.search); if (q.get('q')) this.settings.quality = q.get('q');
    progress(0.05, 'מכינים את המנוע…'); await tick();
    this.R = new Renderer(document.getElementById('app'));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.15, 400);
    const pv = new THREE.Vector3(); this.camera.userData.project = (x, y, z) => pv.set(x, y, z).project(this.camera);
    this.env = new Environment(this.scene); this.env.initIBL(this.R.renderer);
    progress(0.1, 'מציירים אבן ירושלמית וטיח…'); await tick();
    this.city = new City(this.scene, (f) => progress(f, 'בונים את השכונה…')); this.city.build(); this.weather = new Weather(this.scene, this.city, this.env);
    progress(0.72, 'מסמנים רחובות וסמטאות…'); await tick();
    this.nav = new Nav(this.city);
    this.traffic = new Traffic(this.scene, this.city);
    progress(0.78, 'מלבישים את תושבי השכונה…'); await tick();
    const geos = makePartGeometries(false), mats = partMaterials();
    this.people = new People(this.scene, this.city, this.nav, geos, mats, 720);
    this.police = new Police(this.scene, this.city, this.nav, this.traffic, this.people, geos, mats);
    this.wanted = new Wanted(this.police);
    this.protest = new Protest(this.people, this.police, this.city, this.nav);
    this.input = new Input(this.R.renderer.domElement);
    this.player = new Player(this.scene, this.city, this.input);
    this.rig = new CameraRig(this.camera, this.city);
    this.audio = new Audio();
    this.ui = new UI(document.getElementById('ui')); installSeasonUI(this.ui); this.touch = installTouch(this.input, document.body);
    this.driving = new Driving(this);
    this.traffic.onSpawnOpen = v => this.people.add({ kind: 'rider', outfit: outfit('civ', Math.random), x: v.pos.x, z: v.pos.z, yaw: v.yaw });
    this.traffic.onRemoveRider = a => { a.dead = true; };
    this.jail = new Jail(this); this.season = new Season(this);
    progress(0.86, 'מפזרים אנשים ברחובות…'); await tick();
    this.populate(); this.season.applyOp(); this.initHeroes(); this.buildRoofBridges(); this.buildTunnels();
    this.R.setup(this.scene, this.camera);
    this.applySettings(this.settings, true);
    this.bindUI(); this.bindEvents();
    this.state = { mode: 'menu', hours: 9.5, rep: 0, mainIndex: 0, sideDone: {}, protestUnlocked: false, time: 0 };
    this.mission = null; this.side = null; this.susT = 0; this.disguiseCD = 0; this.saveT = 0; this.freeRoam = true;
    const h = this.city.landmarks.home; this.player.teleport(h.x, h.z, 0);
    progress(1, 'מוכן!'); await tick();
    this.ui.showMenu(true, { hasSave: !!localStorage.getItem(SAVE_KEY) });
    this.clock = new THREE.Timer(); this.frame = 0;
    if (this.settings.fps) this.fpsEl();
    window.__game = this; window.__stats = { buildings: this.city.buildings.length, peds: this.people.agents.length, officers: this.police.officers.length };
    this.loop = this.loop.bind(this); requestAnimationFrame(this.loop);
  }

  populate() {
    const q = this.settings.quality; const n = q === 'low' ? 60 : q === 'high' ? 140 : 100;
    this.people.spawnPedestrians(n);
    const L = this.city.landmarks;
    this.people.spawnMarketCrowd(L.market, q === 'low' ? 30 : 55);
    this.people.spawnGroup(L.yeshiva.x - 6, L.yeshiva.z + 4, 6, 1.6); this.people.spawnGroup(L.yeshiva.x + 7, L.yeshiva.z + 6, 5, 1.4);
    this.people.spawnGroup(L.station.x - 10, L.station.z + 8, 6, 1.5); this.people.spawnGroup(L.station.x + 10, L.station.z + 12, 5, 1.4);
    this.people.spawnGroup(L.beitmidrash.x + 4, L.beitmidrash.z + 1, 5, 1.4); this.people.spawnGroup(L.shtiebel.x - 3, L.shtiebel.z + 1, 4, 1.2);
    this.people.spawnGroup(L.hall.x, L.hall.z + 2, 7, 1.8); this.people.spawnGroup(L.park.x + 5, L.park.z, 4, 1.3);
    // friends who offer a change of clothes
    for (const [k, name] of [['friend1', 'ברוך'], ['friend2', 'נחמן'], ['friend3', 'זלמן']]) { const f = L[k]; if (f) { const a = this.people.addNPC(f.door.x + 1.2, f.door.z, 0, { name }); if (a) a.lookAtPlayer = true; } }
    const pc = q === 'low' ? 10 : q === 'high' ? 18 : 14;
    this.police.populate(pc);
    const cars = q === 'low' ? 14 : q === 'high' ? 30 : 22; for (let i = 0; i < cars; i++) this.traffic.spawn('car');
    this.traffic.spawnParked(q === 'low' ? 30 : q === 'high' ? 60 : 45);
    for (let i = 0; i < 2; i++) this.traffic.spawn('bus');
    const st = L.station; this.traffic.spawn('bus', { parked: true, x: st.bays[0].x, z: st.bays[0].z, ry: Math.PI / 2 }); this.traffic.spawn('bus', { parked: true, x: st.bays[2].x, z: st.bays[2].z, ry: Math.PI / 2 });
    for (const p of L.base.parking) this.traffic.spawn('jeep', { parked: true, x: p.x, z: p.z, ry: 0 });
    this.jail.populate();
  }

  // ---------- settings ----------
  applySettings(s, first = false) {
    const qChanged = s.quality !== this.R.qualityKey; this.settings = { ...this.settings, ...s };
    localStorage.setItem(SET_KEY, JSON.stringify(this.settings));
    if (qChanged || first) { this.R.setQuality(this.settings.quality); this.env.configure(this.R.quality); this.camera.far = this.R.quality.far; this.camera.updateProjectionMatrix(); this.protest.cap = this.settings.quality === 'low' ? 160 : this.settings.quality === 'high' ? 600 : 360; }
    this.input.sensitivity = this.settings.sens; this.input.invertY = this.settings.invertY;
    this.audio.setVolumes({ master: this.settings.master, music: this.settings.music, sfx: this.settings.sfx });
    if (!first && this.rig.mode !== this.settings.camera && this.state?.mode !== 'play') this.rig.setMode(this.settings.camera);
    if (first) this.rig.mode = this.settings.camera === 'cine' ? 'third' : this.settings.camera;
    if (this.settings.fps) this.fpsEl(); else document.getElementById('fps')?.remove();
    this.touch?.show(!!this.settings.touch || (first && 'ontouchstart' in window && this.settings.touch === undefined));
  }
  fpsEl() { if (!document.getElementById('fps')) { const e = document.createElement('div'); e.id = 'fps'; document.body.appendChild(e); } }

  bindUI() {
    const ui = this.ui;
    ui.handlers = {
      click: () => this.audio.ui('click'),
      newGame: () => { localStorage.removeItem(SAVE_KEY); this.season.clearOp(); for (const l of [...this.season.lookouts]) this.season.removeLookout(l); this.season.reset(); this.season.applyOp(); this.restoreHero?.(); this.state.mainIndex = 0; this.state.rep = 0; this.state.sideDone = {}; this.state.protestUnlocked = false; this.protest.reputation = 0; this.player.setOutfit('default'); this.enterPlay(); this.input.exitLock(); this.ui.showHowTo(() => { this.input.requestLock(); this.startMain(0); }); },
      howto: () => this.ui.showHowTo(),
      continue: () => { this.load(); this.enterPlay(); if (this._loadJailed) this.jail.imprison(); else if (this.state.mainIndex < MAIN.length) this.startMain(this.state.mainIndex); else this.freeRoamAt(); },
      resume: () => this.enterPlay(),
      quit: () => { this.save(); this.cleanupMission(); this.state.mode = 'menu'; this.ui.showHUD(false); this.ui.showMenu(true, { hasSave: true }); this.input.exitLock(); },
      getSettings: () => this.settings, setSettings: s => this.applySettings(s),
      startSide: id => this.startSide(id), cancelSide: () => this.endSide(false),
    };
    this.ui.el('btn-retry').onclick = () => { this.audio.ui('click'); this.retry(); };
    this.ui.el('btn-jail').onclick = () => { this.audio.ui('click'); if (this.mission) this.cleanupMission(); this.ui.hideArrest(); this.season.startTrial(() => { this.season.advanceToMorning(8); this.jail.imprison(); }); };
    this.ui.el('btn-arrest-menu').onclick = () => { this.audio.ui('click'); this.ui.hideArrest(); this.wanted.reset(); this.police.calmDown(); this.police.arrest = 0; this.ui.handlers.quit(); };
  }

  bindEvents() {
    const P = this.player, A = this.audio;
    P.events.step = (surf, k) => A.footstep(surf, k);
    P.events.land = () => A.thud();
    P.events.stoneLand = (p) => { A.stone(p.distanceTo(this.camera.position)); this.police.noise(p.x, p.z, 18, 'stone'); };
    this.police.barkCB = (o, text, type) => { this.ui.bubble(o, text, 'police', 2200); const d = Math.hypot(o.x - P.pos.x, o.z - P.pos.z);
      if (!A.speak(text, { dist: d, pitch: 0.8, rate: 1.15 })) A.voice(d, 0.85, 4 + Math.floor(Math.random() * 4), type === 'chase' ? 1 : 0.7);
      if (type === 'chase' || type === 'lost') A.radio(); if (type === 'chase') A.whistle(d); if (type === 'suspicious') A.ui('suspicious'); };
    this.police.onChaseStart = () => { A.ui('alert'); A.radio(); };
    this.police.onDispatch = j => { if (this.state.mode !== 'play') return; const d = Math.round(Math.hypot(j.pos.x - P.pos.x, j.pos.z - P.pos.z)); if (!this._dispToastT || this.state.time - this._dispToastT > 6) { this._dispToastT = this.state.time; this.ui.toast(`📻 מוקד מ"צ: ניידת יוצאת אליך · ${d} מ'`, 'warn'); A.radio(); } };
    this.police.onDeploy = j => { const d = j.pos.distanceTo(this.camera.position); A.screech?.(d); if (d < 60) this.ui.toast('🚨 ג\'יפ של מ"צ עצר לידך – חיילים יורדים!', 'warn'); };
    this.police.onDoor = j => { const d = j.pos.distanceTo(this.camera.position); if (d < 50) A.door('car', d); };
    this.protest.onBubble = (a, text) => this.ui.bubble(a, text, 'chant', 2400);
    this.protest.onPhone = (n) => { A.ui('phone'); this.ui.phoneMsg([['יוסי', 'החוטפים הגיעו! 📍 שלחתי מיקום', true], ['צבע שחור', `⚫ צבע שחור! החוטפים הגיעו! כולם לצאת לרחוב`], ['קבוצת השכונה', `יוצאים! ~${n} חברים בדרך 🏃`]]); this.player.anim.phone = 1; setTimeout(() => (this.player.anim.phone = 0), 2500); };
    this.protest.onStart = () => this.ui.toast('ההמון מגיע מכל הכיוונים!');
    this.protest.onEnd = () => this.ui.toast('ההמון התפזר.');
    this.wanted.onChange = (s, old) => { if (s > old) { A.ui('star'); A.radio(); } if (s === 0 && old > 0) { this.ui.toast('המעקב נותק. אתה חופשי.'); A.ui('objective'); } };
    this.R.renderer.domElement.addEventListener('click', () => { if (this.state.mode === 'play') this.input.requestLock(); this.audio.start(); });
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && this.state.mode === 'play' && !this.ui.missionsOpen && !this.ui.inDialog && !this.ui.howtoOpen && !this.ui.phoneOpen && !this.ui.coordOpen && !this.ui.endOpen && !this.ui.trialOpen && !this._noPauseOnUnlock) this.pause(); });
    addEventListener('keydown', e => { if (['Enter', 'NumpadEnter'].includes(e.code) || e.code === 'KeyE') { if (this.ui.inDialog) { this.ui.advanceDialog(); this.input.pressed.delete(e.code); } } });
    this.ui.dialogEl.addEventListener('click', () => this.ui.advanceDialog());
    addEventListener('pointerdown', () => this.audio.start(), { once: true });
  }

  // ---------- modes ----------
  enterPlay() { this.audio.start(); this.state.mode = 'play'; this.ui.showMenu(false); this.ui.closeSub(); this.ui.showHUD(true); this.input.requestLock(); if (this.rig.mode === 'cine' && this.settings.camera !== 'cine') this.rig.setMode('third'); }
  pause() { this.state.mode = 'paused'; this.ui.showMenu(true, { inGame: true }); }
  setTime(h) { this.state.hours = ((h % 24) + 24) % 24; }

  // ---------- missions ----------
  cleanupMission() {
    const m = this.mission; if (!m) return;
    const st = m.steps?.[m.stepIdx]; if (st?.exit && m.stepState && !m.stepState.exited) st.exit(this, m.stepState);
    for (const o of m.spawned) if (o) this.police.removeOfficer(o);
    for (const l of m.ladders || []) { const i = this.city.ladders.indexOf(l); if (i >= 0) this.city.ladders.splice(i, 1); }
    for (const o of m.objects || []) this.scene.remove(o);
    for (const v of m.vehicles || []) { this.scene.remove(v.mesh); const i = this.traffic.vehicles.indexOf(v); if (i >= 0) this.traffic.vehicles.splice(i, 1); }
    if (m.friend && !m.keepFriend) this.people.remove(m.friend);
    m.def.cleanup?.(this, m);
    this.mission = null; this.ui.item(''); this.season.applyOp();
    if (this.player.boarded) this.unboardBus();
  }
  startMain(i) {
    if (this.driving.active) this.driving.exit(true);
    this.cleanupMission(); if (this.side) this.endSide(false);
    if (i >= MAIN.length) { this.freeRoamAt(); return; }
    const def = MAIN[i]; this.state.mainIndex = i;
    this.ui.fade(1);
    setTimeout(() => {
      this.wanted.reset(); this.police.calmDown(); this.police.clearRoadblocks(); this.police.dismissResponders({ x: 1e5, z: 1e5 });
      for (const o of [...this.police.officers]) if (o.role === 'responder') this.police.removeOfficer(o);
      this.player.unhide(); this.player.ladder = null;
      if (this.player.outfitKey !== 'default') this.player.setOutfit('default');
      this.season.clearOp(); this.restoreHero();
      this.mission = { def, i, spawned: [], ladders: [], objects: [], vehicles: [], stepIdx: -1, steps: null };
      this.setTime(def.time); def.setup(this); this.mission.steps = def.steps(this);
      if (i >= 2) this.state.protestUnlocked = true;
      this.save();
      this.rig.yaw = this.player.yaw + Math.PI; this.rig.pitch = -0.2;
      this.ui.fade(0); this.ui.banner(`משימה ${i + 1}`, def.title);
      setTimeout(() => this.ui.dialog(def.intro, () => this.nextStep()), 1200);
    }, 650);
  }
  nextStep() {
    const m = this.mission; if (!m) return;
    const cur = m.steps[m.stepIdx]; if (cur?.exit) { cur.exit(this, m.stepState); m.stepState.exited = true; }
    m.stepIdx++;
    if (m.stepIdx >= m.steps.length) { this.completeMain(); return; }
    m.stepState = {}; const st = m.steps[m.stepIdx]; st.enter?.(this, m.stepState);
    if (m.stepIdx > 0) this.audio.ui('objective');
  }
  completeMain() {
    const m = this.mission; const def = m.def;
    this.state.rep += def.rep; this.protest.reputation = this.state.rep;
    this.ui.dialog(def.outro, () => {
      this.ui.banner('המשימה הושלמה', def.title); this.audio.ui('complete');
      this.ui.toast(`מוניטין +${def.rep} · ההזעקה תגייס עכשיו ~${this.protest.size} איש`);
      def.after?.(this);
      this.state.mainIndex = m.i + 1; this.cleanupMission(); this.save();
      if (this.state.mainIndex < MAIN.length) setTimeout(() => this.ui.tip(`המשימה הבאה: "${MAIN[this.state.mainIndex].title}". לחץ Enter כשתהיה מוכן להתחיל. בינתיים אפשר להסתובב בעיר ולשחק משימות צד (Tab).`), 1500);
    });
  }
  freeRoamAt() { const h = this.city.landmarks.home; this.player.teleport(h.x, h.z, 0); this.setTime(this.state.hours); }
  retry() {
    if (this.driving.active) this.driving.exit(true);
    this.ui.hideArrest(); this.state.mode = 'play'; this.input.requestLock(); this.wanted.reset(); this.police.calmDown(); this.police.clearRoadblocks(); this.police.arrest = 0;
    for (const o of [...this.police.officers]) if (o.role === 'responder') this.police.removeOfficer(o);
    if (this.mission) this.startMain(this.mission.i); else { this.freeRoamAt(); }
  }
  arrested() {
    this.state.mode = 'arrested'; this.audio.ui('arrest'); this.input.exitLock(); if (this.driving.active) this.driving.exit(true);
    const lines = ['השוטר מנומס, אבל נחוש: "בוא איתנו, בחור."', 'נעצרת. הג\'יפ כבר מחכה בפינה.', 'לפעמים צריך לדעת מתי להסתתר.'];
    const story = this.mission?.def.jailOnArrest;
    if (!this.mission || story) this.ui.showArrest(lines[Math.floor(Math.random() * lines.length)] + ' מעבירים אותך לבסיס מ"צ לשפיטה.', { jail: true, retryLabel: this.mission ? 'נסה שוב את המשימה' : 'לוותר ולחזור הביתה' });
    else this.ui.showArrest(lines[Math.floor(Math.random() * lines.length)], { jail: false });
  }

  // side missions
  startSide(id) {
    const def = SIDE.find(s => s.id === id); if (!def) return; if (this.side) this.endSide(false);
    this.side = { def, state: def.start(this) }; def.enter?.(this, this.side.state); this.ui.toast('משימת צד: ' + def.title); this.audio.ui('objective');
  }
  endSide(success) {
    const s = this.side; if (!s) return; s.def.exit?.(this, s.state); this.side = null;
    if (success && !s.state.failed) { this.state.sideDone[s.def.id] = true; this.state.rep += s.def.rep; this.protest.reputation = this.state.rep; this.ui.banner('משימת צד הושלמה', s.def.title, 2500); this.audio.ui('complete'); this.save(); }
  }

  // ---------- phone, navigation & on-screen guidance ----------
  phoneApps() {
    const P = this.player.pos; const L = this.city.landmarks;
    const friends = ['friend1', 'friend2', 'friend3'].map(k => L[k]).filter(Boolean).map(f => ({ x: f.door.x, z: f.door.z, d: Math.hypot(f.door.x - P.x, f.door.z - P.z) })).sort((a, b) => a.d - b.d);
    const hide = this.city.hideSpots.filter(h => h.full).map(h => ({ x: h.x, z: h.z, d: Math.hypot(h.x - P.x, h.z - P.z), label: h.label })).sort((a, b) => a.d - b.d)[0];
    const close = () => this.togglePhone(false);
    return [
      { icon: '🧭', label: 'ניווט לחבר הקרוב', sub: friends[0] ? `החלפת בגדים · ${Math.round(friends[0].d)} מ'` : '', fn: () => { this.navTarget = { ...friends[0], label: 'חבר' }; this.ui.toast('הניווט הופעל: לחבר הקרוב'); close(); } },
      { icon: '🚪', label: 'ניווט למסתור הקרוב', sub: hide ? `${hide.label} · ${Math.round(hide.d)} מ'` : '', fn: () => { this.navTarget = { ...hide, label: 'מסתור' }; this.ui.toast('הניווט הופעל: למסתור הקרוב'); close(); } },
      { icon: '🚕', label: 'להזמין מונית', sub: this.taxiCD > 0 ? `זמינה בעוד ${Math.ceil(this.taxiCD)} שנ'` : 'מונית ריקה תחכה לך ליד המדרכה', disabled: this.taxiCD > 0 || this.driving.active, fn: () => this.callTaxi() },
      { icon: '📢', label: '"צבע שחור" – הזעקה', sub: this.state.protestUnlocked ? 'כל השכונה מגיעה (Q)' : 'נפתח אחרי משימה 2', disabled: !this.state.protestUnlocked, fn: () => { close(); this.tryProtest(); } },
      { icon: '📋', label: 'משימות', sub: this.objectiveText().slice(0, 40), fn: () => { close(); this._noPauseOnUnlock = true; this.input.exitLock(); setTimeout(() => (this._noPauseOnUnlock = false), 300); this.ui.toggleMissions(true, this.missionsState()); } },
      this.navTarget ? { icon: '✖', label: 'ביטול ניווט', sub: '', fn: () => { this.navTarget = null; close(); } } : { icon: '🏠', label: 'ניווט הביתה', sub: '', fn: () => { const h = L.home.door || L.home; this.navTarget = { x: h.x, z: h.z, label: 'הבית' }; close(); } },
    ];
  }
  togglePhone(v = !this.ui.phoneOpen) {
    if (v) { this._apps = this.phoneApps(); const h = this.state.hours; this.ui.showPhone(true, this._apps, `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`); this.audio.ui('click'); this.player.anim.phone = 1; }
    else { this.ui.showPhone(false); this.player.anim.phone = 0; }
  }
  callTaxi() {
    const P = this.player.pos; const c = this.curbNear(P.x + 6, P.z + 6); const v = this.traffic.spawn('taxi', { parked: true, ...c }); v.curb = true; this.taxiCD = 60;
    this.navTarget = { x: v.pos.x, z: v.pos.z, label: 'מונית', vehicle: v }; this.ui.toast('🚕 המונית מחכה לך. גש אליה ולחץ F'); this.togglePhone(false); this.audio.horn(Math.hypot(c.x - P.x, c.z - P.z), 'taxi');
  }
  // GPS route: road grid for the long haul (player -> road -> corner -> road), real footpath (A*) for the last leg to the door
  gpsRoute(from, to) {
    const P = this.player.pos; const nav = this.nav;
    if (Math.hypot(to.x - from.x, to.z - from.z) < 90) { const p = nav.findPath(from.x, from.z, to.x, to.z, 20000); if (p && p.length) return [from, ...p]; }
    const key = Math.round(to.x) + ',' + Math.round(to.z);
    if (this._gpsKey !== key) { // pick the road access point with the shortest footpath to the target
      this._gpsKey = key; this._gpsTail = null; let best = null;
      const nearR = v => ROADS.slice().sort((p, q) => Math.abs(p - v) - Math.abs(q - v)).slice(0, 2);
      const cands = [...nearR(to.x).map(x => ({ x, z: to.z })), ...nearR(to.z).map(z => ({ x: to.x, z }))];
      for (const c of cands) { const p = nav.findPath(c.x, c.z, to.x, to.z, 20000); if (!p || !p.length) continue; let L = Math.hypot(p[0].x - c.x, p[0].z - c.z); for (let i = 1; i < p.length; i++) L += Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z); if (!best || L < best.L) best = { L, c, p }; }
      this._gpsTail = best;
    }
    const tail = this._gpsTail; const b = tail ? tail.c : to;
    const onX = q => ROADS.some(x => Math.abs(q.x - x) < 0.5);
    const nr = v => ROADS.reduce((m, x) => Math.abs(x - v) < Math.abs(m - v) ? x : m, ROADS[0]);
    // head: walk to the nearest road you can actually reach (around buildings if needed)
    let a = null, head = null;
    for (const c of [{ x: nr(from.x), z: from.z }, { x: from.x, z: nr(from.z) }].sort((p, q) => Math.hypot(p.x - from.x, p.z - from.z) - Math.hypot(q.x - from.x, q.z - from.z))) {
      if (nav.lineFree(from.x, from.z, c.x, c.z)) { a = c; head = null; break; }
      const p = nav.findPath(from.x, from.z, c.x, c.z, 15000); if (p && p.length && (!head || p.length < head.length)) { a = c; head = p; }
    }
    if (!a) a = { x: nr(from.x), z: from.z };
    const pts = [from]; if (head) pts.push(...head); pts.push(a);
    if (onX(a)) { if (onX(b)) { if (Math.abs(a.x - b.x) > 0.5) { const zc = nr((a.z + b.z) / 2); pts.push({ x: a.x, z: zc }, { x: b.x, z: zc }); } } else pts.push({ x: a.x, z: b.z }); }
    else { if (!onX(b)) { if (Math.abs(a.z - b.z) > 0.5) { const xc = nr((a.x + b.x) / 2); pts.push({ x: xc, z: a.z }, { x: xc, z: b.z }); } } else pts.push({ x: b.x, z: a.z }); }
    pts.push(b); if (tail) pts.push(...tail.p); pts.push(to); return pts;
  }
  guidanceTarget() {
    const m = this.markers(); if (this.navTarget) { const t = this.navTarget; if (t.vehicle) { t.x = t.vehicle.pos.x; t.z = t.vehicle.pos.z; if (this.driving.v === t.vehicle) { this.navTarget = null; return m[0] || null; } } return { x: t.x, z: t.z, color: '#7aff9a' }; }
    if (!m.length) return null; const P = this.player.pos; return m.reduce((b, q) => (Math.hypot(q.x - P.x, q.z - P.z) < Math.hypot(b.x - P.x, b.z - P.z) ? q : b), m[0]);
  }
  updateGuidance(dt) {
    const P = this.player.pos; this.taxiCD = Math.max(0, (this.taxiCD || 0) - dt);
    if (this.navTarget && !this.navTarget.vehicle && Math.hypot(this.navTarget.x - P.x, this.navTarget.z - P.z) < 4) { this.ui.toast('הגעת ליעד'); this.navTarget = null; }
    const t = this.guidanceTarget();
    this.routeT = (this.routeT || 0) - dt; if (this.routeT <= 0) { this.routeT = 0.4; this.route = t && Math.hypot(t.x - P.x, t.z - P.z) > 25 ? this.gpsRoute({ x: P.x, z: P.z }, t) : null; this.routeColor = t?.color; }
    // on-screen waypoint
    if (t && this.state.mode === 'play' && !this.ui.inDialog) {
      const v = this._wp || (this._wp = new THREE.Vector3()); v.set(t.x, this.city.baseGround(t.x, t.z) + 2.4, t.z).project(this.camera);
      const W = innerWidth, H = innerHeight; let x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H; const behind = v.z > 1; if (behind) { x = W - x; y = H - y; }
      const m = 46; const on = !behind && x > m && x < W - m && y > m && y < H - m;
      let ang = 0; if (!on) { const cx = W / 2, cy = H / 2; let dx = x - cx, dy = y - cy; if (behind && Math.abs(dy) < 1) dy = 1; const k = Math.min((W / 2 - m) / Math.abs(dx || 1e-3), (H / 2 - m) / Math.abs(dy || 1e-3)); x = cx + dx * k; y = cy + dy * k; ang = Math.atan2(dx, -dy); }
      this.ui.updateWaypoint({ x, y, on, ang, dist: Math.hypot(t.x - P.x, t.z - P.z), color: t.color });
    } else this.ui.updateWaypoint(null);
    // context hints
    const k = (key, t2) => `<span><b>${key}</b>${t2}</span>`; let h;
    if (this.driving.active) h = k('F', 'לרדת') + k('רווח', 'בלם יד') + k('H', 'צופר') + k('V', 'מצלמה') + k('T', 'טלפון');
    else if (this.wanted.stars > 0) h = k('Shift', 'ריצה') + k('E', 'להסתתר בכניסה/פח') + (this.state.protestUnlocked ? k('Q', 'הזעקה') : '') + k('F', 'לקחת רכב') + k('T', 'ניווט למסתור');
    else h = k('T', 'טלפון') + k('M', 'מפה') + k('Tab', 'משימות') + k('C', 'התכופפות') + k('F', 'רכב') + k('G', 'אבן להסחה');
    this.ui.setHints(h);
    // incoming jeeps
    let eta = null; for (const j of this.police.jeeps) if (j.mode === 'respond' || j.mode === 'arrive') { const d = Math.hypot(j.pos.x - P.x, j.pos.z - P.z); if (eta === null || d < eta) eta = d; }
    const deployedNear = this.police.jeeps.some(j => j.mode === 'deployed' && Math.hypot(j.pos.x - P.x, j.pos.z - P.z) < 60 && this.wanted.stars > 0);
    this.ui.setDispatch(eta !== null ? `ניידת מ"צ בדרך אליך · ${Math.round(eta)} מ'` : deployedNear ? 'חיילים ירדו מהג\'יפ ומחפשים אותך' : null);
  }

  // ---------- crimes & witnesses ----------
  // a civilian who saw something phones the MP; an officer who saw it reacts at once
  reportCrime(x, z, kind, severity = 1) {
    const P = this.player; this.season.offense(kind === 'carjack' ? 'carjack' : 'crash');
    for (const o of this.police.officers) { if (Math.hypot(o.x - x, o.z - z) < 35 && this.city.los(o.x, 1.6, o.z, x, 1.2, z)) { this.police.lastSeen = { x: P.pos.x, z: P.pos.z, t: this.state.time }; this.police.startChase(o); if (this.wanted.stars < severity) this.wanted.set(severity); return; } }
    if (this.calls.some(c => c.state === 'calling')) return;
    let best = null, bd = 32; for (const a of this.people.agents) { if (a.kind === 'protester' || a.prisoner || a.hidden || a.rider) continue; const d = Math.hypot(a.x - x, a.z - z); if (d < bd) { bd = d; best = a; } }
    if (!best) return;
    best.anim.phone = 1; best.calling = true; best.lookAtPlayer = true;
    this.ui.bubble(best, ['אני מתקשר למ"צ!', 'הלו, משטרה צבאית? יש פה…', 'ראיתי הכול! מתקשר!'][Math.floor(Math.random() * 3)], 'civ', 2600);
    this.calls.push({ a: best, t: 6, kind, severity, x, z, state: 'calling' });
    this.ui.toast('📞 עד ראייה מתקשר למ"צ! (תתרחק או תתחבא)', 'warn');
  }
  updateCalls(dt) {
    for (const c of this.calls) {
      c.t -= dt; const a = c.a; if (a.dead) { c.state = 'done'; continue; }
      a.anim.phone = 1;
      if (c.t <= 0 && c.state === 'calling') {
        c.state = 'done'; a.calling = false; a.anim.phone = 0; a.lookAtPlayer = false;
        const P = this.player.pos; const seesNow = Math.hypot(P.x - a.x, P.z - a.z) < 45;
        this.police.lastSeen = seesNow ? { x: P.x, z: P.z, t: this.state.time } : { x: c.x, z: c.z, t: this.state.time };
        if (this.wanted.stars < c.severity) this.wanted.set(c.severity); this.wanted.unseen = 0; this.wanted.lost = !seesNow;
        this.ui.toast('📻 עד ראייה דיווח עליך למ"צ', 'warn');
      }
    }
    this.calls = this.calls.filter(c => c.state === 'calling');
  }

  // ---------- mission helpers ----------
  unlockProtest() { this.state.protestUnlocked = true; }
  suspiciousAct(sec) { this.susT = Math.max(this.susT, sec); }
  applyDisguise(key) {
    this.player.setOutfit(key); this.wanted.reduce(2); for (const o of this.police.officers) { o.sus = 0; o.sawHide = false; if (o.state === 'suspicious') o.state = 'return'; }
    this.ui.toast('החלפת בגדים. קשה יותר לזהות אותך.'); this.audio.ui('pickup');
  }
  makeLadderMesh(x, z, base, top, ry) {
    const g = new THREE.Group(); const lib = this.city.lib;
    for (let y = base; y < top + 1; y++) { const m = new THREE.Mesh(lib.ladder, this.city.M.metalDark); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; g.add(m); }
    this.scene.add(g); this.mission.objects.push(g); return g;
  }
  addRoofLadder(A, B, horiz, dir) {
    // ladder on the taller building B's wall, standing on A's roof
    let l;
    if (horiz) { const wall = dir > 0 ? A.x1 : A.x0; const nx = dir > 0 ? -1 : 1; const z = (A.z0 + A.z1) / 2; l = { x: wall + nx * 0.8, z, base: A.h, top: B.h, nx, nz: 0, tx: wall - nx * 1.0, tz: z, wx: wall + nx * 0.12, wz: z, ry: nx > 0 ? Math.PI / 2 : -Math.PI / 2 }; }
    else { const wall = dir > 0 ? A.z1 : A.z0; const nz = dir > 0 ? -1 : 1; const x = (A.x0 + A.x1) / 2; l = { x, z: wall + nz * 0.8, base: A.h, top: B.h, nx: 0, nz, tx: x, tz: wall - nz * 1.0, wx: x, wz: wall + nz * 0.12, ry: nz > 0 ? 0 : Math.PI }; }
    this.makeLadderMesh(l.wx, l.wz, l.base, l.top, l.ry); this.city.ladders.push(l); this.mission.ladders.push(l); return l;
  }
  addTempLadder(B, side) {
    const F = this.city.frame(B, side); const a = F.len / 2; const [wx, wz] = F.at(a, 0.12); const [x, z] = F.at(a, 0.8); const [tx, tz] = F.at(a, -1.0);
    const l = { x, z, base: 0, top: B.h, nx: F.nx, nz: F.nz, tx, tz, wx, wz, ry: F.ry };
    this.makeLadderMesh(wx, wz, 0, B.h, F.ry); this.city.ladders.push(l); this.mission.ladders.push(l);
    return l;
  }
  // nearest curbside parking spot to (x,z), facing the traffic direction
  curbNear(x, z) {
    let best = null;
    for (const r of ROADS) for (const horiz of [true, false]) for (const side of [1, -1]) {
      const along = horiz ? x : z; const nearest = ROADS.reduce((b, q) => Math.abs(q - along) < Math.abs(b - along) ? q : b, ROADS[0]);
      let a = along; if (Math.abs(nearest - a) < 12) a = nearest + (a >= nearest ? 12 : -12);
      const off = side * (RH - 0.95); const px = horiz ? a : r + off, pz = horiz ? r + off : a; const d = Math.hypot(px - x, pz - z);
      if (!best || d < best.d) best = { d, x: px, z: pz, ry: horiz ? (side > 0 ? -Math.PI / 2 : Math.PI / 2) : (side > 0 ? 0 : Math.PI) };
    }
    for (const v of [...this.traffic.vehicles]) if (v.curb && Math.hypot(v.pos.x - best.x, v.pos.z - best.z) < 6) this.traffic.remove(v);
    return { x: best.x, z: best.z, ry: best.ry };
  }
  spawnParkedBus(bay) { const v = this.traffic.spawn('bus', { parked: true, x: bay.x, z: bay.z, ry: bay.ry }); this.mission.vehicles.push(v); return v; }
  spawnParkedJeep(x, z, ry) { const v = this.traffic.spawn('jeep', { parked: true, x, z, ry }); this.mission.vehicles.push(v); return v; }
  boardBus(bus) {
    this.player.boarded = bus; this.player.char.root.visible = false; this.player.hidden = { full: true, label: 'באוטובוס' };
    const xr = ROADS[6] - 2.3; bus.pts = [{ x: bus.pos.x + 22, z: bus.pos.z }, { x: xr - 6, z: bus.pos.z }, { x: xr, z: bus.pos.z + 8 }, { x: xr, z: ROADS[2] - 6 }];
    bus.from = [6, 2]; bus.to = [6, 3]; bus.parked = false; bus.maxSpeed = 8;
  }
  unboardBus() { const P = this.player; const b = P.boarded; P.boarded = null; P.hidden = null; P.char.root.visible = true; if (b) { const x = b.pos.x - 3, z = b.pos.z; P.teleport(this.city.navFree(x, z) ? x : b.pos.x + 3, z, 0); } }

  // ---------- saving ----------
  save() {
    const s = this.state; const p = this.player.pos;
    localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, mainIndex: s.mainIndex, rep: s.rep, sideDone: s.sideDone, hours: s.hours, pos: [p.x, p.y, p.z], outfit: this.player.outfitKey, protestUnlocked: s.protestUnlocked, inMission: !!this.mission, jailed: this.jail.imprisoned && !this.mission, season: this.season.toJSON() }));
  }
  load() {
    try {
      const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (!d) return;
      Object.assign(this.state, { mainIndex: d.mainIndex || 0, rep: d.rep || 0, sideDone: d.sideDone || {}, hours: d.hours ?? 9.5, protestUnlocked: !!d.protestUnlocked });
      this.protest.reputation = this.state.rep; if (d.outfit) this.player.setOutfit(d.outfit);
      if (d.pos) this.player.teleport(d.pos[0], d.pos[2], 0, d.pos[1]);
      this._loadJailed = !!d.jailed; this.season.fromJSON(d.season);
    } catch (e) { console.warn('save corrupt', e); }
  }

  // ---------- interactions ----------
  gatherInteract() {
    const p = this.player.pos; let best = null, bd = 1e9;
    const consider = (it, cb) => { const d = Math.hypot(it.x - p.x, it.z - p.z); if (d < (it.radius || 2) * 1.35 + 0.3 && d < bd) { bd = d; best = { ...it, cb }; } };
    const m = this.mission; const st = m && m.steps && m.steps[m.stepIdx];
    if (st) {
      if (st.interact) { const it = st.interact(this, m.stepState); if (it) consider(it, () => st.onInteract(this, m.stepState, it)); }
      if (st.interacts) for (const it of st.interacts(m.stepState)) consider(it, () => st.onInteract(this, m.stepState, it));
    }
    if (this.side?.def.interacts) for (const it of this.side.def.interacts(this.side.state, this)) consider(it, () => this.side.def.onInteract(this, this.side.state, it));
    this.seasonInteracts(consider);
    if (best) return best;
    if (this.jail.insideOrOnWall()) { for (const it of this.jail.interacts()) consider(it, it.cb || (() => {})); if (best) return best; }
    // friends' houses: change clothes
    for (const k of ['friend1', 'friend2', 'friend3']) { const f = this.city.landmarks[k]; if (f) consider({ x: f.door.x, z: f.door.z, radius: 2.4, label: this.disguiseCD > 0 ? `החבר צריך עוד ${Math.ceil(this.disguiseCD)} שנ'` : 'להחליף בגדים אצל חבר' }, () => { if (this.disguiseCD > 0) return; this.disguiseCD = 60; const opts = DISGUISES.filter(d => d !== this.player.outfitKey); this.applyDisguise(opts[Math.floor(Math.random() * opts.length)]); }); }
    if (best) return best;
    const b = this.player.nearestBuiltin(); if (b) return { label: b.label, cb: () => this.player.doInteractBuiltin(b) };
    const v = this.driving.canEnter(); if (v) return { key: 'F', label: `${v.hasDriver && !v.parked ? 'לבקש טרמפ מה' : 'לקחת את ה'}${v.name}`, cb: () => this.driving.enter(v) };
    return null;
  }

  // ---------- main loop ----------
  loop() {
    requestAnimationFrame(this.loop);
    this.clock.update(); const dt = Math.min(0.05, this.clock.getDelta()); this.state.time += dt; this.frame++;
    const inp = this.input; inp.pollPad();
    const mode = this.state.mode; const playing = mode === 'play';
    // global keys
    if (playing && !this.ui.inDialog) {
      if (inp.hit('menu') && !this.ui.coordOpen) { this.input.exitLock(); this.pause(); }
      if (inp.hit('map')) { this.ui.toggleMap(!this.ui.mapOpen, this.mapState()); }
      if (inp.hit('missions')) { const open = !this.ui.missionsOpen; this._noPauseOnUnlock = true; if (open) this.input.exitLock(); else this.input.requestLock(); setTimeout(() => (this._noPauseOnUnlock = false), 300); this.ui.toggleMissions(open, this.missionsState()); }
      if (inp.hit('camera') && !this.ui.phoneOpen) { this.ui.camName(this.rig.next()); }
      if (inp.hit('phone')) this.togglePhone();
      if (inp.hit('coord') && !this.ui.coordOpen) this.openCoord();
      if (inp.hit('hero')) this.switchHero();
      if (this.ui.phoneOpen) { for (let k = 1; k <= 6; k++) if (inp.keys.has('Digit' + k) && inp.pressed.has('Digit' + k)) { const a = this._apps?.[k - 1]; if (a && !a.disabled) { this.audio.ui('click'); a.fn(); } } }
      if (inp.hit('skip') && !this.mission && this.state.mainIndex < MAIN.length) this.startMain(this.state.mainIndex);
    } else if (mode === 'paused' && inp.hit('menu')) this.ui.handlers.resume();
    if (playing && this.ui.coordOpen && (inp.hit('coord') || inp.hit('menu'))) this.closeCoord();
    const simulate = (playing && !this.ui.inDialog && !this.ui.howtoOpen && !this.ui.coordOpen && !this.ui.endOpen) || mode === 'menu';
    const active = playing && !this.ui.inDialog && !this.ui.coordOpen && !this.ui.mapOpen && !this.ui.missionsOpen && this.rig.mode !== 'cine' && !this.player.boarded;

    if (simulate) this.simulate(dt, active, mode === 'menu');
    // camera
    if (mode === 'menu') this.menuCamera(dt);
    else if (playing || mode === 'paused' || mode === 'arrested') { if (this.player.boarded) this.player.pos.copy(this.player.boarded.pos); this.rig.update(playing ? dt : 0, playing && !this.ui.mapOpen ? inp : { lookDelta: () => ({ dx: 0, dy: 0 }), wheel: 0, moveAxis: () => ({ x: 0, y: 0 }), down: () => false }, this.player, { zoomOut: this.player.boarded ? 3.2 : 1 }); }
    // environment & rendering
    const focus = mode === 'menu' ? this._menuFocus || this.player.pos : this.player.pos;
    this.weather.update(mode === 'play' ? dt : dt * 0.2, this.camera, this.state.hours); this.env.cloud = this.weather.cloud;
    this.env.update(this.state.hours, focus, dt);
    if (this.audio.ctx && this.audio.setRain) this.audio.setRain(this.weather.rain * (this.player.vehicle && !this.player.vehicle.T.open ? 0.22 : 0.4));
    this.city.setNight(this.env.night, focus, this.R.quality.lampLights); this.city.updateLOD(this.camera.position, this.R.quality.detailDist);
    this.R.renderer.toneMappingExposure = this.env.exposure();
    this.R.setFx({ night: this.env.night, alert: this.wanted.stars > 0 && !this.wanted.lost ? Math.min(1, 0.4 + this.wanted.stars * 0.12) : 0, time: this.state.time });
    // audio
    this.audio.update(dt, { detect: mode === 'play' ? this.police.detection : 0, lost: this.wanted.lost, tired: mode === 'play' && (this.player.exhausted || (this.player.sprinting && this.player.stamina < 0.35)), stars: mode === 'play' ? this.wanted.stars : 0, night: this.env.night, crowd: this.crowdLevel || 0, chanting: (this.crowdLevel || 0) > 0.05, siren: this.sirenLevel || 0 });
    // UI
    if (playing || mode === 'paused') {
      this.ui.updateHUD(this.hudState()); this.updateSeasonHUD();
      if (this.frame % 2 === 0) this.ui.drawMinimap(this.miniState());
      this.updateGuidance(dt);
      if (this.ui.mapOpen && this.frame % 15 === 0) this.ui.drawBigMap(this.mapState());
    }
    this.ui.updateBubbles(this.camera, innerWidth, innerHeight);
    this.R.render();
    inp.endFrame(); this.nav.budget = 0;
    if (this.settings.fps && this.frame % 20 === 0) { const e = document.getElementById('fps'); if (e) e.textContent = `${Math.round(1 / Math.max(dt, 1e-3))} FPS · ${this.R.renderer.info.render.calls} draw`; }
  }

  simulate(dt, active, menu) {
    const P = this.player; const inp = this.input;
    if (!menu) this.state.hours = (this.state.hours + dt / 60) % 24; // 1 game hour per real minute
    this.calls = this.calls || []; this.susT = Math.max(0, this.susT - dt); this.disguiseCD = Math.max(0, this.disguiseCD - dt);
    // player
    if (!menu) {
      const D = this.driving;
      let justExited = false;
      if (D.active) { if (active && (inp.hit('vehicle') || inp.hit('interact'))) D.requestExit(); D.update(dt, active); if (D.wantExit && D.v && Math.hypot(D.v.vel.x, D.v.vel.y) < 3.2) { D.exit(true); D.wantExit = false; justExited = true; } }
      else {
        P.update(dt, this.rig.moveYaw, active); this.audio.setEngine(null);
        if (!P.boarded) this.traffic.pushOut(P.pos, P.radius);
      }
      if (active && !D.active && !justExited) {
        const it = this.gatherInteract(); this.curInteract = it;
        if (it && inp.hit('interact')) { it.cb(); this.audio.ui('click'); }
        else if (inp.hit('vehicle')) { const v = D.canEnter(); if (v) D.enter(v); }
        if (inp.hit('throw')) { if (P.throwStone(this.rig.aimDir())) this.audio.whoosh(); }
        if (inp.hit('protest')) this.tryProtest();
      } else { this.curInteract = D.active ? { key: 'F', label: D.wantExit ? 'עוצר ויורד…' : 'לרדת מה' + D.v.name } : null; if (active && D.active && inp.hit('protest')) this.tryProtest(); }
    }
    // world systems
    const ctxBase = { player: P, time: this.state.time, camPos: this.camera.position };
    this.people.update(dt, { ...ctxBase, flow: this.protest.flow.valid ? this.protest.flow : null });
    this.people.crowd.update(this.camera.position, dt, this.R.quality.crowdDetailDist, 170);
    this.people.cleanup(dt, this.player);
    if (!menu) {
      const night = this.env.night; const lit = this.city.lightLevelAt(P.pos.x, P.pos.z, night) > 0.55;
      const dens = this.people.density(P.pos.x, P.pos.z, 2.6) ;
      let under = false; for (const c of this.city.covers) if ((c.x - P.pos.x) ** 2 + (c.z - P.pos.z) ** 2 < c.r * c.r) { under = true; break; }
      const b = this.city.landmarks.base.inside; const inBase = P.pos.x > b.x0 && P.pos.x < b.x1 && P.pos.z > b.z0 && P.pos.z < b.z1;
      const prisonerOut = P.outfitKey === 'prisoner' && !this.jail.insideOrOnWall();
      if (inBase && this.police.anySees) this.season.offense('base');
      const S = this.season; let hot = null; if (this.police.dronePatrol) { let bi = 0; for (let i = 1; i < 64; i++) if (S.heat[i] > S.heat[bi]) bi = i; hot = S.heat[bi] > 0.2 ? { x: (bi % 8) * 80 - 280, z: Math.floor(bi / 8) * 80 - 280 } : { x: P.pos.x + 40, z: P.pos.z }; }
      const D = this.settings.difficulty || 'normal';
      const pctx = { ...ctxBase, purim: S.purim, civilian: S.hero === 'shimon', droneFocus: hot, ambientBonus: (S.op === 'quiet' ? -2 : 0) + Math.floor(S.heatAt(P.pos.x, P.pos.z) / 2), blendFactor: P.blend ? o => S.blendFactor(o) : null, diffRange: D === 'easy' ? 0.82 : D === 'hard' ? 1.15 : 1, diffSus: D === 'easy' ? 0.75 : D === 'hard' ? 1.3 : 1, diffSpeed: D === 'easy' ? 0.9 : D === 'hard' ? 1.08 : 1, night, lit, crowdDensity: dens, weather: this.weather.visionFactor(), invisible: this.jail.legit(), underCover: under || P.pos.y < -1, stars: this.wanted.stars, disguised: P.outfitKey !== 'default', suspiciousAct: this.susT > 0 || inBase || prisonerOut, traffic: true, reckless: this.driving.reckless };
      this.police.update(dt, pctx);
      if (inBase && this.police.anySees && this.wanted.stars < 3) this.wanted.set(3);
      this.wanted.update(dt, { player: P, crowdDensity: dens });
      this.protest.update(dt, { ...ctxBase });
      this.jail.update(dt); this.updateCalls(dt);
      S.update(dt, active); this.updateFares(dt); this.updatePickup(dt); this.checkRoof();
      if (P.hidden?.safe) { this.safeT = (this.safeT || 0) + dt; if (this.safeT > 8 && this.wanted.stars > 0) { this.wanted.reduce(5); this.ui.toast('🏠 בדירת המסתור. המעקב התאפס.'); } } else this.safeT = 0;
      this.crowdInfo = dens;
      if (this.driving.active && this.wanted.stars > 0) { // pinned by a jeep
        const v = this.driving.v; let pin = false; for (const j of this.police.jeeps) if (Math.hypot(j.pos.x - v.pos.x, j.pos.z - v.pos.z) < (j.len + v.len) / 2 + 0.8 && v.speed < 2.5) pin = true;
        if (pin) this.police.arrest = Math.min(1, this.police.arrest + dt / 2.2);
      }
      if (this.police.arrest >= 1 && this.state.mode === 'play') this.arrested();
      this.updateMission(dt);
      // follower NPC (mission 7)
      const f = this.mission?.friend; if (f) { const yaw = P.yaw; f.home = { x: P.pos.x - Math.sin(yaw) * 1.8, z: P.pos.z - Math.cos(yaw) * 1.8 }; }
      // autosave in free roam
      this.saveT += dt; if (this.saveT > 30 && this.wanted.stars === 0 && !this.mission) { this.saveT = 0; this.save(); }
    } else this.police.crowd.update(this.camera.position, dt, 90, 200);
    // traffic
    this.traffic.update(dt, { player: menu ? null : P, night: this.env.night, isBlockedAt: (v, ahead) => { const n = this.people.near(v.pos.x + Math.sin(v.yaw) * (v.len / 2 + 2), v.pos.z + Math.cos(v.yaw) * (v.len / 2 + 2), 3, this._tb || (this._tb = [])).length; return n > 0; }, onHonk: v => this.audio.horn(v.pos.distanceTo(this.camera.position), v.type),
      pursuitTarget: !menu && P.vehicle && this.wanted.stars >= 2 ? { x: P.pos.x, z: P.pos.z, vx: P.vehicle.vel.x, vz: P.vehicle.vel.y } : null,
      onCrash: (v, imp) => this.audio.crash(imp, v.pos.distanceTo(this.camera.position)) });
    // audio levels
    let near = 0; const cam = this.camera.position; for (const a of this.people.agents) if (a.kind === 'protester' && (a.x - cam.x) ** 2 + (a.z - cam.z) ** 2 < 1600) near++;
    this.crowdLevel = near / 80;
    let hum = 0; for (const v of this.traffic.vehicles) { if (v.parked || v.abandoned || v === P.vehicle || v.speed < 1) continue; const d = v.pos.distanceTo(cam); if (d < 40) hum += (1 - d / 40) * Math.min(1, v.speed / 10) * (v.type === 'bus' || v.type === 'truck' ? 1.6 : v.type === 'bicycle' ? 0 : 0.7); }
    this.audio.setTrafficHum && this.audio.ctx && this.audio.setTrafficHum(hum * 0.18);
    this.audio.ctx && this.audio.setWind(Math.min(0.35, Math.max(0, (P.pos.y - 5) / 20)) + (P.vehicle ? Math.min(0.2, P.vehicle.speed / 120) : 0));
    let sir = 0; for (const j of this.police.jeeps) if (j.sirens) sir = Math.max(sir, 1 - j.pos.distanceTo(cam) / 160); this.sirenLevel = Math.max(0, sir);
  }

  // test helper: advance simulation without rendering
  fastForward(sec, dt = 1 / 30) { const n = Math.round(sec / dt); for (let i = 0; i < n; i++) { this.state.time += dt; this.simulate(dt, true, false); this.rig.update(dt, { lookDelta: () => ({ dx: 0, dy: 0 }), wheel: 0, moveAxis: () => ({ x: 0, y: 0 }), down: () => false }, this.player); this.nav.budget = 0; } }

  tryProtest() {
    if (!this.state.protestUnlocked) { this.ui.toast('עדיין לא הצטרפת לקבוצת "צבע שחור"…', 'warn'); return; }
    const m = this.mission; const st = m && m.steps[m.stepIdx];
    const opts = st?.onQ ? st.onQ(this) : {};
    if (st?.onQ && this.protest.state !== 'ready' && this.protest.state !== 'cooldown') return;
    if (this.protest.trigger(this.player, { ...opts, forced: !!st?.onQ })) return;
    this.ui.toast(this.protest.state === 'cooldown' ? `החבר'ה עוד מתאוששים · ${Math.ceil(this.protest.cooldown)} שנ'` : 'ההפגנה כבר פעילה!', 'warn');
  }

  updateMission(dt) {
    const m = this.mission;
    if (m && m.steps && m.stepIdx >= 0 && m.stepIdx < m.steps.length && !this.ui.inDialog) {
      const st = m.steps[m.stepIdx]; if (st.update && st.update(this, dt, m.stepState)) this.nextStep();
    }
    if (this.side && !this.ui.inDialog) { if (this.side.def.update(this, dt, this.side.state)) this.endSide(true); }
  }

  menuCamera(dt) {
    const t = this.state.time * 0.04; const c = this.city.landmarks.yeshiva; const R = 70;
    const fx = c.x + Math.sin(t * 0.7) * 20, fz = c.z + Math.cos(t * 0.5) * 20; this._menuFocus = this._menuFocus || new THREE.Vector3(); this._menuFocus.set(fx, 0, fz);
    this.camera.position.set(fx + Math.cos(t) * R, 26 + Math.sin(t * 0.6) * 6, fz + Math.sin(t) * R); this.camera.lookAt(fx, 6, fz);
    if (this.camera.fov !== 55) { this.camera.fov = 55; this.camera.updateProjectionMatrix(); }
    this.state.hours = (this.state.hours + dt / 40) % 24;
  }

  // ---------- UI state builders ----------
  objectiveText() {
    const m = this.mission; if (m && m.steps && m.steps[m.stepIdx]) return m.steps[m.stepIdx].text; if (m) return m.def.title;
    if (this.jail.imprisoned) return 'כלא 4: ברח מהכלא – או חכה לשחרור על הדרגש';
    if (this.state.mainIndex < MAIN.length) return `המשימה הבאה: "${MAIN[this.state.mainIndex].title}" · Enter כדי להתחיל`;
    return 'הסיפור הסתיים. אפשר להמשיך להסתובב בעיר ולשחק משימות צד (Tab).';
  }
  markers() {
    const out = []; const m = this.mission; const st = m && m.steps && m.steps[m.stepIdx];
    if (st) { if (st.markers) for (const p of st.markers(m.stepState)) out.push({ x: p.x, z: p.z }); else if (st.marker) { const p = st.marker(this); if (p) out.push({ x: p.x, z: p.z }); } }
    if (this.side?.def.markers) for (const p of this.side.def.markers(this.side.state, this)) out.push({ x: p.x, z: p.z, color: '#7ad3ff' });
    const fm = this.fareMarker?.(); if (fm) out.push(fm);
    return out;
  }
  hudState() {
    const P = this.player; const m = this.mission; const st = m && m.steps && m.steps[m.stepIdx]; const pr = this.protest;
    let progress = st?.progress ? st.progress(m.stepState) : '';
    if (this.side) progress = (progress ? progress + ' · ' : '') + `${this.side.def.title}: ${this.side.def.progress ? this.side.def.progress(this.side.state) : ''}`;
    return { missionTitle: m ? `משימה ${m.i + 1}: ${m.def.title}` : this.side ? 'משחק חופשי' : 'משחק חופשי', objective: this.objectiveText(), progress,
      stars: this.wanted.stars, detection: this.police.detection, lost: this.wanted.lost, stamina: P.stamina, exhausted: P.exhausted,
      protestUnlocked: this.state.protestUnlocked, protestState: pr.state, protestCD: pr.cooldown, protestCDMax: pr.cooldownMax, protestSize: pr.size, protestCount: pr.activeCount(),
      vehicle: this.driving.active ? { name: this.driving.v.name, kmh: Math.round(Math.abs(this.driving.v.vel.x) * 3.6), damage: Math.min(1, (this.driving.v.damage || 0) / 4) } : null, prompt: this.curInteract?.label || null, promptKey: this.curInteract?.key || 'E', arrest: this.police.arrest, hours: this.state.hours, night: this.env.night, hidden: P.hidden && !P.boarded };
  }
  miniState() {
    return { mapImage: this.city.mapCanvas, px: this.player.pos.x, pz: this.player.pos.z, pyaw: this.player.yaw, camYaw: this.rig.mode === 'cine' ? this.rig.cineYaw : this.rig.yaw, cones: this.season.scanner ? this.police.officers.map(o => ({ x: o.x, z: o.z, yaw: o.yaw, state: o.undercover && o.state !== 'chase' ? 'undercover' : o.state, range: o.state === 'chase' ? 30 : 22 })) : this.police.coneInfo(), jeeps: this.police.jeeps.map(j => ({ x: j.pos.x, z: j.pos.z, yaw: j.yaw, sirens: j.sirens })), route: this.route, routeColor: this.routeColor, markers: [...this.markers(), ...(this.navTarget ? [{ x: this.navTarget.x, z: this.navTarget.z, color: '#7aff9a' }] : []), ...this.season.markersT.map(m => ({ x: m.x, z: m.z, color: m.color, ping: true }))], stars: this.wanted.stars, drone: this.police.drone.active ? this.police.drone.footprint : null };
  }
  mapState() {
    const L = this.city.landmarks; const lms = Object.entries(L).filter(([k]) => LANDMARK_NAMES[k]).map(([k, v]) => ({ x: v.x, z: v.z, name: LANDMARK_NAMES[k], friend: k.startsWith('friend') }));
    const ms = this.miniState(); const S = this.season;
    ms.markers = [...ms.markers, ...(this.tunnels || []).filter(t => S.tunnelsFound[t.id]).map(t => ({ x: t.x, z: t.z, color: '#b48aff' })), ...S.lookouts.map(l => ({ x: l.x, z: l.z, color: '#ffd34a' }))];
    return { ...ms, landmarks: lms, hideSpots: this.city.hideSpots };
  }
  missionsState() { return { main: MAIN, mainIndex: this.state.mainIndex, objective: this.objectiveText(), side: SIDE, sideDone: this.state.sideDone, sideActive: this.side?.def.id, sideUnlocked: this.state.mainIndex >= 2 }; }
}
installNetwork(Game.prototype); installExtras(Game.prototype);
