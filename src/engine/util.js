// Shared math / random helpers
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export function angleDiff(a, b) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
export function dampAngle(a, b, lambda, dt) { return a + angleDiff(a, b) * (1 - Math.exp(-lambda * dt)); }
export const dist2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };
export const pick = (rnd, arr) => arr[Math.floor(rnd() * arr.length) % arr.length];

// Simple 2D value noise (seeded) for textures
export function makeNoise2D(seed = 1) {
  const rnd = mulberry32(seed);
  const P = 256, perm = new Uint8Array(P * 2), vals = new Float32Array(P);
  for (let i = 0; i < P; i++) { perm[i] = i; vals[i] = rnd(); }
  for (let i = P - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
  for (let i = 0; i < P; i++) perm[i + P] = perm[i];
  const v = (x, y) => vals[perm[(perm[x & 255] + y) & 511]];
  function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf);
    const a = v(xi, yi), b = v(xi + 1, yi), c = v(xi, yi + 1), d = v(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
  }
  function fbm(x, y, oct = 4) {
    let s = 0, amp = 0.5, f = 1;
    for (let i = 0; i < oct; i++) { s += noise(x * f, y * f) * amp; f *= 2; amp *= 0.5; }
    return s;
  }
  return { noise, fbm };
}

// Binary min-heap keyed by float score
export class MinHeap {
  constructor(cap = 1024) { this.ids = new Int32Array(cap); this.sc = new Float32Array(cap); this.n = 0; }
  clear() { this.n = 0; }
  push(id, s) {
    if (this.n >= this.ids.length) { const ni = new Int32Array(this.ids.length * 2); ni.set(this.ids); this.ids = ni; const ns = new Float32Array(this.sc.length * 2); ns.set(this.sc); this.sc = ns; }
    let i = this.n++; const ids = this.ids, sc = this.sc;
    while (i > 0) { const p = (i - 1) >> 1; if (sc[p] <= s) break; ids[i] = ids[p]; sc[i] = sc[p]; i = p; }
    ids[i] = id; sc[i] = s;
  }
  pop() {
    const ids = this.ids, sc = this.sc; const top = ids[0]; const n = --this.n;
    if (n > 0) {
      const id = ids[n], s = sc[n]; let i = 0;
      for (;;) {
        let l = 2 * i + 1; if (l >= n) break; const r = l + 1; if (r < n && sc[r] < sc[l]) l = r;
        if (sc[l] >= s) break; ids[i] = ids[l]; sc[i] = sc[l]; i = l;
      }
      ids[i] = id; sc[i] = s;
    }
    return top;
  }
}
