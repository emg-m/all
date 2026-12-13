// Grid navigation: A* with string pulling, and chamfer-distance flow fields (for chases and crowds)
import { MinHeap } from '../engine/util.js';
import { N, CELL, HALF } from './city.js';

const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1], DC = [2, 2, 2, 2, 3, 3, 3, 3];

export class Nav {
  constructor(city) {
    this.city = city; this.grid = city.nav;
    this.g = new Float32Array(N * N); this.came = new Int32Array(N * N); this.stamp = new Uint32Array(N * N); this.cur = 1;
    this.heap = new MinHeap(4096);
    this.budget = 0;
  }
  ci(x) { return Math.floor((x + HALF) / CELL); }
  cx(i) { return -HALF + (i + 0.5) * CELL; }
  free(i, j) { return i >= 0 && j >= 0 && i < N && j < N && !this.grid[j * N + i]; }
  nearestFree(x, z, maxR = 8) {
    const i0 = this.ci(x), j0 = this.ci(z); if (this.free(i0, j0)) return [i0, j0];
    for (let r = 1; r <= maxR; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue; if (this.free(i0 + di, j0 + dj)) return [i0 + di, j0 + dj];
    }
    return null;
  }
  // grid line walk: true if all cells free
  lineFree(ax, az, bx, bz) {
    let i = this.ci(ax), j = this.ci(az); const ti = this.ci(bx), tj = this.ci(bz);
    const di = Math.abs(ti - i), dj = Math.abs(tj - j), si = i < ti ? 1 : -1, sj = j < tj ? 1 : -1; let err = di - dj; let n = di + dj + 2;
    while (n-- > 0) {
      if (!this.free(i, j)) return false; if (i === ti && j === tj) return true;
      const e2 = 2 * err; if (e2 > -dj) { err -= dj; i += si; } if (e2 < di) { err += di; j += sj; }
    }
    return true;
  }
  findPath(sx, sz, tx, tz, maxIter = 12000) {
    const s = this.nearestFree(sx, sz), t = this.nearestFree(tx, tz); if (!s || !t) return null;
    const S = s[1] * N + s[0], T = t[1] * N + t[0]; if (S === T) return [{ x: tx, z: tz }];
    const cur = ++this.cur; const g = this.g, came = this.came, st = this.stamp, H = this.heap; H.clear();
    st[S] = cur; g[S] = 0; came[S] = -1; H.push(S, 0);
    const tI = t[0], tJ = t[1]; let it = 0, found = false;
    while (H.n && it++ < maxIter) {
      const c = H.pop(); if (c === T) { found = true; break; }
      const ci = c % N, cj = (c / N) | 0; const gc = g[c];
      for (let k = 0; k < 8; k++) {
        const ni = ci + DX[k], nj = cj + DZ[k]; if (!this.free(ni, nj)) continue;
        if (k >= 4 && (!this.free(ci + DX[k], cj) || !this.free(ci, cj + DZ[k]))) continue; // no corner cutting
        const n = nj * N + ni; const ng = gc + DC[k];
        if (st[n] !== cur || ng < g[n]) { st[n] = cur; g[n] = ng; came[n] = c; const h = Math.max(Math.abs(ni - tI), Math.abs(nj - tJ)) * 2.2; H.push(n, ng + h); }
      }
    }
    this.budget += it;
    if (!found) return null;
    const cells = []; for (let c = T; c !== -1; c = came[c]) cells.push(c); cells.reverse();
    // string pulling
    const pts = cells.map(c => ({ x: this.cx(c % N), z: this.cx((c / N) | 0) }));
    const out = []; let a = 0; out.push(pts[0]);
    while (a < pts.length - 1) {
      let b = pts.length - 1; while (b > a + 1 && !this.lineFree(pts[a].x, pts[a].z, pts[b].x, pts[b].z)) b--;
      out.push(pts[b]); a = b;
    }
    out[out.length - 1] = { x: tx, z: tz }; if (!this.free(this.ci(tx), this.ci(tz))) out[out.length - 1] = pts[pts.length - 1];
    out.shift(); return out;
  }
}

// Flow field toward a target: chamfer distances (2 ortho / 3 diag), limited radius
export class FlowField {
  constructor(nav, maxCost = 400) {
    this.nav = nav; this.dist = new Uint16Array(N * N).fill(65535); this.maxCost = maxCost; this.tx = 0; this.tz = 0;
    this.buckets = []; for (let i = 0; i <= maxCost + 3; i++) this.buckets.push([]);
    this.valid = false;
  }
  compute(tx, tz) {
    const nav = this.nav; const d = this.dist; d.fill(65535); this.tx = tx; this.tz = tz;
    const s = nav.nearestFree(tx, tz); if (!s) { this.valid = false; return; }
    const B = this.buckets; for (const b of B) b.length = 0;
    const S = s[1] * N + s[0]; d[S] = 0; B[0].push(S);
    for (let c = 0; c <= this.maxCost; c++) {
      const bk = B[c];
      for (let q = 0; q < bk.length; q++) {
        const id = bk[q]; if (d[id] !== c) continue; const i = id % N, j = (id / N) | 0;
        for (let k = 0; k < 8; k++) {
          const ni = i + DX[k], nj = j + DZ[k]; if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
          const n = nj * N + ni; if (nav.grid[n]) continue;
          if (k >= 4 && (nav.grid[j * N + ni] || nav.grid[nj * N + i])) continue;
          const nc = c + DC[k]; if (nc < d[n] && nc <= this.maxCost) { d[n] = nc; B[nc].push(n); }
        }
      }
    }
    this.valid = true;
  }
  // direction (unit) to follow from (x,z); returns null if outside field
  dir(x, z, out) {
    const nav = this.nav; const i = nav.ci(x), j = nav.ci(z); if (i < 0 || j < 0 || i >= N || j >= N) return null;
    const d = this.dist; const here = d[j * N + i];
    let best = here, bi = -1, bj = -1;
    for (let k = 0; k < 8; k++) { const ni = i + DX[k], nj = j + DZ[k]; if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue; const v = d[nj * N + ni]; if (v < best) { best = v; bi = ni; bj = nj; } }
    if (bi < 0) { if (here === 65535) return null; out.x = this.tx - x; out.z = this.tz - z; }
    else { out.x = nav.cx(bi) - x; out.z = nav.cx(bj) - z; }
    const l = Math.hypot(out.x, out.z) || 1; out.x /= l; out.z /= l; return out;
  }
  costAt(x, z) { const i = this.nav.ci(x), j = this.nav.ci(z); if (i < 0 || j < 0 || i >= N || j >= N) return 65535; return this.dist[j * N + i]; }
}
