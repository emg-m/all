// On-screen touch controls: left stick to move, drag on the right half to look, action buttons
const BTNS = [['Space', 'קפיצה'], ['ShiftLeft', 'ריצה', 'hold'], ['KeyE', 'E'], ['KeyF', 'רכב'], ['KeyC', 'כפיפה'], ['KeyQ', 'הזעקה'], ['KeyT', 'טלפון'], ['KeyN', 'מתאם'], ['KeyX', 'דמות'], ['KeyV', 'מצלמה'], ['Escape', '☰']];

export function installTouch(input, root) {
  const el = document.createElement('div'); el.id = 'touch'; el.className = 'hidden';
  el.innerHTML = `<div class="t-stick"><div class="t-knob"></div></div><div class="t-look"></div><div class="t-btns">${BTNS.map(([k, l, h]) => `<button data-k="${k}" ${h ? 'data-hold="1"' : ''}>${l}</button>`).join('')}</div>`;
  root.appendChild(el);
  const stick = el.querySelector('.t-stick'), knob = el.querySelector('.t-knob'), look = el.querySelector('.t-look');
  let sid = null, sx = 0, sy = 0, lid = null, lx = 0, ly = 0;
  stick.addEventListener('touchstart', e => { const t = e.changedTouches[0]; sid = t.identifier; const r = stick.getBoundingClientRect(); sx = r.left + r.width / 2; sy = r.top + r.height / 2; e.preventDefault(); }, { passive: false });
  look.addEventListener('touchstart', e => { const t = e.changedTouches[0]; lid = t.identifier; lx = t.clientX; ly = t.clientY; e.preventDefault(); }, { passive: false });
  addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === sid) { let dx = (t.clientX - sx) / 55, dy = (t.clientY - sy) / 55; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } input.touchAxis.x = dx; input.touchAxis.y = -dy; knob.style.transform = `translate(${dx * 40}px, ${dy * 40}px)`; }
      if (t.identifier === lid) { input.mouseDX += (t.clientX - lx) * 1.6; input.mouseDY += (t.clientY - ly) * 1.6; lx = t.clientX; ly = t.clientY; }
    }
  }, { passive: true });
  addEventListener('touchend', e => { for (const t of e.changedTouches) { if (t.identifier === sid) { sid = null; input.touchAxis.x = input.touchAxis.y = 0; knob.style.transform = ''; } if (t.identifier === lid) lid = null; } });
  el.querySelectorAll('button').forEach(b => {
    const k = b.dataset.k;
    b.addEventListener('touchstart', e => { e.preventDefault(); if (b.dataset.hold) { if (input.keys.has(k)) { input.keys.delete(k); b.classList.remove('on'); } else { input.keys.add(k); b.classList.add('on'); } return; } input.pressed.add(k); input.keys.add(k); }, { passive: false });
    b.addEventListener('touchend', e => { e.preventDefault(); if (!b.dataset.hold) input.keys.delete(k); }, { passive: false });
  });
  return { show: v => el.classList.toggle('hidden', !v) };
}
