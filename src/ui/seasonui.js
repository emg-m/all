// Season screens: trial (שפיטה), alert feed, coordinator room (חדר המתאם), season summary, day chip, touch controls
import { HALF } from '../world/city.js';

const $ = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const STATUS = { free: ['חופשי', '#5fd38a'], hiding: ['מסתתר הלילה', '#7ad3ff'], jail: ['בכלא 4', '#ff6a5a'] };

export function installSeasonUI(ui) {
  const root = ui.root;
  ui.chipEl = $(`<div id="season-chip"></div>`); ui.hud.appendChild(ui.chipEl);
  ui.feedEl = $(`<div id="feed"></div>`); ui.hud.appendChild(ui.feedEl);
  ui.trialEl = $(`<div id="trial" class="overlay hidden"><div class="panel trial-panel" id="trial-panel"></div></div>`); root.appendChild(ui.trialEl);
  ui.coordEl = $(`<div id="coord" class="overlay hidden"><div class="panel coord-panel">
    <div class="coord-head"><h2>📡 חדר המתאם</h2><div id="coord-sub"></div></div>
    <div class="coord-body"><div class="coord-mapwrap"><canvas id="coord-map" width="700" height="700"></canvas><div class="coord-maphint">לחיצה על רחוב במפה = הצבת ילד תצפית (₪20, ועוד ₪10 ליום)</div></div>
    <div class="coord-side" id="coord-side"></div></div><div class="hint">N או Esc לסגירה</div></div></div>`); root.appendChild(ui.coordEl);
  ui.endEl = $(`<div id="season-end" class="overlay hidden"><div class="panel end-panel" id="end-panel"></div></div>`); root.appendChild(ui.endEl);
  ui.heroEl = $(`<div id="hero-ind"></div>`); ui.hud.appendChild(ui.heroEl);

  ui.setChip = (html) => { if (html !== ui._chip) { ui._chip = html; ui.chipEl.innerHTML = html; } };
  ui.setHero = (html) => { if (html !== ui._hero) { ui._hero = html; ui.heroEl.innerHTML = html; } };
  ui.feedPush = (who, text, kind = '') => {
    const e = $(`<div class="fd ${kind}"><b>${who}</b><span>${text}</span></div>`); ui.feedEl.prepend(e);
    while (ui.feedEl.children.length > 4) ui.feedEl.lastChild.remove();
    setTimeout(() => e.classList.add('old'), 14000); setTimeout(() => e.remove(), 15000);
  };

  // ---- trial ----
  ui.showTrial = (d, choose, done) => {
    const P = root.querySelector('#trial-panel'); ui.trialEl.classList.remove('hidden');
    const rows = d.charges.map(c => `<tr><td>${c.t}${c.note ? ` <span class="note">(${c.note})</span>` : ''}</td><td class="days">${c.d} ימים</td></tr>`).join('');
    P.innerHTML = `<div class="tr-top">⚖ בסיס מ"צ · חדר השיפוט · יום ${d.day}</div><h2>שפיטה בפני קצין שיפוט</h2>
      <p class="tr-intro">אחרי לילה בתא המעצר הובאת לשפיטה משמעתית. הקצין פותח תיק ומקריא את סעיפי האישום:</p>
      <table class="tr-table">${rows}<tr class="sum"><td>סה"כ לפי החוק</td><td class="days">${d.total} ימים</td></tr></table>
      <div class="tr-record">התיק שלך: ${d.record.arrests} מעצרים · ${d.record.convictions} הרשעות קודמות · ${d.record.escapes} בריחות · ${d.record.served} ימים שכבר ישבת</div>
      <p class="tr-q">הקצין מרים את הראש: "יש לך מה להגיד להגנתך?"</p><div class="tr-opts" id="tr-opts"></div>`;
    const box = P.querySelector('#tr-opts');
    d.options.forEach(o => { const b = $(`<button class="${o.disabled ? 'off' : ''}"><b>${o.label}</b><span>${o.sub}</span></button>`); b.disabled = !!o.disabled;
      b.onclick = () => { ui.handlers.click?.(); const v = choose(o);
        P.innerHTML = `<div class="tr-top">⚖ גזר הדין</div><p class="tr-intro">${v.text}</p><div class="tr-verdict">נגזרו עליך<br><b>${v.days}</b><br>ימי מחבוש בכלא 4</div>
          <p class="tr-note">בכלא אפשר לחכות לשחרור (לישון על הדרגש – כל לילה = יום), לקבל שחרור מוקדם על התנהגות טובה אחרי שני שליש, או לנסות לברוח… בריחה תוסיף 10 ימים בשפיטה הבאה.</p>
          <div class="buttons"><button class="primary" id="tr-go">לכלא 4</button></div>`;
        P.querySelector('#tr-go').onclick = () => { ui.handlers.click?.(); ui.trialEl.classList.add('hidden'); done?.(); }; };
      box.appendChild(b); });
  };
  Object.defineProperty(ui, 'trialOpen', { get: () => !ui.trialEl.classList.contains('hidden') });

  // ---- coordinator room ----
  ui.showCoord = (getState, actions) => {
    ui.coordEl.classList.remove('hidden'); ui._coordState = getState; ui._coordActions = actions; ui.drawCoord();
    const c = root.querySelector('#coord-map');
    c.onclick = (e) => { const r = c.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width * HALF * 2 - HALF, z = (e.clientY - r.top) / r.height * HALF * 2 - HALF; actions.placeLookout(x, z); ui.drawCoord(); };
  };
  ui.hideCoord = () => ui.coordEl.classList.add('hidden');
  Object.defineProperty(ui, 'coordOpen', { get: () => !ui.coordEl.classList.contains('hidden') });
  ui.drawCoord = () => {
    const s = ui._coordState(); const A = ui._coordActions;
    root.querySelector('#coord-sub').innerHTML = `יום <b>${s.day}</b> מתוך ${s.seasonDays} · ${s.opIcon} ${s.opName} · קופה: <b>₪${s.money}</b>${s.purim ? ' · 🎭 פורים' : ''}`;
    const c = root.querySelector('#coord-map'); const ctx = c.getContext('2d'); const W = c.width; const k = W / (HALF * 2); const P = (x, z) => [(x + HALF) * k, (z + HALF) * k];
    ctx.drawImage(s.mapImage, 0, 0, W, W);
    // heat
    for (let i = 0; i < 64; i++) { const h = s.heat[i]; if (h < 0.15) continue; const x = (i % 8) * 80 * k, y = Math.floor(i / 8) * 80 * k; ctx.fillStyle = `rgba(230,50,30,${Math.min(0.45, h * 0.12)})`; ctx.fillRect(x, y, 80 * k, 80 * k); }
    ctx.font = 'bold 13px Arial'; ctx.textAlign = 'center'; ctx.direction = 'rtl';
    for (const b of s.blocks) { const [x, y] = P(b.x, b.z); ctx.fillStyle = '#ff9a2a'; ctx.fillRect(x - 6, y - 6, 12, 12); ctx.strokeStyle = '#000'; ctx.strokeRect(x - 6, y - 6, 12, 12); }
    for (const j of s.jeeps) { const [x, y] = P(j.x, j.z); ctx.fillStyle = j.sirens ? '#ff3030' : '#6a7a40'; ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill(); ctx.strokeStyle = '#000'; ctx.stroke(); }
    for (const o of s.officers) { const [x, y] = P(o.x, o.z); ctx.fillStyle = o.state === 'chase' ? '#e8402a' : '#d6a420'; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 7); ctx.fill(); }
    for (const n of s.net) { if (!n.home) continue; const [x, y] = P(n.home.x, n.home.z); const col = STATUS[n.status][1]; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = n.raid ? '#ff2020' : '#000'; ctx.stroke(); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.strokeText(n.name, x, y - 12); ctx.fillStyle = '#fff'; ctx.fillText(n.name, x, y - 12); if (n.raid) { ctx.fillStyle = '#ff3030'; ctx.fillText('⚠ פשיטה', x, y + 22); } }
    for (const l of s.lookouts) { const [x, y] = P(l.x, l.z); ctx.fillStyle = '#ffd34a'; ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(255,211,74,.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, 38 * k, 0, 7); ctx.stroke(); ctx.fillStyle = '#ffd34a'; ctx.fillText('🧒' + l.name, x, y + 16); }
    for (const t of s.tunnels) { const [x, y] = P(t.x, t.z); ctx.fillStyle = '#b48aff'; ctx.fillRect(x - 4, y - 4, 8, 8); }
    for (const h of s.heroes) { const [x, y] = P(h.x, h.z); ctx.fillStyle = h.active ? '#fff' : '#9ad'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#000'; ctx.fillText(h.icon, x, y + 4); }
    // side panel
    const side = root.querySelector('#coord-side');
    const netRows = s.net.map((n, i) => `<div class="cn"><span class="dot" style="background:${STATUS[n.status][1]}"></span><b>${n.name}</b> <span class="st">${STATUS[n.status][0]}${n.status === 'jail' ? ` · עוד ${n.days} ימים` : ''}</span>${n.raid ? `<div class="raid">⚠ פשיטה הלילה ב-1:30! ${n.canPhone ? `<button data-warn="${i}">להזהיר בטלפון (דרך הילד)</button>` : 'אין ילד תצפית ליד הבית – צריך ללכת אליו (E ליד הדלת)'}</div>` : ''}${n.status === 'jail' ? '<div class="sub">אפשר לחלץ: לפרוץ את התא שלו בכלא 4</div>' : ''}</div>`).join('');
    side.innerHTML = `<h3>הבחורים ברשת</h3>${netRows}
      <h3>ילדי תצפית (${s.lookouts.length}/${s.maxLookouts})</h3>${s.lookouts.map((l, i) => `<div class="cn">🧒 <b>${l.name}</b> · ${l.street} <button data-rm="${i}">לשחרר</button></div>`).join('') || '<div class="sub">אין עדיין. לחץ על המפה כדי להציב.</div>'}
      <h3>פעולות</h3>
      <button class="act" data-a="pickup" ${s.canPickup ? '' : 'disabled'}>🚕 לשלוח את שמעון לאסוף את יוסי ${s.canPickup ? '' : `<span>(${s.pickupWhy})</span>`}</button>
      <button class="act" data-a="switch" ${s.canSwitch ? '' : 'disabled'}>🔄 לעבור ל${s.otherHero} ${s.canSwitch ? '' : `<span>(${s.switchWhy})</span>`}</button>
      <h3>קופת הרשת · ₪${s.money}</h3>
      ${s.shop.map((it, i) => `<button class="act" data-buy="${i}" ${it.disabled ? 'disabled' : ''}>${it.icon} ${it.label} <span>${it.sub}</span></button>`).join('')}
      <h3>הישגים (${s.achDone}/${s.achTotal})</h3><div class="ach">${s.ach.map(a => `<span class="${a.done ? 'on' : ''}" title="${a.d}">🏆 ${a.t}</span>`).join('')}</div>`;
    side.querySelectorAll('[data-warn]').forEach(b => (b.onclick = () => { ui.handlers.click?.(); A.warn(+b.dataset.warn); ui.drawCoord(); }));
    side.querySelectorAll('[data-rm]').forEach(b => (b.onclick = () => { ui.handlers.click?.(); A.removeLookout(+b.dataset.rm); ui.drawCoord(); }));
    side.querySelectorAll('[data-buy]').forEach(b => (b.onclick = () => { ui.handlers.click?.(); A.buy(+b.dataset.buy); ui.drawCoord(); }));
    side.querySelectorAll('[data-a]').forEach(b => (b.onclick = () => { ui.handlers.click?.(); A[b.dataset.a](); }));
  };

  // ---- season end ----
  ui.showSeasonEnd = (s, done) => {
    const P = root.querySelector('#end-panel'); ui.endEl.classList.remove('hidden');
    P.innerHTML = `<h2>סוף העונה</h2><div class="end-grade">${s.grade}</div>
      <div class="end-grid"><div><b>${s.free}/${s.total}</b><span>בחורים חופשיים</span></div><div><b>${s.record.arrests}</b><span>מעצרים</span></div><div><b>${s.record.served}</b><span>ימים בכלא</span></div>
      <div><b>${s.record.warned}</b><span>אזהרות שהצילו</span></div><div><b>${s.record.rescued}</b><span>חילוצים</span></div><div><b>₪${s.money}</b><span>בקופה</span></div><div><b>${s.ach}/${s.achTotal}</b><span>הישגים</span></div><div><b>${s.record.escapes}</b><span>בריחות מהכלא</span></div></div>
      <p>העונה נגמרה, אבל העיר ממשיכה. אפשר להמשיך לשחק – כל יום מביא מבצע חדש.</p><div class="buttons"><button class="primary" id="end-ok">להמשיך</button></div>`;
    P.querySelector('#end-ok').onclick = () => { ui.handlers.click?.(); ui.endEl.classList.add('hidden'); done?.(); };
  };
  Object.defineProperty(ui, 'endOpen', { get: () => !ui.endEl.classList.contains('hidden') });
}
