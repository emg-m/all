// DOM-based UI: HUD, minimap, full map, menus, settings, dialog, phone, bubbles, arrest screen
import { HALF } from '../world/city.js';
import { CAM_NAMES } from '../game/camera.js';

const $ = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const fmtTime = h => { const hh = Math.floor(h) % 24, mm = Math.floor((h % 1) * 60); return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`; };

export const CONTROLS = [
  ['W A S D', 'תנועה'], ['עכבר', 'הזזת המצלמה'], ['Shift', 'ריצה (צורכת סיבולת)'], ['C', 'התכופפות (שקט ואיטי)'], ['Space', 'קפיצה / טיפוס על קיר נמוך'],
  ['E', 'אינטראקציה / הסתתרות / דיבור / סולם'], ['G / לחיצת עכבר', 'זריקת אבן להסחת דעת'], ['Q', '"החוטפים הגיעו!" – הזעקת המון'], ['F', 'כניסה לרכב / יציאה ממנו'], ['ברכב: W/S · A/D', 'גז ובלם/רוורס · היגוי'], ['ברכב: Space', 'בלם יד (החלקה)'], ['H', 'צופר / פעמון'], ['V', 'החלפת מצלמה'], ['T', 'טלפון: ניווט, מונית, הזעקה'], ['N', 'חדר המתאם: מפת הרשת, ילדי תצפית, אזהרות, קנייה'], ['X', 'החלפת דמות: יוסי ⇄ שמעון הנהג'],
  ['M', 'מפה מלאה'], ['Tab', 'משימות'], ['Esc', 'תפריט / השהיה'], ['גלגלת', 'קירוב / הרחקת מצלמה'], ['Enter', 'דילוג על דיאלוג'],
  ['שלט', 'סטיק שמאלי: תנועה · סטיק ימני: מבט · A קפיצה · B התכופפות · X פעולה · Y מצלמה · LB הזעקה · RB זריקה · L3 ריצה · RT/LT גז ובלם · D-pad למטה: רכב'],
];

export class UI {
  constructor(root) {
    this.root = root; this.dialogQueue = null; this.bubbles = []; this.toasts = [];
    root.innerHTML = '';
    this.hud = $(`<div id="hud" class="hidden">
      <div id="objective"><div id="obj-title"></div><div id="obj-text"></div><div id="obj-progress"></div></div>
      <div id="detect"><div id="stars"></div><div id="detect-bar"><div id="detect-fill"></div><div id="detect-eye">👁</div></div><div id="detect-label"></div></div>
      <div id="mini-wrap"><canvas id="minimap" width="220" height="220"></canvas><div id="mini-north">צ</div><div id="clock"></div></div>
      <div id="stamina"><div id="stamina-fill"></div></div>
      <div id="protest"><div id="protest-icon">📢</div><div><div id="protest-title">החוטפים הגיעו</div><div id="protest-state"></div></div><div id="protest-ring"></div></div>
      <div id="item"></div>
      <div id="prompt"></div>
      <div id="speedo"><div id="speedo-val">0</div><div id="speedo-unit">קמ"ש</div><div id="speedo-name"></div><div id="speedo-dmg"><div id="speedo-dmg-fill"></div></div></div>
      <div id="arrest-meter"><div id="arrest-fill"></div><span>נתפס!</span></div>
      <div id="toasts"></div>
      <div id="tip"></div>
      <div id="camname"></div>
      <div id="hidden-ind">מוסתר</div>
      <div id="waypoint"><div class="wp-gem"></div><div class="wp-arrow">▲</div><div class="wp-dist"></div></div>
      <div id="hints"></div>
      <div id="dispatch-ind"><span class="dot"></span><span id="dispatch-text"></span></div>
    </div>`);
    root.appendChild(this.hud);
    this.bubbleLayer = $(`<div id="bubbles"></div>`); root.appendChild(this.bubbleLayer);
    this.phone = $(`<div id="phone" class="hidden"><div class="ph-top">📶 צבע שחור · עכשיו</div><div class="ph-body" id="ph-body"></div></div>`); root.appendChild(this.phone);
    this.phoneMenu = $(`<div id="phonemenu" class="hidden"><div class="pm-notch"></div><div class="pm-clock" id="pm-clock"></div><div class="pm-title">הטלפון של יוסי</div><div id="pm-apps"></div><div class="pm-foot">1–6 לבחירה · T לסגירה</div></div>`); root.appendChild(this.phoneMenu);
    this.howto = $(`<div id="howto" class="overlay hidden"><div class="panel howto-panel"><h2>איך משחקים</h2>
      <div class="howto-grid">
        <div class="hw"><div class="hi">🎯</div><b>המטרה</b><p>אתה יוסי, בחור ישיבה עם צו גיוס. תגיע ליעדים של המשימות בלי שהמשטרה הצבאית תתפוס אותך. היעד מסומן ביהלום צהוב על המסך, ובמפה הקטנה יש קו ניווט.</p></div>
        <div class="hw"><div class="hi">👁</div><b>אל תתגלה</b><p>כל חייל רואה בקונוס (מוצג במפה). <b>?</b> מעל הראש = חשד. <b>!</b> = מרדף. ריצה, אורות ונהיגה פרועה מושכים תשומת לב. התכופף (C) והתערבב בהמון.</p></div>
        <div class="hw"><div class="hi">⭐</div><b>כוכבים</b><p>כשמגלים אותך מקבלים כוכבים. כל כוכב מביא עוד ג'יפים שמגיעים בסירנה ומורידים חיילים, ואחר כך גם רחפן ומחסומים. כדי שהכוכבים ירדו, צריך להיעלם מהעין.</p></div>
        <div class="hw"><div class="hi">🚪</div><b>להיעלם</b><p>לחץ E ליד כניסה לבניין, חדר מדרגות, פח או שיח. אצל חבר (במפה) אפשר להחליף בגדים, וזה מוריד כוכבים. בתוך המון קשה מאוד לראות אותך.</p></div>
        <div class="hw"><div class="hi">🚗</div><b>רכבים</b><p>F ליד רכב = נכנסים ונוסעים. אם ברכב יש נהג, עדים יתקשרו למ"צ. ג'יפ צבאי = מיד שני כוכבים. W/S גז ובלם, A/D היגוי, רווח בלם יד, H צופר.</p></div>
        <div class="hw"><div class="hi">📅</div><b>ימים ומבצעים</b><p>כל בוקר מ"צ מתחילים מבצע אחר: מחסומים, בלשים בלבוש אזרחי, רחפן, סריקה בשוק. אזורים שבהם ראו אותך הופכים "חמים" ויש בהם יותר סיורים. עונה = 14 ימים, ופורים ביום 7.</p></div>
        <div class="hw"><div class="hi">⚖</div><b>מעצר ושפיטה</b><p>נתפסת? יש שפיטה: עריקות = 10 ימים בפעם הראשונה, 20 בשנייה, 30 בהמשך, ועוד ימים על בריחה, ג'יפ או נהיגה פרועה. בכלא כל לילה = יום, ושחרור מוקדם אחרי שני שליש. אפשר גם לברוח.</p></div>
        <div class="hw"><div class="hi">📡</div><b>הרשת (N, X)</b><p>N פותח את חדר המתאם: הבחורים, ילדי תצפית שמתריעים על ג'יפים, אזהרות לפני פשיטות לילה, חילוץ חברים מהכלא וקנייה מהקופה. X מחליף לשמעון נהג המונית, שמסיע נוסעים ויכול לאסוף את יוסי.</p></div>
        <div class="hw"><div class="hi">🧑‍🤝‍🧑</div><b>להשתלב</b><p>ליד חבורות, ספסלים ודוכנים לוחצים E כדי להשתלב: ללמוד גמרא, לעמוד במניין, לסחוב ארגז. מ"צ כמעט לא שמים לב, אבל בלש קרוב כן. יש גם מרתפים עם מעברים בין בניינים וקרשים בין גגות.</p></div>
        <div class="hw"><div class="hi">📱</div><b>הטלפון (T)</b><p>ניווט לחבר או למסתור, מונית, הזעקת "צבע שחור" (Q) ורשימת המשימות. M = מפה גדולה, Tab = משימות.</p></div>
      </div><div class="buttons"><button class="primary" id="howto-ok">הבנתי, יאללה!</button></div></div></div>`); root.appendChild(this.howto);
    this.dialogEl = $(`<div id="dialog" class="hidden"><div id="dlg-who"></div><div id="dlg-text"></div><div id="dlg-next">לחץ E או Enter להמשך ◂</div></div>`); root.appendChild(this.dialogEl);
    this.mapEl = $(`<div id="bigmap" class="overlay hidden"><div class="panel map-panel"><h2>מפת העיר</h2><canvas id="bigmap-canvas" width="900" height="900"></canvas><div class="legend"><span class="lg you">● אתה</span><span class="lg mp">● מ"צ</span><span class="lg obj">◆ יעד</span><span class="lg fr">● חבר להחלפת בגדים</span><span class="lg hide">▪ מסתור</span></div><div class="hint">M לסגירה</div></div></div>`); root.appendChild(this.mapEl);
    this.missionsEl = $(`<div id="missions" class="overlay hidden"><div class="panel"><h2>משימות</h2><div id="ms-main"></div><h3>משימות צד</h3><div id="ms-side"></div><div class="hint">Tab לסגירה</div></div></div>`); root.appendChild(this.missionsEl);
    this.menuEl = $(`<div id="menu" class="overlay"><div class="menu-box">
      <div class="title">הבחור</div><div class="subtitle">בריחה בעיר</div>
      <div class="buttons" id="menu-buttons"></div>
      <div class="menu-foot">משחק התגנבות והרפתקה · בלי אלימות · כל הדמויות והמקומות בדיוניים</div></div></div>`); root.appendChild(this.menuEl);
    this.subEl = $(`<div id="sub" class="overlay hidden"><div class="panel" id="sub-panel"></div></div>`); root.appendChild(this.subEl);
    this.arrestEl = $(`<div id="arrest" class="overlay hidden"><div class="panel arrest-panel"><div class="big">נעצרת!</div><div id="arrest-text"></div><div class="buttons"><button id="btn-jail" class="primary">לכלא 4</button><button id="btn-retry">חזרה לנקודת השמירה</button><button id="btn-arrest-menu">תפריט ראשי</button></div></div></div>`); root.appendChild(this.arrestEl);
    this.bannerEl = $(`<div id="banner" class="hidden"><div class="b1"></div><div class="b2"></div></div>`); root.appendChild(this.bannerEl);
    this.fadeEl = $(`<div id="fade"></div>`); root.appendChild(this.fadeEl);
    this.creditsEl = $(`<div id="credits" class="overlay hidden"><div class="roll" id="roll"></div></div>`); root.appendChild(this.creditsEl);
    this.mini = this.hud.querySelector('#minimap').getContext('2d');
    this.el = id => root.querySelector('#' + id);
    this.handlers = {};
    this.lastStars = -1;
  }

  // ---------- how to play / phone / waypoint ----------
  showHowTo(done) { this.howto.classList.remove('hidden'); this.el('howto-ok').onclick = () => { this.handlers.click?.(); this.howto.classList.add('hidden'); done?.(); }; }
  get howtoOpen() { return !this.howto.classList.contains('hidden'); }
  showPhone(v, apps = [], clock = '') {
    this.phoneMenu.classList.toggle('hidden', !v); if (!v) return;
    this.el('pm-clock').textContent = clock;
    const box = this.el('pm-apps'); box.innerHTML = '';
    apps.forEach((a, i) => { const e = $(`<button class="pm-app${a.disabled ? ' off' : ''}"><span class="pm-ic">${a.icon}</span><span class="pm-n">${i + 1}</span><span class="pm-l">${a.label}</span><span class="pm-s">${a.sub || ''}</span></button>`); e.onclick = () => { if (!a.disabled) { this.handlers.click?.(); a.fn(); } }; box.appendChild(e); });
  }
  get phoneOpen() { return !this.phoneMenu.classList.contains('hidden'); }
  updateWaypoint(w) {
    const e = this.el('waypoint'); if (!w) { e.classList.remove('show'); return; }
    e.classList.add('show'); e.classList.toggle('edge', !w.on); e.style.left = w.x + 'px'; e.style.top = w.y + 'px'; e.style.setProperty('--c', w.color || '#ffd36a');
    e.querySelector('.wp-arrow').style.transform = `rotate(${w.ang}rad)`; e.querySelector('.wp-dist').textContent = w.dist < 1000 ? `${Math.round(w.dist)} מ'` : `${(w.dist / 1000).toFixed(1)} ק"מ`;
  }
  setHints(html) { if (html !== this._hints) { this._hints = html; this.el('hints').innerHTML = html; } }
  setDispatch(t) { const e = this.el('dispatch-ind'); e.classList.toggle('show', !!t); if (t) this.el('dispatch-text').textContent = t; }

  // ---------- screens ----------
  showHUD(v) { this.hud.classList.toggle('hidden', !v); }
  showMenu(v, { hasSave = false, inGame = false } = {}) {
    this.menuEl.classList.toggle('hidden', !v); if (!v) return;
    const b = this.el('menu-buttons'); b.innerHTML = '';
    const add = (label, h, cls = '') => { const e = $(`<button class="${cls}">${label}</button>`); e.onclick = () => { this.handlers.click?.(); h(); }; b.appendChild(e); };
    if (inGame) add('חזרה למשחק', () => this.handlers.resume(), 'primary');
    if (hasSave && !inGame) add('המשך', () => this.handlers.continue(), 'primary');
    add('משחק חדש', () => this.handlers.newGame(), hasSave || inGame ? '' : 'primary');
    add('הגדרות', () => this.showSettings());
    add('איך משחקים', () => this.handlers.howto());
    add('מקשים', () => this.showControls());
    add('קרדיטים', () => this.showCreditsPanel());
    if (inGame) add('יציאה לתפריט הראשי', () => this.handlers.quit());
    this.menuEl.querySelector('.menu-box').classList.toggle('ingame', inGame);
  }
  closeSub() { this.subEl.classList.add('hidden'); }
  showSettings() {
    const s = this.handlers.getSettings();
    const p = this.el('sub-panel'); p.innerHTML = `<h2>הגדרות</h2>
      <div class="row"><label>איכות גרפיקה</label><select id="set-q"><option value="low">נמוכה</option><option value="medium">בינונית</option><option value="high">גבוהה</option></select></div>
      <div class="row"><label>רמת קושי</label><select id="set-diff"><option value="easy">קל – מ"צ פחות ערניים</option><option value="normal">רגיל</option><option value="hard">קשה – מ"צ על הזנב</option></select></div>
      <div class="row"><label>שליטה במגע (טלפון/טאבלט)</label><input id="set-touch" type="checkbox"></div>
      <div class="row"><label>רגישות עכבר</label><input id="set-sens" type="range" min="0.2" max="2.5" step="0.05"><span id="v-sens"></span></div>
      <div class="row"><label>היפוך ציר Y</label><input id="set-inv" type="checkbox"></div>
      <div class="row"><label>עוצמה כללית</label><input id="set-vol" type="range" min="0" max="1" step="0.05"></div>
      <div class="row"><label>מוזיקה</label><input id="set-mus" type="range" min="0" max="1" step="0.05"></div>
      <div class="row"><label>אפקטים</label><input id="set-sfx" type="range" min="0" max="1" step="0.05"></div>
      <div class="row"><label>מצלמת ברירת מחדל</label><select id="set-cam">${Object.entries(CAM_NAMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div class="row"><label>הצגת FPS</label><input id="set-fps" type="checkbox"></div>
      <div class="note">שינוי האיכות משפיע על הצללים, על טווח הראייה ועל עיבוד התמונה (בלום, AO, וינייטה).</div>
      <div class="buttons"><button id="set-ok" class="primary">שמירה וחזרה</button></div>`;
    const q = p.querySelector('#set-q'); q.value = s.quality; const sens = p.querySelector('#set-sens'); sens.value = s.sens; p.querySelector('#v-sens').textContent = (+s.sens).toFixed(2);
    sens.oninput = () => (p.querySelector('#v-sens').textContent = (+sens.value).toFixed(2));
    p.querySelector('#set-inv').checked = s.invertY; p.querySelector('#set-vol').value = s.master; p.querySelector('#set-mus').value = s.music; p.querySelector('#set-sfx').value = s.sfx; p.querySelector('#set-cam').value = s.camera; p.querySelector('#set-fps').checked = s.fps; p.querySelector('#set-diff').value = s.difficulty || 'normal'; p.querySelector('#set-touch').checked = !!s.touch;
    p.querySelector('#set-ok').onclick = () => {
      this.handlers.click?.();
      this.handlers.setSettings({ quality: q.value, sens: +sens.value, invertY: p.querySelector('#set-inv').checked, master: +p.querySelector('#set-vol').value, music: +p.querySelector('#set-mus').value, sfx: +p.querySelector('#set-sfx').value, camera: p.querySelector('#set-cam').value, fps: p.querySelector('#set-fps').checked, difficulty: p.querySelector('#set-diff').value, touch: p.querySelector('#set-touch').checked });
      this.closeSub();
    };
    this.subEl.classList.remove('hidden');
  }
  showControls() {
    const p = this.el('sub-panel'); p.innerHTML = `<h2>מקשים</h2><table class="keys">${CONTROLS.map(([k, v]) => `<tr><td class="k">${k}</td><td>${v}</td></tr>`).join('')}</table><div class="buttons"><button class="primary" id="sub-close">חזרה</button></div>`;
    p.querySelector('#sub-close').onclick = () => this.closeSub(); this.subEl.classList.remove('hidden');
  }
  showCreditsPanel() {
    const p = this.el('sub-panel'); p.innerHTML = `<h2>קרדיטים</h2><div class="credits-text">
      <p><b>הבחור – בריחה בעיר</b></p><p>משחק התגנבות תלת-ממדי מקורי.</p>
      <p>העיר, הדמויות, הטקסטורות, הסאונד והמוזיקה נוצרים כולם בקוד, בזמן אמת.</p>
      <p>טכנולוגיה: Three.js, WebGL, WebAudio ו-Vite.</p>
      <p>כל הדמויות, השמות והמקומות בדיוניים. כל דמיון למציאות מקרי.</p>
      <p>אין במשחק אלימות. גיבור המשחק בורח, מסתתר ומסיח את הדעת, וזה הכול.</p></div>
      <div class="buttons"><button class="primary" id="sub-close">חזרה</button></div>`;
    p.querySelector('#sub-close').onclick = () => this.closeSub(); this.subEl.classList.remove('hidden');
  }
  credits() {
    const r = this.el('roll'); r.innerHTML = `<h1>הבחור</h1><h2>בריחה בעיר</h2><p>סוף הסיפור… בינתיים.</p><br>
      <p>דמויות:</p><p>יוסי · אבא · ר' אליעזר המשגיח · מנחם · דוד פרידמן · ברוך · שמוליק · נחמן · זלמן · הרב קלמן</p><br>
      <p>תכנות, גרפיקה פרוצדורלית, סאונד ומוזיקה: נוצרו בקוד</p><p>מנוע: Three.js</p><br><p>תודה ששיחקתם!</p><p class="small">אפשר להמשיך להסתובב בעיר ולהשלים משימות צד.</p>`;
    this.creditsEl.classList.remove('hidden'); r.style.animation = 'none'; void r.offsetWidth; r.style.animation = '';
    setTimeout(() => this.creditsEl.classList.add('hidden'), 22000);
    this.creditsEl.onclick = () => this.creditsEl.classList.add('hidden');
  }
  showArrest(text, { jail = false, retryLabel = 'חזרה לנקודת השמירה' } = {}) { this.el('arrest-text').textContent = text; this.el('btn-jail').style.display = jail ? '' : 'none'; this.el('btn-retry').textContent = retryLabel; this.arrestEl.classList.remove('hidden'); }
  hideArrest() { this.arrestEl.classList.add('hidden'); }
  fade(v) { this.fadeEl.style.opacity = v; }

  // ---------- notifications ----------
  toast(text, cls = '') { const t = $(`<div class="toast ${cls}">${text}</div>`); this.el('toasts').appendChild(t); setTimeout(() => t.classList.add('out'), 3200); setTimeout(() => t.remove(), 3800); }
  tip(text) { const t = this.el('tip'); t.textContent = text; t.classList.add('show'); clearTimeout(this._tipT); this._tipT = setTimeout(() => t.classList.remove('show'), 9000); }
  item(text) { const e = this.el('item'); e.textContent = text; e.classList.toggle('show', !!text); }
  banner(a, b, ms = 3500) { this.bannerEl.querySelector('.b1').textContent = a; this.bannerEl.querySelector('.b2').textContent = b; this.bannerEl.classList.remove('hidden'); this.bannerEl.classList.add('show'); clearTimeout(this._bT); this._bT = setTimeout(() => { this.bannerEl.classList.remove('show'); setTimeout(() => this.bannerEl.classList.add('hidden'), 600); }, ms); }
  camName(mode) { const e = this.el('camname'); e.textContent = '🎥 ' + CAM_NAMES[mode]; e.classList.add('show'); clearTimeout(this._cT); this._cT = setTimeout(() => e.classList.remove('show'), 1600); }
  phoneMsg(lines, ms = 4500) {
    const b = this.el('ph-body'); b.innerHTML = lines.map(([who, t, mine]) => `<div class="msg ${mine ? 'mine' : ''}"><b>${who}</b>${t}</div>`).join('');
    this.phone.classList.remove('hidden'); this.phone.classList.add('show'); clearTimeout(this._pT); this._pT = setTimeout(() => { this.phone.classList.remove('show'); setTimeout(() => this.phone.classList.add('hidden'), 500); }, ms);
  }

  // ---------- dialog ----------
  dialog(lines, done) { this.dialogQueue = { lines: [...lines], done }; this.dialogEl.classList.remove('hidden'); this.nextLine(); }
  nextLine() {
    const q = this.dialogQueue; if (!q) return;
    const l = q.lines.shift(); if (!l) { this.dialogEl.classList.add('hidden'); this.dialogQueue = null; q.done?.(); return; }
    this.el('dlg-who').textContent = l.who; const t = this.el('dlg-text'); t.textContent = ''; let i = 0; clearInterval(this._typeT);
    this._full = l.text; this._typeT = setInterval(() => { i += 2; t.textContent = l.text.slice(0, i); if (i >= l.text.length) clearInterval(this._typeT); }, 18);
  }
  advanceDialog() { const t = this.el('dlg-text'); if (t.textContent.length < (this._full || '').length) { clearInterval(this._typeT); t.textContent = this._full; return; } this.nextLine(); }
  get inDialog() { return !!this.dialogQueue; }

  // ---------- bubbles ----------
  bubble(obj, text, kind = 'chant', ms = 2600) {
    if (this.bubbles.length > 9) { const old = this.bubbles.shift(); old.el.remove(); }
    const el = $(`<div class="bubble ${kind}">${text}</div>`); this.bubbleLayer.appendChild(el);
    this.bubbles.push({ obj, el, until: performance.now() + ms, h: kind === 'police' ? 2.6 : 2.3 });
  }
  updateBubbles(camera, w, h) {
    const now = performance.now(); const v = this._v || (this._v = { x: 0, y: 0, z: 0 });
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i]; if (now > b.until || b.obj.slot < 0) { b.el.remove(); this.bubbles.splice(i, 1); continue; }
      const p = camera.userData.project(b.obj.x, (b.obj.y || 0) + b.h, b.obj.z);
      if (!p || p.z > 1) { b.el.style.display = 'none'; continue; }
      b.el.style.display = ''; b.el.style.transform = `translate(${(p.x * 0.5 + 0.5) * w}px, ${(-p.y * 0.5 + 0.5) * h}px) translate(-50%, -100%)`;
      b.el.style.opacity = Math.min(1, (b.until - now) / 400);
    }
  }

  // ---------- HUD update ----------
  updateHUD(s) {
    // objective
    this.el('obj-title').textContent = s.missionTitle || ''; this.el('obj-text').textContent = s.objective || ''; this.el('obj-progress').textContent = s.progress || '';
    // stars
    if (s.stars !== this.lastStars) { this.el('stars').innerHTML = [0, 1, 2, 3, 4].map(i => `<span class="${i < s.stars ? 'on' : ''}">★</span>`).join(''); this.lastStars = s.stars; this.el('stars').classList.add('pulse'); setTimeout(() => this.el('stars').classList.remove('pulse'), 600); }
    const df = this.el('detect-fill'); df.style.width = `${Math.round(s.detection * 100)}%`; df.style.background = s.detection >= 1 ? '#e8402a' : s.detection > 0.5 ? '#f0a020' : '#f2d04a';
    this.el('detect').classList.toggle('active', s.detection > 0.02 || s.stars > 0);
    this.el('detect-label').textContent = s.stars > 0 ? (s.lost ? 'מחפשים אותך…' : 'מרדף!') : s.detection > 0.02 ? 'חשד' : '';
    // stamina
    this.el('stamina-fill').style.width = `${Math.round(s.stamina * 100)}%`; this.el('stamina').classList.toggle('low', s.exhausted); this.el('stamina').classList.toggle('show', s.stamina < 0.99);
    // protest
    const ps = this.el('protest-state'); const pr = this.el('protest');
    pr.classList.toggle('locked', !s.protestUnlocked); pr.classList.toggle('ready', s.protestUnlocked && s.protestState === 'ready'); pr.classList.toggle('activep', s.protestState === 'active');
    ps.textContent = !s.protestUnlocked ? 'נפתח בהמשך' : s.protestState === 'ready' ? `מוכן · Q · ~${s.protestSize} איש` : s.protestState === 'phone' ? 'שולח הודעה…' : s.protestState === 'active' ? `פעיל · ${s.protestCount} מפגינים` : s.protestState === 'dispersing' ? 'מתפזרים…' : `טעינה · ${Math.ceil(s.protestCD)} שנ'`;
    this.el('protest-ring').style.setProperty('--p', s.protestState === 'cooldown' ? (1 - s.protestCD / s.protestCDMax) : 1);
    // vehicle speedometer
    const sp = this.el('speedo'); sp.classList.toggle('show', !!s.vehicle);
    if (s.vehicle) { this.el('speedo-val').textContent = s.vehicle.kmh; this.el('speedo-name').textContent = s.vehicle.name; const f = this.el('speedo-dmg-fill'); f.style.width = `${Math.round((1 - s.vehicle.damage) * 100)}%`; f.style.background = s.vehicle.damage > 0.7 ? '#e8402a' : s.vehicle.damage > 0.4 ? '#f0a020' : '#5bd46a'; }
    // prompt
    const pe = this.el('prompt'); if (s.prompt) { pe.innerHTML = `<span class="key">${s.promptKey || 'E'}</span> ${s.prompt}`; pe.classList.add('show'); } else pe.classList.remove('show');
    this.el('arrest-meter').classList.toggle('show', s.arrest > 0.01); this.el('arrest-fill').style.width = `${s.arrest * 100}%`;
    this.el('clock').textContent = (s.night > 0.5 ? '🌙 ' : '☀ ') + fmtTime(s.hours);
    this.el('hidden-ind').classList.toggle('show', !!s.hidden);
  }

  // rotating minimap
  drawMinimap(s) {
    const ctx = this.mini, W = 220, R = W / 2; const scale = 1.35; // px per metre
    const img = s.mapImage; const k = img.width / (HALF * 2);
    ctx.save(); ctx.clearRect(0, 0, W, W);
    ctx.beginPath(); ctx.arc(R, R, R - 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#26282c'; ctx.fillRect(0, 0, W, W);
    ctx.translate(R, R); ctx.rotate(s.camYaw); ctx.scale(scale / k, scale / k);
    ctx.drawImage(img, -(s.px + HALF) * k, -(s.pz + HALF) * k);
    ctx.restore(); ctx.save(); ctx.beginPath(); ctx.arc(R, R, R - 2, 0, Math.PI * 2); ctx.clip();
    const tr = (x, z) => { const dx = (x - s.px) * scale, dz = (z - s.pz) * scale; const c = Math.cos(s.camYaw), sn = Math.sin(s.camYaw); return [R + dx * c - dz * sn, R + dx * sn + dz * c]; };
    // drone footprint
    if (s.drone) { const [x, y] = tr(s.drone.x, s.drone.z); ctx.fillStyle = 'rgba(200,220,255,0.25)'; ctx.beginPath(); ctx.arc(x, y, s.drone.r * scale, 0, Math.PI * 2); ctx.fill(); }
    // vision cones
    for (const o of s.cones) {
      const [x, y] = tr(o.x, o.z); if ((x - R) ** 2 + (y - R) ** 2 > (R + 40) ** 2) continue;
      const ang = Math.atan2(Math.cos(o.yaw), Math.sin(o.yaw)) + s.camYaw; const rr = o.range * scale; const col = o.state === 'chase' ? '232,64,42' : o.state === 'suspicious' || o.state === 'search' ? '240,160,32' : '242,208,74';
      const g = ctx.createRadialGradient(x, y, 0, x, y, rr); g.addColorStop(0, `rgba(${col},0.45)`); g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, rr, ang - 0.61, ang + 0.61); ctx.closePath(); ctx.fill();
      ctx.fillStyle = `rgb(${col})`; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2); ctx.fill();
    }
    // GPS route
    if (s.route && s.route.length > 1) { ctx.lineCap = 'round'; ctx.lineJoin = 'round'; for (const [w, c] of [[7, 'rgba(0,0,0,0.55)'], [4, s.routeColor || '#ffd36a']]) { ctx.lineWidth = w; ctx.strokeStyle = c; ctx.beginPath(); s.route.forEach((p, i) => { const [x, y] = tr(p.x, p.z); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.stroke(); } }
    const blink = Math.sin(performance.now() / 90) > 0;
    for (const j of s.jeeps) { let [x, y] = tr(j.x, j.z); const dx = x - R, dy = y - R, d = Math.hypot(dx, dy); if (d > R - 8) { if (!j.sirens) continue; x = R + dx / d * (R - 8); y = R + dy / d * (R - 8); }
      ctx.save(); ctx.translate(x, y); ctx.rotate(-j.yaw + s.camYaw); ctx.fillStyle = j.sirens ? (blink ? '#ff3b30' : '#3a6bff') : '#9fb36a'; ctx.fillRect(-3.5, -5.5, 7, 11); ctx.strokeStyle = '#111'; ctx.lineWidth = 1.2; ctx.strokeRect(-3.5, -5.5, 7, 11); ctx.restore(); }
    // markers
    for (const m of s.markers) {
      let [x, y] = tr(m.x, m.z); const dx = x - R, dy = y - R; const d = Math.hypot(dx, dy); let edge = false;
      if (d > R - 12) { x = R + dx / d * (R - 12); y = R + dy / d * (R - 12); edge = true; }
      ctx.fillStyle = m.color || '#ffd36a'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.lineTo(x + 6, y); ctx.lineTo(x, y + 7); ctx.lineTo(x - 6, y); ctx.closePath(); ctx.fill(); ctx.stroke();
      if (edge) { ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1; }
    }
    ctx.restore();
    // player arrow (always up = camera forward)
    ctx.save(); ctx.translate(R, R); ctx.rotate(s.camYaw - s.pyaw + Math.PI);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
    // ring
    ctx.strokeStyle = s.stars > 0 ? 'rgba(232,64,42,0.9)' : 'rgba(255,255,255,0.5)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(R, R, R - 2, 0, Math.PI * 2); ctx.stroke();
    const n = this.el('mini-north'); const ang = s.camYaw; n.style.transform = `translate(${Math.sin(ang) * (R - 12)}px, ${-Math.cos(ang) * (R - 12)}px)`;
  }

  toggleMap(v, s) { this.mapEl.classList.toggle('hidden', !v); if (v) this.drawBigMap(s); }
  get mapOpen() { return !this.mapEl.classList.contains('hidden'); }
  drawBigMap(s) {
    const c = this.el('bigmap-canvas'); const ctx = c.getContext('2d'); const W = c.width; const k = W / (HALF * 2);
    ctx.drawImage(s.mapImage, 0, 0, W, W);
    const P = (x, z) => [(x + HALF) * k, (z + HALF) * k];
    ctx.fillStyle = 'rgba(70,120,200,0.55)'; for (const h of s.hideSpots) { const [x, y] = P(h.x, h.z); ctx.fillRect(x - 2, y - 2, 4, 4); }
    ctx.font = 'bold 15px Arial'; ctx.textAlign = 'center'; ctx.direction = 'rtl';
    for (const L of s.landmarks) { const [x, y] = P(L.x, L.z); ctx.fillStyle = L.friend ? '#3aa0ff' : '#2a2a2a'; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.strokeText(L.name, x, y - 9); ctx.fillStyle = '#111'; ctx.fillText(L.name, x, y - 9); }
    for (const o of s.cones) { const [x, y] = P(o.x, o.z); ctx.fillStyle = o.state === 'chase' ? '#e8402a' : '#d6a420'; ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill(); }
    for (const m of s.markers) { const [x, y] = P(m.x, m.z); ctx.fillStyle = m.color || '#ffcf40'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y - 10); ctx.lineTo(x + 8, y); ctx.lineTo(x, y + 10); ctx.lineTo(x - 8, y); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    const [px, py] = P(s.px, s.pz); ctx.save(); ctx.translate(px, py); ctx.rotate(-s.pyaw + Math.PI); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(8, 9); ctx.lineTo(0, 4); ctx.lineTo(-8, 9); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  toggleMissions(v, s) {
    this.missionsEl.classList.toggle('hidden', !v); if (!v) return;
    this.el('ms-main').innerHTML = s.main.map((m, i) => `<div class="ms ${i < s.mainIndex ? 'done' : i === s.mainIndex ? 'cur' : 'lock'}"><span class="n">${i + 1}</span>${m.title}${i === s.mainIndex ? `<div class="sub">${s.objective || ''}</div>` : ''}</div>`).join('');
    const side = this.el('ms-side'); side.innerHTML = '';
    if (!s.sideUnlocked) { side.innerHTML = '<div class="ms lock">נפתחות אחרי המשימה השנייה</div>'; return; }
    s.side.forEach(m => { const done = s.sideDone[m.id]; const act = s.sideActive === m.id; const e = $(`<div class="ms side ${done ? 'done' : ''} ${act ? 'cur' : ''}"><b>${m.title}</b> ${done ? '✔' : ''}<div class="sub">${m.desc}</div></div>`);
      if (!act) { const btn = $(`<button>${done ? 'לשחק שוב' : 'התחל'}</button>`); btn.onclick = () => { this.handlers.startSide(m.id); this.toggleMissions(false); }; e.appendChild(btn); } else { const btn = $(`<button>בטל</button>`); btn.onclick = () => { this.handlers.cancelSide(); this.toggleMissions(false); }; e.appendChild(btn); }
      side.appendChild(e); });
  }
  get missionsOpen() { return !this.missionsEl.classList.contains('hidden'); }
}
