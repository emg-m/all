// Procedural canvas textures (no external assets)
import * as THREE from 'three';
import { mulberry32, makeNoise2D, clamp } from './util.js';

const FONT = 'Arial, "Segoe UI", sans-serif';
let maxAniso = 4;
export function setMaxAniso(a) { maxAniso = a; }

export function canvas(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d', { willReadFrequently: true }); return c;
}

export function toTex(c, { srgb = true, repeat = true, aniso = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = aniso ? maxAniso : 1;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

// Fill canvas pixels using a per-pixel function (r,g,b in 0..255)
function pixels(c, fn) {
  const ctx = c.getContext('2d'); const img = ctx.getImageData(0, 0, c.width, c.height); const d = img.data;
  const out = [0, 0, 0];
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    fn(x, y, out); const i = (y * c.width + x) * 4; d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2]; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

// Build a tangent-space normal map from a grayscale height canvas
export function heightToNormal(hc, strength = 2) {
  const w = hc.width, h = hc.height; const src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const c = canvas(w, h); const ctx = c.getContext('2d'); const img = ctx.createImageData(w, h); const d = img.data;
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    let nx = -dx, ny = dy, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * w + x) * 4; d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = toTex(c, { srgb: false }); return t;
}

// ---------- Jerusalem stone wall (base + height) ----------
function stoneBase(w, h, seed, tint = [222, 205, 170], rows = 8, cols = 4) {
  const rnd = mulberry32(seed); const N = makeNoise2D(seed);
  const col = canvas(w, h), hgt = canvas(w, h);
  const bh = h / rows; const offs = []; const tints = [];
  for (let r = 0; r < rows; r++) { offs.push(r % 2 ? 0.5 : 0); const rowT = []; for (let k = 0; k < cols + 2; k++) rowT.push(0.86 + rnd() * 0.22); tints.push(rowT); }
  const mort = 3;
  const cctx = col.getContext('2d'); const cimg = cctx.createImageData(w, h); const cd = cimg.data;
  const hctx = hgt.getContext('2d'); const himg = hctx.createImageData(w, h); const hd = himg.data;
  const bw = w / cols;
  for (let y = 0; y < h; y++) {
    const r = Math.floor(y / bh); const yy = y - r * bh;
    for (let x = 0; x < w; x++) {
      const xs = x + offs[r] * bw; const k = Math.floor(xs / bw); const xx = xs - k * bw;
      const edge = Math.min(yy, bh - yy, xx, bw - xx);
      const n = N.fbm(x / 22, y / 22, 4), n2 = N.noise(x / 3, y / 3);
      const chisel = N.noise(x / 1.6 + k * 7, y / 1.6) * 0.15;
      let t = tints[r][(k % (cols + 1) + cols + 1) % (cols + 1)] * (0.82 + n * 0.3 + n2 * 0.06 - chisel * 0.5);
      let hh = 0.7 + n * 0.25 + chisel;
      const i = (y * w + x) * 4;
      if (edge < mort) { t = 0.72 + n2 * 0.1; hh = 0.15; cd[i] = 190 * t; cd[i + 1] = 182 * t; cd[i + 2] = 165 * t; }
      else {
        const bevel = clamp((edge - mort) / 6, 0, 1); hh *= 0.6 + 0.4 * bevel;
        const dirt = clamp(N.fbm(x / 60 + 3, y / 90, 3) - 0.45, 0, 1) * 0.6;
        cd[i] = tint[0] * t * (1 - dirt * 0.5); cd[i + 1] = tint[1] * t * (1 - dirt * 0.55); cd[i + 2] = tint[2] * t * (1 - dirt * 0.6);
      }
      cd[i + 3] = 255; const hv = clamp(hh, 0, 1) * 255; hd[i] = hd[i + 1] = hd[i + 2] = hv; hd[i + 3] = 255;
    }
  }
  cctx.putImageData(cimg, 0, 0); hctx.putImageData(himg, 0, 0);
  return { col, hgt };
}

function plasterBase(w, h, seed, tint = [226, 218, 200], peel = 0.5) {
  const N = makeNoise2D(seed);
  const col = canvas(w, h), hgt = canvas(w, h);
  const cctx = col.getContext('2d'); const cimg = cctx.createImageData(w, h); const cd = cimg.data;
  const hctx = hgt.getContext('2d'); const himg = hctx.createImageData(w, h); const hd = himg.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const n = N.fbm(x / 40, y / 40, 5); const fine = N.noise(x / 2, y / 2);
    const p = N.fbm(x / 140 + 10, y / 110, 5);
    const streak = clamp(N.fbm(x / 8, y / 120 + 5, 3) - 0.5, 0, 1) * 0.5;
    let r, g, b, hh;
    if (p > 0.7 - peel * 0.05 && p < 0.95) { // peeled: show concrete/brick under
      const brick = ((Math.floor(y / 14) + (Math.floor(x / 30 + (Math.floor(y / 14) % 2) * 0.5))) % 2) * 0.05;
      const t = 0.55 + n * 0.25 + brick; r = 165 * t + 20; g = 150 * t + 10; b = 135 * t; hh = 0.2 + fine * 0.1;
    } else {
      const t = 0.86 + n * 0.2 + fine * 0.04 - streak * 0.4; r = tint[0] * t; g = tint[1] * t; b = tint[2] * t; hh = 0.65 + n * 0.25 + fine * 0.08;
      if (p > 0.68 - peel * 0.05) { hh += 0.15; r *= 0.9; g *= 0.9; b *= 0.88; } // raised edge of peel
    }
    cd[i] = r; cd[i + 1] = g; cd[i + 2] = b; cd[i + 3] = 255; hd[i] = hd[i + 1] = hd[i + 2] = clamp(hh, 0, 1) * 255; hd[i + 3] = 255;
  }
  cctx.putImageData(cimg, 0, 0); hctx.putImageData(himg, 0, 0);
  return { col, hgt };
}

// Facade: tile of 8 window modules x 4 floors. module = 3m wide x 3m tall
export function makeFacade(kind, seed) {
  const W = 1024, H = 512; // 24m x 12m  => ~42 px / m
  const base = kind.startsWith('stone') ? stoneBase(W, H, seed, kind === 'stoneDark' ? [200, 180, 145] : [226, 210, 172], 24, 20) : plasterBase(W, H, seed, kind === 'plaster2' ? [232, 214, 170] : [224, 220, 208], kind === 'plaster2' ? 0.8 : 0.5);
  const rnd = mulberry32(seed * 7 + 3);
  const col = base.col, hgt = base.hgt; const em = canvas(W / 2, H / 2); const rm = canvas(W / 2, H / 2);
  const c = col.getContext('2d'), hc = hgt.getContext('2d'), ec = em.getContext('2d'), rc = rm.getContext('2d');
  ec.fillStyle = '#000'; ec.fillRect(0, 0, em.width, em.height); rc.fillStyle = 'rgb(0,235,0)'; rc.fillRect(0, 0, rm.width, rm.height);
  const mw = W / 8, mh = H / 4;
  for (let f = 0; f < 4; f++) for (let m = 0; m < 8; m++) {
    const x0 = m * mw, y0 = f * mh; const ww = mw * (0.42 + (m % 3 === 1 ? 0.12 : 0)), wh = mh * 0.5;
    const wx = x0 + (mw - ww) / 2, wy = y0 + mh * 0.22;
    // frame / sill
    c.fillStyle = kind.startsWith('stone') ? 'rgba(240,232,210,1)' : 'rgba(200,196,186,1)';
    c.fillRect(wx - 5, wy + wh, ww + 10, 7);
    hc.fillStyle = '#ddd'; hc.fillRect(wx - 5, wy + wh, ww + 10, 7);
    // glass (dark, slight reflection gradient)
    const g = c.createLinearGradient(wx, wy, wx + ww, wy + wh); g.addColorStop(0, '#2b333c'); g.addColorStop(0.5, '#47525e'); g.addColorStop(1, '#1d232a');
    c.fillStyle = g; c.fillRect(wx, wy, ww, wh);
    hc.fillStyle = '#222'; hc.fillRect(wx, wy, ww, wh);
    rc.fillStyle = 'rgb(0,18,0)'; rc.fillRect(wx / 2, wy / 2, ww / 2, wh / 2); // glossy glass
    // aluminium frame & mullion
    c.strokeStyle = '#c9c9c4'; c.lineWidth = 3; c.strokeRect(wx, wy, ww, wh); c.beginPath(); c.moveTo(wx + ww / 2, wy); c.lineTo(wx + ww / 2, wy + wh); c.stroke();
    const lit = rnd() < 0.45; const warm = rnd();
    // shutters (trisim) partly closed
    const shut = rnd(); let shutH = 0;
    if (shut < 0.6) {
      shutH = wh * (0.15 + rnd() * 0.85);
      const sc = rnd() < 0.5 ? [190, 190, 180] : rnd() < 0.5 ? [150, 160, 150] : [205, 200, 185];
      for (let yy = 0; yy < shutH; yy += 4) { c.fillStyle = `rgb(${sc[0] - (yy % 8 ? 12 : 0)},${sc[1] - (yy % 8 ? 12 : 0)},${sc[2] - (yy % 8 ? 12 : 0)})`; c.fillRect(wx, wy + yy, ww, 4); }
      hc.fillStyle = '#888'; hc.fillRect(wx, wy, ww, shutH); rc.fillStyle = 'rgb(0,150,0)'; rc.fillRect(wx / 2, wy / 2, ww / 2, shutH / 2);
      c.fillStyle = '#777'; c.fillRect(wx - 4, wy - 10, ww + 8, 10); // shutter box
    }
    // window bars on some lower windows
    if (f === 3 && rnd() < 0.5) { c.strokeStyle = '#333'; c.lineWidth = 2; for (let xx = wx + 8; xx < wx + ww; xx += 10) { c.beginPath(); c.moveTo(xx, wy); c.lineTo(xx, wy + wh); c.stroke(); } }
    // emissive (lit window)
    if (lit) {
      const ex = wx / 2, ey = (wy + shutH) / 2, ew = ww / 2, eh = (wh - shutH) / 2;
      if (eh > 2) {
        const col2 = warm < 0.75 ? `rgb(255,${190 + Math.floor(rnd() * 40)},${110 + Math.floor(rnd() * 50)})` : 'rgb(200,230,255)';
        ec.fillStyle = col2; ec.fillRect(ex + 1, ey + 1, ew - 2, eh - 2);
        // curtain silhouette
        ec.fillStyle = 'rgba(0,0,0,0.35)'; ec.fillRect(ex + 1, ey + 1, ew * 0.25, eh - 2);
      }
    }
  }
  // grime streaks below sills
  c.globalAlpha = 0.08; c.fillStyle = '#3a3020';
  for (let i = 0; i < 60; i++) { const x = rnd() * W; const y = rnd() * H; c.fillRect(x, y, 2 + rnd() * 3, 20 + rnd() * 60); }
  c.globalAlpha = 1;
  const map = toTex(col); const normalMap = heightToNormal(hgt, 3); const emissiveMap = toTex(em); const roughnessMap = toTex(rm, { srgb: false });
  return { map, normalMap, emissiveMap, roughnessMap };
}

// Plain wall (sides, ground floors) from a base without windows
export function makeWall(kind, seed) {
  const W = 512, H = 512;
  const base = kind.startsWith('stone') ? stoneBase(W, H, seed, [226, 210, 172], 24, 10) : plasterBase(W, H, seed, [224, 220, 208], 0.6);
  return { map: toTex(base.col), normalMap: heightToNormal(base.hgt, 3) };
}

// Shop ground floor strip: 4 shops of 6m each per 24m, 4m tall
const SHOP_NAMES = ['מכולת', 'ספרים וסת"ם', 'כלי בית', 'ירקות ופירות', 'ממתקים', 'כובעים', 'חליפות', 'מאפייה', 'כלי כתיבה', 'צעצועים', 'אופטיקה', 'כלי עבודה', 'בגדי ילדים', 'יין ומשקאות', 'שעונים', 'תכשיטים'];
export function makeShopfront(seed) {
  const W = 1024, H = 160; // 24m x 3.6m
  const base = stoneBase(W, H, seed + 5, [215, 200, 168], 8, 20);
  const c = base.col.getContext('2d'); const hc = base.hgt.getContext('2d');
  const em = canvas(W / 2, H / 2); const ec = em.getContext('2d'); ec.fillStyle = '#000'; ec.fillRect(0, 0, em.width, em.height);
  const rnd = mulberry32(seed);
  const sw = W / 4;
  for (let s = 0; s < 4; s++) {
    const x0 = s * sw + 10, w = sw - 20; const top = 40, bottom = H;
    const closed = rnd() < 0.3;
    if (closed) { // rolling shutter
      for (let y = top; y < bottom; y += 5) { c.fillStyle = (y / 5) % 2 ? '#8f9396' : '#a5a9ac'; c.fillRect(x0, y, w, 5); }
      c.fillStyle = 'rgba(40,40,40,0.5)'; c.font = `bold 20px ${FONT}`; c.direction = 'rtl'; c.textAlign = 'center'; c.fillText('סגור', x0 + w / 2, top + 50);
    } else {
      const g = c.createLinearGradient(0, top, 0, bottom); g.addColorStop(0, '#30373e'); g.addColorStop(1, '#151a1f');
      c.fillStyle = g; c.fillRect(x0, top, w, bottom - top);
      // shelves / goods silhouettes
      for (let k = 0; k < 2; k++) { const yy = top + 14 + k * 48; c.fillStyle = '#5a4a38'; c.fillRect(x0 + 6, yy + 30, w - 12, 4);
        for (let i = 0; i < 14; i++) { c.fillStyle = `hsl(${Math.floor(rnd() * 360)},${30 + rnd() * 40}%,${35 + rnd() * 30}%)`; c.fillRect(x0 + 8 + i * (w - 16) / 14, yy + 8 + rnd() * 8, (w - 16) / 16, 22 - rnd() * 8); } }
      // door
      c.fillStyle = 'rgba(180,200,210,0.25)'; c.fillRect(x0 + w * 0.35, top + 10, w * 0.3, bottom - top - 10);
      c.strokeStyle = '#bbb'; c.lineWidth = 3; c.strokeRect(x0, top, w, bottom - top);
      ec.fillStyle = 'rgb(255,214,150)'; ec.fillRect(x0 / 2 + 2, top / 2 + 2, w / 2 - 4, (bottom - top) / 2 - 4);
    }
    hc.fillStyle = '#333'; hc.fillRect(x0, top, w, bottom - top);
    // sign
    const hue = Math.floor(rnd() * 360);
    c.fillStyle = `hsl(${hue},55%,${28 + rnd() * 20}%)`; c.fillRect(x0, 4, w, top - 8);
    c.fillStyle = '#fff'; c.font = `bold 26px ${FONT}`; c.direction = 'rtl'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const name = SHOP_NAMES[Math.floor(rnd() * SHOP_NAMES.length)];
    c.fillText(name, x0 + w / 2, top / 2);
    ec.fillStyle = `hsl(${hue},60%,45%)`; ec.fillRect(x0 / 2, 2, w / 2, top / 2 - 4);
    ec.fillStyle = '#fff'; ec.font = `bold 13px ${FONT}`; ec.direction = 'rtl'; ec.textAlign = 'center'; ec.textBaseline = 'middle'; ec.fillText(name, x0 / 2 + w / 4, top / 4);
  }
  return { map: toTex(base.col), normalMap: heightToNormal(base.hgt, 2), emissiveMap: toTex(em) };
}

export function makeRoof(seed) {
  const W = 512, H = 512; const N = makeNoise2D(seed); const c = canvas(W, H);
  pixels(c, (x, y, o) => {
    const n = N.fbm(x / 30, y / 30, 5); const f = N.noise(x / 2, y / 2); const st = N.fbm(x / 60 + 4, y / 60, 3);
    const t = 0.7 + n * 0.25 + f * 0.05 - Math.max(0, st - 0.55) * 0.9;
    const seam = (x % 128 < 2 || y % 128 < 2) ? 0.8 : 1;
    o[0] = 172 * t * seam; o[1] = 168 * t * seam; o[2] = 160 * t * seam;
  });
  const h = canvas(W, H); pixels(h, (x, y, o) => { const v = N.fbm(x / 12, y / 12, 4) * 255; o[0] = o[1] = o[2] = v; });
  return { map: toTex(c), normalMap: heightToNormal(h, 2) };
}

export function makeAsphalt(seed, lines = true) {
  const W = 512, H = 512; const N = makeNoise2D(seed); const c = canvas(W, H); const rnd = mulberry32(seed);
  pixels(c, (x, y, o) => {
    const n = N.fbm(x / 20, y / 20, 4), f = N.noise(x * 0.9, y * 0.9), p = N.fbm(x / 90 + 7, y / 90, 3);
    const t = 0.32 + n * 0.12 + f * 0.1 + (p > 0.6 ? 0.05 : 0);
    o[0] = 70 * t + 14; o[1] = 72 * t + 15; o[2] = 78 * t + 18;
  });
  const ctx = c.getContext('2d');
  // cracks
  ctx.strokeStyle = 'rgba(15,15,15,0.55)'; ctx.lineWidth = 1.2;
  for (let i = 0; i < 14; i++) { let x = rnd() * W, y = rnd() * H; ctx.beginPath(); ctx.moveTo(x, y); for (let k = 0; k < 12; k++) { x += (rnd() - 0.5) * 30; y += (rnd() - 0.5) * 30; ctx.lineTo(x, y); } ctx.stroke(); }
  // patches
  for (let i = 0; i < 4; i++) { ctx.fillStyle = 'rgba(30,30,32,0.35)'; ctx.fillRect(rnd() * W, rnd() * H, 40 + rnd() * 80, 30 + rnd() * 60); }
  if (lines) { // road tile: u across width (8m), v along length (8m) ; center dashed line + edge lines
    ctx.fillStyle = 'rgba(235,235,225,0.9)'; ctx.fillRect(W / 2 - 4, 0, 8, H * 0.5);
    ctx.fillStyle = 'rgba(240,230,210,0.85)'; ctx.fillRect(14, 0, 6, H); ctx.fillRect(W - 20, 0, 6, H);
    // wear
    const N2 = makeNoise2D(seed + 9); const img = ctx.getImageData(0, 0, W, H); const d = img.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = N2.fbm(x / 6, y / 6, 2); if (k < 0.35) { const i = (y * W + x) * 4; if (d[i] > 150) { d[i] *= 0.55; d[i + 1] *= 0.55; d[i + 2] *= 0.55; } } }
    ctx.putImageData(img, 0, 0);
  }
  const h = canvas(256, 256); const N3 = makeNoise2D(seed + 2); pixels(h, (x, y, o) => { const v = (N3.noise(x * 1.5, y * 1.5) * 0.6 + N3.fbm(x / 10, y / 10, 3) * 0.4) * 255; o[0] = o[1] = o[2] = v; });
  return { map: toTex(c), normalMap: heightToNormal(h, 1.5) };
}

export function makeCrosswalk() {
  const c = canvas(256, 256); const ctx = c.getContext('2d'); ctx.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 6; i++) { ctx.fillStyle = 'rgba(240,240,235,0.88)'; ctx.fillRect(i * 44 + 8, 0, 26, 256); }
  const t = toTex(c); return t;
}

export function makePaving(seed, tint = [175, 172, 165]) {
  const W = 512, H = 512; const N = makeNoise2D(seed); const c = canvas(W, H), h = canvas(W, H); const rnd = mulberry32(seed);
  const tile = 64; const tt = [];
  for (let i = 0; i < 64; i++) tt.push(0.85 + rnd() * 0.25);
  pixels(c, (x, y, o) => {
    const tx = Math.floor(x / tile), ty = Math.floor(y / tile); const ex = x % tile, ey = y % tile; const edge = Math.min(ex, ey, tile - ex, tile - ey);
    const n = N.fbm(x / 16, y / 16, 4); let t = tt[(tx * 7 + ty * 13) % 64] * (0.8 + n * 0.3);
    if (edge < 2) t *= 0.55;
    o[0] = tint[0] * t; o[1] = tint[1] * t; o[2] = tint[2] * t;
  });
  pixels(h, (x, y, o) => { const ex = x % tile, ey = y % tile; const edge = Math.min(ex, ey, tile - ex, tile - ey); const v = edge < 2 ? 40 : 200 + N.noise(x / 3, y / 3) * 40; o[0] = o[1] = o[2] = v; });
  return { map: toTex(c), normalMap: heightToNormal(h, 2) };
}

// Red/white painted curb (u along length: 1 tex = 2m => one red + one white)
export function makeCurb() {
  const c = canvas(256, 64); const ctx = c.getContext('2d'); const N = makeNoise2D(44);
  ctx.fillStyle = '#b8251f'; ctx.fillRect(0, 0, 128, 64); ctx.fillStyle = '#ecebe6'; ctx.fillRect(128, 0, 128, 64);
  const img = ctx.getImageData(0, 0, 256, 64); const d = img.data;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 256; x++) { const i = (y * 256 + x) * 4; const n = 0.78 + N.fbm(x / 6, y / 6, 3) * 0.35; d[i] *= n; d[i + 1] *= n; d[i + 2] *= n; if (N.noise(x / 2, y / 2) > 0.82) { d[i] = d[i + 1] = d[i + 2] = 140; } }
  ctx.putImageData(img, 0, 0);
  return toTex(c);
}

export function makeRust(seed) {
  const W = 256, H = 256; const N = makeNoise2D(seed); const c = canvas(W, H); const h = canvas(W, H);
  pixels(c, (x, y, o) => {
    const n = N.fbm(x / 18, y / 18, 5), r = N.fbm(x / 40 + 3, y / 40, 4), f = N.noise(x, y);
    if (r > 0.52) { const t = 0.6 + n * 0.4 + f * 0.08; o[0] = 140 * t; o[1] = 70 * t; o[2] = 35 * t; }
    else { const t = 0.7 + n * 0.25; o[0] = 70 * t; o[1] = 92 * t; o[2] = 74 * t; }
  });
  pixels(h, (x, y, o) => { const v = N.fbm(x / 5, y / 5, 3) * 255; o[0] = o[1] = o[2] = v; });
  return { map: toTex(c), normalMap: heightToNormal(h, 2) };
}

export function makeGrass(seed) {
  const W = 256, H = 256; const N = makeNoise2D(seed); const c = canvas(W, H);
  pixels(c, (x, y, o) => { const n = N.fbm(x / 10, y / 10, 5), f = N.noise(x * 1.3, y * 1.3); const t = 0.55 + n * 0.45 + f * 0.15; const dv = N.fbm(x / 50, y / 50, 3); const d = Math.min(1, Math.max(0, (dv - 0.5) / 0.2)) * 0.6; const blade = N.noise(x * 3.1, y * 0.7) * 0.18; const tt = t + blade; o[0] = (58 + d * 52) * tt; o[1] = (100 + d * 8) * tt; o[2] = (42 + d * 14) * tt; });
  return { map: toTex(c) };
}

export function makeDirt(seed) {
  const W = 256, H = 256; const N = makeNoise2D(seed); const c = canvas(W, H);
  pixels(c, (x, y, o) => { const n = N.fbm(x / 12, y / 12, 5), f = N.noise(x, y); const t = 0.6 + n * 0.35 + f * 0.1; o[0] = 150 * t; o[1] = 128 * t; o[2] = 100 * t; });
  return { map: toTex(c) };
}

// ---------- Posters (pashkevilim) atlas 4x4 ----------
const POSTERS = [
  ['קול קורא', 'לכל תושבי השכונה', 'שמרו על ניקיון הרחובות'],
  ['הודעה חשובה', 'לציבור הרחב', 'המים יופסקו ביום שלישי'],
  ['אסיפה כללית', 'במוצאי היום', 'באולם הקהילתי'],
  ['שיעור ערב', 'לבחורים ולאברכים', 'בבית המדרש הגדול'],
  ['גמ"ח השכונה', 'השאלת כלים', 'לשמחות ולאירועים'],
  ['נא לא לחנות', 'מול השער', 'תודה על ההבנה'],
  ['ברוכים הבאים', 'לשכונה שלנו', 'בברכת שכנים טובים'],
  ['מכירה גדולה', 'ספרים משומשים', 'בחצר האחורית'],
  ['אבדה!', 'נמצא שעון יד', 'לפנות למכולת'],
  ['הודעה לתושבים', 'עבודות בכביש', 'נא להיזהר'],
  ['חסד ונתינה', 'מתנדבים דרושים', 'לחלוקת סלי מזון'],
  ['שמחה בשכונה', 'הנכם מוזמנים', 'לאולמי שמחה'],
  ['זהירות בדרכים', 'הורים יקרים', 'השגיחו על הילדים'],
  ['קייטנת קיץ', 'הרשמה פתוחה', 'מקומות מוגבלים'],
  ['כבוד הדדי', 'נא לשמור על', 'שקט בשעות המנוחה'],
  ['מבצע פירות', 'בשוק המרכזי', 'בימים א\'–ה\''],
];
export function makePosterAtlas() {
  const S = 1024, cell = S / 4; const c = canvas(S, S); const ctx = c.getContext('2d'); const rnd = mulberry32(77);
  for (let i = 0; i < 16; i++) {
    const x = (i % 4) * cell, y = Math.floor(i / 4) * cell; const [t1, t2, t3] = POSTERS[i];
    const paper = rnd() < 0.7 ? '#f4f0e4' : rnd() < 0.5 ? '#f5e9a8' : '#e7f0f5';
    ctx.fillStyle = paper; ctx.fillRect(x + 4, y + 4, cell - 8, cell - 8);
    ctx.strokeStyle = '#111'; ctx.lineWidth = 6; ctx.strokeRect(x + 14, y + 14, cell - 28, cell - 28);
    ctx.lineWidth = 2; ctx.strokeRect(x + 22, y + 22, cell - 44, cell - 44);
    ctx.fillStyle = '#111'; ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 40px ${FONT}`; ctx.fillText(t1, x + cell / 2, y + 62);
    ctx.font = `bold 24px ${FONT}`; ctx.fillText(t2, x + cell / 2, y + 112);
    ctx.font = `20px ${FONT}`; ctx.fillText(t3, x + cell / 2, y + 150);
    ctx.fillStyle = '#333'; for (let k = 0; k < 4; k++) { const ww = 60 + rnd() * 110; ctx.fillRect(x + cell / 2 - ww / 2, y + 178 + k * 14, ww, 5); }
    // age / tear
    ctx.fillStyle = 'rgba(120,100,60,0.12)'; ctx.fillRect(x + 4, y + 4, cell - 8, cell - 8);
  }
  const t = toTex(c, { repeat: false }); return t;
}

export function makeTextTexture(text, { w = 512, h = 128, bg = '#1a3d6b', fg = '#fff', font = 'bold 64px', border = null, sub = null } = {}) {
  const c = canvas(w, h); const ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  if (border) { ctx.strokeStyle = border; ctx.lineWidth = Math.max(4, h * 0.06); ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth); }
  ctx.fillStyle = fg; ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `${font} ${FONT}`;
  ctx.fillText(text, w / 2, sub ? h * 0.38 : h / 2);
  if (sub) { ctx.font = `bold ${Math.floor(h * 0.2)}px ${FONT}`; ctx.fillText(sub, w / 2, h * 0.76); }
  return toTex(c, { repeat: false });
}

export function makeArmband() {
  const c = canvas(256, 64); const ctx = c.getContext('2d');
  ctx.fillStyle = '#f2f2ee'; ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#111'; ctx.font = `900 40px ${FONT}`; ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('מ"צ', 64, 34); ctx.fillText('מ"צ', 192, 34);
  return toTex(c, { repeat: true });
}

// radial glow sprite (used for lamp light pools & lamp heads)
export function makeGlow(inner = 'rgba(255,220,160,1)', size = 128) {
  const c = canvas(size, size); const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner); g.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '0.45)')); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  const t = toTex(c, { repeat: false }); return t;
}

// Bus livery (fictional city line)
export function makeBusSide(num) {
  const c = canvas(1024, 256); const ctx = c.getContext('2d');
  ctx.fillStyle = '#e9ece8'; ctx.fillRect(0, 0, 1024, 256);
  ctx.fillStyle = '#1f6b3a'; ctx.fillRect(0, 170, 1024, 40);
  ctx.fillStyle = '#2d8a4c'; ctx.fillRect(0, 210, 1024, 46);
  // windows
  for (let i = 0; i < 8; i++) { const g = ctx.createLinearGradient(0, 30, 0, 140); g.addColorStop(0, '#26303a'); g.addColorStop(1, '#3c4a57'); ctx.fillStyle = g; ctx.fillRect(40 + i * 122, 30, 108, 110); }
  ctx.fillStyle = '#fff'; ctx.font = `bold 30px ${FONT}`; ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(`קו ${num} · קווים עירוניים`, 512, 232);
  return toTex(c, { repeat: false });
}

export function makeJeepSide() {
  const c = canvas(512, 256); const ctx = c.getContext('2d'); const N = makeNoise2D(31);
  const img = ctx.createImageData(512, 256); const d = img.data;
  for (let y = 0; y < 256; y++) for (let x = 0; x < 512; x++) { const i = (y * 512 + x) * 4; const t = 0.75 + N.fbm(x / 20, y / 20, 4) * 0.35; d[i] = 88 * t; d[i + 1] = 96 * t; d[i + 2] = 64 * t; d[i + 3] = 255; }
  ctx.putImageData(img, 0, 0);
  ctx.fillStyle = '#f0f0f0'; ctx.fillRect(110, 150, 300, 52);
  ctx.fillStyle = '#c21b1b'; ctx.font = `900 38px ${FONT}`; ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('משטרה צבאית', 260, 178);
  return toTex(c, { repeat: false });
}

export function makeCarPaint(hex) {
  return new THREE.MeshStandardMaterial({ color: hex, metalness: 0.6, roughness: 0.35 });
}

// Fabric-ish noise for clothing (subtle)
// face texture for the head sphere (white base, multiplied by skin colour). front of the sphere is at u=0.25
export function makeFace() {
  const W = 1024, H = 512; const c = canvas(W, H); const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  const cx = 256, ey = 232, ex = 34;
  // soft shading: eye sockets, cheeks, lips
  const blob = (x, y, rx, ry, col) => { const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry)); g.addColorStop(0, col); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.save(); ctx.translate(x, y); ctx.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry)); ctx.translate(-x, -y); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, Math.max(rx, ry), 0, Math.PI * 2); ctx.fill(); ctx.restore(); };
  for (const k of [-1, 1]) { blob(cx + k * ex, ey - 2, 26, 16, 'rgba(150,105,90,0.35)'); blob(cx + k * 52, ey + 58, 30, 22, 'rgba(235,150,140,0.25)'); }
  for (const k of [-1, 1]) {
    const x = cx + k * ex;
    // sclera
    ctx.fillStyle = '#f6f3ee'; ctx.beginPath(); ctx.ellipse(x, ey, 12, 6.5, 0, 0, Math.PI * 2); ctx.fill();
    // iris + pupil
    ctx.fillStyle = '#4a3222'; ctx.beginPath(); ctx.arc(x, ey + 0.5, 5.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0d0a08'; ctx.beginPath(); ctx.arc(x, ey + 0.5, 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(x - 1.6, ey - 1.4, 1.1, 0, Math.PI * 2); ctx.fill();
    // upper lid line
    ctx.strokeStyle = 'rgba(40,25,20,0.85)'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.ellipse(x, ey + 1, 12.5, 7, 0, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
    // eyebrow
    ctx.strokeStyle = 'rgba(45,30,22,0.95)'; ctx.lineWidth = 4.5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x - k * 13, ey - 15); ctx.quadraticCurveTo(x, ey - 21, x + k * 14, ey - 16); ctx.stroke();
  }
  // nose shadow + mouth
  blob(cx, ey + 46, 10, 8, 'rgba(140,95,80,0.35)');
  ctx.strokeStyle = 'rgba(120,60,55,0.9)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx - 17, ey + 86); ctx.quadraticCurveTo(cx, ey + 92, cx + 17, ey + 86); ctx.stroke();
  ctx.fillStyle = 'rgba(190,110,105,0.55)'; ctx.beginPath(); ctx.ellipse(cx, ey + 92, 13, 3.5, 0, 0, Math.PI * 2); ctx.fill();
  const t = toTex(c, { repeat: false }); return t;
}

export function makeFabric(seed) {
  const W = 128, H = 128; const N = makeNoise2D(seed); const c = canvas(W, H);
  pixels(c, (x, y, o) => { const v = 200 + (N.noise(x * 0.8, y * 0.8) - 0.5) * 60 + ((x + y) % 4 < 2 ? 10 : -10); o[0] = o[1] = o[2] = v; });
  return toTex(c, { srgb: false });
}

export function makeStarsTexture() {
  const c = canvas(1024, 512); const ctx = c.getContext('2d'); const rnd = mulberry32(99);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 1800; i++) { const a = rnd(); ctx.fillStyle = `rgba(255,255,${200 + Math.floor(rnd() * 55)},${0.3 + a * 0.7})`; const s = a > 0.97 ? 2 : 1; ctx.fillRect(rnd() * 1024, rnd() * 300, s, s); }
  return toTex(c, { repeat: false });
}
