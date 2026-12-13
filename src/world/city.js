// Procedural city: layout, static geometry, colliders, nav grid, points of interest
import * as THREE from 'three';
import { GeoBucket, InstBucket } from './builder.js';
import { buildPropLibrary } from './props.js';
import { makeFacade, makeShopfront, makeRoof, makeAsphalt, makePaving, makeCurb, makeGrass, makeDirt, makeWall, makeCrosswalk, makeTextTexture } from '../engine/textures.js';
import { mulberry32, clamp } from '../engine/util.js';

export const HALF = 320;
export const ROADS = [-280, -200, -120, -40, 40, 120, 200, 280];
export const RH = 5;      // road half width
export const SW = 3;      // sidewalk width
export const OFF = RH + SW; // road center -> building zone
export const CELL = 2; export const N = (HALF * 2) / CELL;
const GF = 3.6, FH = 3.0; // ground floor & floor height
const CHUNK = 160, NCH = 4;

const STYLES = ['stone', 'stone', 'stoneDark', 'plaster', 'plaster2'];
const SPECIAL = {
  '3,3': 'yeshiva', '4,3': 'beitmidrash', '2,4': 'shtiebel', '4,4': 'mikveh', '3,2': 'market', '5,1': 'station',
  '1,5': 'park', '6,5': 'hall', '6,0': 'base', '5,0': 'jail', '2,5': 'garage', '1,4': 'home', '0,2': 'chavruta', '2,1': 'friend1', '5,4': 'friend2', '4,6': 'friend3',
};
export const LANDMARK_NAMES = {
  yeshiva: 'הישיבה הגדולה', beitmidrash: 'בית המדרש', shtiebel: 'השטיבלך', mikveh: 'המקווה', market: 'השוק', station: 'התחנה המרכזית',
  park: 'הפארק', hall: 'אולמי שמחה', base: 'בסיס מ"צ', home: 'הבית', chavruta: 'בית החברותא', checkpoint: 'מחסום מ"צ',
  friend1: 'בית של ברוך', friend2: 'בית של נחמן', friend3: 'בית של זלמן', jail: 'כלא 4', garage: 'המוסך של שלמה',
};

export class City {
  constructor(scene, onProgress = () => {}) {
    this.scene = scene; this.rnd = mulberry32(5787);
    this.colliders = []; this.hash = new Map();
    this.nav = new Uint8Array(N * N);       // 1 = blocked at ground level
    this.ground = new Uint8Array(N * N);    // 0 road,1 sidewalk,2 paved,3 grass,4 building,5 dirt
    this.hideSpots = []; this.ladders = []; this.lamps = []; this.covers = []; this.landmarks = {}; this.spawnPoints = []; this.doors = [];
    this.buildings = []; this.patrolLoops = []; this.trees = []; this.crossings = [];
    this.group = new THREE.Group(); scene.add(this.group);
    this.lib = buildPropLibrary(); this.onProgress = onProgress;
    this.chunks = [];
    for (let i = 0; i < NCH * NCH; i++) {
      const g = new THREE.Group(), d = new THREE.Group(); g.add(d); this.group.add(g);
      const cx = -HALF + CHUNK * ((i % NCH) + 0.5), cz = -HALF + CHUNK * (Math.floor(i / NCH) + 0.5);
      this.chunks.push({ group: g, detail: d, cx, cz, geo: {}, inst: {} });
    }
    this.ground.fill(4); // default: out of bounds -> blocked look
  }

  // ---------- helpers ----------
  chunkAt(x, z) { const i = clamp(Math.floor((x + HALF) / CHUNK), 0, NCH - 1), j = clamp(Math.floor((z + HALF) / CHUNK), 0, NCH - 1); return this.chunks[j * NCH + i]; }
  geo(x, z, key) { const c = this.chunkAt(x, z); return c.geo[key] || (c.geo[key] = new GeoBucket()); }
  inst(x, z, key) { const c = this.chunkAt(x, z); return c.inst[key] || (c.inst[key] = new InstBucket()); }
  cellIndex(x, z) { const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL); if (i < 0 || j < 0 || i >= N || j >= N) return -1; return j * N + i; }
  markRect(arr, x0, x1, z0, z1, v) {
    const i0 = clamp(Math.floor((x0 + HALF) / CELL), 0, N - 1), i1 = clamp(Math.ceil((x1 + HALF) / CELL) - 1, 0, N - 1);
    const j0 = clamp(Math.floor((z0 + HALF) / CELL), 0, N - 1), j1 = clamp(Math.ceil((z1 + HALF) / CELL) - 1, 0, N - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) arr[j * N + i] = v;
  }
  addCollider(minX, maxX, minY, maxY, minZ, maxZ, { nav = true, kind = 'solid', opaque = true } = {}) {
    const c = { minX, maxX, minY, maxY, minZ, maxZ, kind, opaque }; const id = this.colliders.length; this.colliders.push(c);
    const s = 16; const i0 = Math.floor(minX / s), i1 = Math.floor(maxX / s), j0 = Math.floor(minZ / s), j1 = Math.floor(maxZ / s);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = i * 1000 + j; let a = this.hash.get(k); if (!a) this.hash.set(k, a = []); a.push(id); }
    if (nav && minY < 1.6) {
      // shrink slightly so that 2m cells along walls stay usable only when mostly free
      const i0n = Math.floor((minX + HALF + 0.4) / CELL), i1n = Math.floor((maxX + HALF - 0.4) / CELL);
      const j0n = Math.floor((minZ + HALF + 0.4) / CELL), j1n = Math.floor((maxZ + HALF - 0.4) / CELL);
      for (let j = Math.max(0, j0n); j <= Math.min(N - 1, j1n); j++) for (let i = Math.max(0, i0n); i <= Math.min(N - 1, i1n); i++) this.nav[j * N + i] = 1;
    }
    return c;
  }
  query(x, z, r, out = []) {
    out.length = 0; const s = 16; const i0 = Math.floor((x - r) / s), i1 = Math.floor((x + r) / s), j0 = Math.floor((z - r) / s), j1 = Math.floor((z + r) / s);
    const seen = this._seen || (this._seen = new Set()); seen.clear();
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const a = this.hash.get(i * 1000 + j); if (a) for (const id of a) if (!seen.has(id)) { seen.add(id); out.push(this.colliders[id]); } }
    return out;
  }
  baseGround(x, z) { const k = this.cellIndex(x, z); if (k < 0) return 0; const g = this.ground[k]; return g === 1 || g === 2 ? 0.15 : 0; }
  // highest walkable surface under circle at height <= y+step
  groundAt(x, z, y, r = 0.3, step = 0.45) {
    let h = this.baseGround(x, z); const cs = this.query(x, z, r + 0.1, this._q1 || (this._q1 = []));
    for (const c of cs) { if (x + r * 0.5 < c.minX || x - r * 0.5 > c.maxX || z + r * 0.5 < c.minZ || z - r * 0.5 > c.maxZ) continue; if (c.maxY <= y + step && c.maxY > h) h = c.maxY; }
    return h;
  }
  // point inside solid?
  solidAt(x, y, z) {
    const cs = this.query(x, z, 0.1, this._q2 || (this._q2 = []));
    for (const c of cs) if (c.opaque && x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && y > c.minY && y < c.maxY) return true;
    return false;
  }
  // 3D line of sight by sampling
  los(ax, ay, az, bx, by, bz, step = 0.9) {
    const dx = bx - ax, dy = by - ay, dz = bz - az; const d = Math.hypot(dx, dy, dz); const n = Math.ceil(d / step);
    for (let i = 1; i < n; i++) { const t = i / n; if (this.solidAt(ax + dx * t, ay + dy * t, az + dz * t)) return false; }
    return true;
  }
  // ray vs colliders (for camera). returns distance
  raycast(o, dir, maxD) {
    let best = maxD; const cs = this.query(o.x + dir.x * maxD * 0.5, o.z + dir.z * maxD * 0.5, maxD * 0.5 + 1, this._q3 || (this._q3 = []));
    for (const c of cs) {
      if (!c.opaque) continue;
      let tmin = 0, tmax = best;
      for (const [oa, da, mn, mx] of [[o.x, dir.x, c.minX, c.maxX], [o.y, dir.y, c.minY, c.maxY], [o.z, dir.z, c.minZ, c.maxZ]]) {
        if (Math.abs(da) < 1e-6) { if (oa < mn || oa > mx) { tmin = Infinity; break; } }
        else { let t1 = (mn - oa) / da, t2 = (mx - oa) / da; if (t1 > t2) [t1, t2] = [t2, t1]; tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) { tmin = Infinity; break; } }
      }
      if (tmin < best && tmin >= 0) best = tmin;
    }
    return best;
  }
  navFree(x, z) { const k = this.cellIndex(x, z); return k >= 0 && !this.nav[k]; }

  // ---------- generation ----------
  build() {
    this.makeMaterials();
    this.buildGroundAndRoads();
    const R = ROADS; const zones = []; for (let k = 0; k < R.length - 1; k++) zones.push([R[k] + OFF, R[k + 1] - OFF]);
    for (let bj = 0; bj < zones.length; bj++) for (let bi = 0; bi < zones.length; bi++) {
      const [x0, x1] = zones[bi], [z0, z1] = zones[bj];
      const key = `${bi},${bj}`; const type = SPECIAL[key] || 'res';
      const blk = { x0, x1, z0, z1, bi, bj, type, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, roadW: true, roadE: true, roadN: true, roadS: true };
      this.buildBlock(blk);
      this.onProgress(0.3 + 0.4 * (bj * zones.length + bi) / (zones.length * zones.length));
    }
    // outer strips (between ring roads and the city wall)
    const E0 = R[0] - OFF, E1 = R[R.length - 1] + OFF;
    const strips = [
      { x0: -318, x1: E0, z0: -318, z1: -48, roadE: true, roadS: true },
      { x0: -318, x1: E0, z0: -32, z1: 318, roadE: true, roadN: true },
      { x0: E1, x1: 318, z0: -318, z1: 318, roadW: true },
      { x0: E0, x1: E1, z0: -318, z1: E0, roadS: true, edgeTrim: true },
      { x0: E0, x1: E1, z0: E1, z1: 318, roadN: true, edgeTrim: true },
    ];
    for (const s of strips) this.buildBlock({ roadN: false, roadS: false, roadW: false, roadE: false, ...s, type: 'edge', cx: (s.x0 + s.x1) / 2, cz: (s.z0 + s.z1) / 2 });
    this.buildCheckpoint();
    this.buildBoundary();
    this.buildLamps();
    this.makePatrolLoops();
    this.finalize();
  }

  makeMaterials() {
    const M = this.M = {}; const L = this.lib;
    for (const s of ['stone', 'stoneDark', 'plaster', 'plaster2']) {
      const f = makeFacade(s, s.length * 31 + 7);
      M['fac_' + s] = new THREE.MeshStandardMaterial({ map: f.map, normalMap: f.normalMap, normalScale: new THREE.Vector2(0.8, 0.8), emissiveMap: f.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0, roughness: 1, roughnessMap: f.roughnessMap, envMapIntensity: 1.6 });
    }
    const sh = makeShopfront(42);
    M.shop = new THREE.MeshStandardMaterial({ map: sh.map, normalMap: sh.normalMap, emissiveMap: sh.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.75 });
    const rf = makeRoof(9); M.roof = new THREE.MeshStandardMaterial({ map: rf.map, normalMap: rf.normalMap, roughness: 0.95 });
    const as = makeAsphalt(3, true); M.road = new THREE.MeshStandardMaterial({ map: as.map, normalMap: as.normalMap, roughness: 0.92 });
    const ap = makeAsphalt(4, false); M.asphalt = new THREE.MeshStandardMaterial({ map: ap.map, normalMap: ap.normalMap, roughness: 0.92 });
    const pv = makePaving(5); M.paving = new THREE.MeshStandardMaterial({ map: pv.map, normalMap: pv.normalMap, roughness: 0.85 });
    const pv2 = makePaving(6, [196, 180, 150]); M.plaza = new THREE.MeshStandardMaterial({ map: pv2.map, normalMap: pv2.normalMap, roughness: 0.8 });
    M.curb = new THREE.MeshStandardMaterial({ map: makeCurb(), roughness: 0.7 });
    M.grass = new THREE.MeshStandardMaterial({ map: makeGrass(7).map, roughness: 1 });
    M.dirt = new THREE.MeshStandardMaterial({ map: makeDirt(8).map, roughness: 1 });
    const ws = makeWall('stone', 13); M.stone = new THREE.MeshStandardMaterial({ map: ws.map, normalMap: ws.normalMap, roughness: 0.9 });
    const wp = makeWall('plaster', 14); M.plaster = new THREE.MeshStandardMaterial({ map: wp.map, normalMap: wp.normalMap, roughness: 0.92 });
    M.crosswalk = new THREE.MeshStandardMaterial({ map: makeCrosswalk(), transparent: true, roughness: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    M.olive = new THREE.MeshStandardMaterial({ color: 0x5d6447, roughness: 0.8 });
    M.glassHall = new THREE.MeshStandardMaterial({ color: 0x2a3540, metalness: 0.8, roughness: 0.15, emissive: 0xffd9a0, emissiveIntensity: 0 });
    this.nightMats = [M.fac_stone, M.fac_stoneDark, M.fac_plaster, M.fac_plaster2, M.shop, M.glassHall];
    Object.assign(M, L.mat);
  }

  buildGroundAndRoads() {
    const ex = 900; // outer terrain
    const outer = new GeoBucket(); outer.hquad(-ex, ex, -ex, ex, -0.35, true, 10);
    const m = new THREE.Mesh(outer.toGeometry(), this.M.dirt); m.receiveShadow = true; this.group.add(m);
    // city base asphalt (under everything inside walls)
    const R = ROADS;
    // road segments
    for (const r of R) {
      const pts = [-HALF + 2, ...R, HALF - 2];
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k] + (R.includes(pts[k]) ? RH : 0), b = pts[k + 1] - (R.includes(pts[k + 1]) ? RH : 0);
        if (b - a < 1) continue;
        const outerSeg = !R.includes(pts[k]) || !R.includes(pts[k + 1]);
        if (outerSeg) continue; // roads end at the outer ring roads
        // horizontal road (along x) at z=r
        let g = this.geo((a + b) / 2, r, 'road');
        g.quad([[a, 0, r - RH], [b, 0, r - RH], [b, 0, r + RH], [a, 0, r + RH]], [0, 1, 0], [[0, a / 10], [0, b / 10], [1, b / 10], [1, a / 10]]);
        // vertical road (along z) at x=r
        g = this.geo(r, (a + b) / 2, 'road');
        g.quad([[r - RH, 0, a], [r + RH, 0, a], [r + RH, 0, b], [r - RH, 0, b]], [0, 1, 0], [[0, -a / 10], [1, -a / 10], [1, -b / 10], [0, -b / 10]]);
        this.markRect(this.ground, a, b, r - RH, r + RH, 0); this.markRect(this.ground, r - RH, r + RH, a, b, 0);
      }
    }
    // intersections + crosswalks
    for (const x of R) for (const z of R) {
      this.geo(x, z, 'asphalt').hquad(x - RH, x + RH, z - RH, z + RH, 0, true, 10);
      this.markRect(this.ground, x - RH, x + RH, z - RH, z + RH, 0);
      const cw = this.geo(x, z, 'crosswalk');
      // 4 crosswalks just outside the intersection
      cw.quad([[x - RH, 0.03, z - RH - 3], [x + RH, 0.03, z - RH - 3], [x + RH, 0.03, z - RH - 0.2], [x - RH, 0.03, z - RH - 0.2]], [0, 1, 0], [[0, 0], [2.5, 0], [2.5, 1], [0, 1]]);
      cw.quad([[x - RH, 0.03, z + RH + 0.2], [x + RH, 0.03, z + RH + 0.2], [x + RH, 0.03, z + RH + 3], [x - RH, 0.03, z + RH + 3]], [0, 1, 0], [[0, 0], [2.5, 0], [2.5, 1], [0, 1]]);
      cw.quad([[x - RH - 3, 0.03, z - RH], [x - RH - 0.2, 0.03, z - RH], [x - RH - 0.2, 0.03, z + RH], [x - RH - 3, 0.03, z + RH]], [0, 1, 0], [[0, 0], [0, 1], [2.5, 1], [2.5, 0]]);
      cw.quad([[x + RH + 0.2, 0.03, z - RH], [x + RH + 3, 0.03, z - RH], [x + RH + 3, 0.03, z + RH], [x + RH + 0.2, 0.03, z + RH]], [0, 1, 0], [[0, 0], [0, 1], [2.5, 1], [2.5, 0]]);
      this.crossings.push({ x, z });
    }
    // entrance road (west) at z=-40 to beyond the city wall
    const r = -40; const g = this.geo(-300, r, 'road');
    g.quad([[-380, 0, r - RH], [R[0] - RH, 0, r - RH], [R[0] - RH, 0, r + RH], [-380, 0, r + RH]], [0, 1, 0], [[0, -380 / 10], [0, (R[0] - RH) / 10], [1, (R[0] - RH) / 10], [1, -380 / 10]]);
    this.markRect(this.ground, -HALF, R[0] - RH, r - RH, r + RH, 0);
  }

  // sidewalk slab + curbs around a block
  slab(b, mat = 'paving') {
    const x0 = b.x0 - (b.roadW ? SW : 0), x1 = b.x1 + (b.roadE ? SW : 0), z0 = b.z0 - (b.roadN ? SW : 0), z1 = b.z1 + (b.roadS ? SW : 0);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; const y = 0.15;
    if (mat === 'paving') this.geo(cx, cz, 'paving').hquad(x0, x1, z0, z1, y, true, 4);
    else { // sidewalk ring + inner material
      const p = this.geo(cx, cz, 'paving');
      if (b.roadN) p.hquad(x0, x1, z0, b.z0, y, true, 4); if (b.roadS) p.hquad(x0, x1, b.z1, z1, y, true, 4);
      if (b.roadW) p.hquad(x0, b.x0, b.z0, b.z1, y, true, 4); if (b.roadE) p.hquad(b.x1, x1, b.z0, b.z1, y, true, 4);
      this.geo(cx, cz, mat).hquad(b.x0, b.x1, b.z0, b.z1, mat === 'grass' ? 0.12 : y, true, mat === 'grass' ? 6 : 4);
    }
    const c = this.geo(cx, cz, 'curb');
    if (b.roadN) c.wall(x0, z0, x1, z0, 0, y, 0, -1, { tileW: 2, tileH: 0.15, uOff: x0 });
    if (b.roadS) c.wall(x0, z1, x1, z1, 0, y, 0, 1, { tileW: 2, tileH: 0.15, uOff: x0 });
    if (b.roadW) c.wall(x0, z0, x0, z1, 0, y, -1, 0, { tileW: 2, tileH: 0.15, uOff: z0 });
    if (b.roadE) c.wall(x1, z0, x1, z1, 0, y, 1, 0, { tileW: 2, tileH: 0.15, uOff: z0 });
    this.markRect(this.ground, x0, x1, z0, z1, 1);
    this.markRect(this.ground, b.x0, b.x1, b.z0, b.z1, mat === 'grass' ? 3 : 2);
  }

  buildBlock(b) {
    const t = b.type;
    if (t === 'park') return this.buildPark(b);
    if (t === 'base') return this.buildBase(b);
    if (t === 'jail') return this.buildJail(b);
    this.slab(b, t === 'market' || t === 'station' || t === 'yeshiva' || t === 'hall' ? 'paving' : 'paving');
    if (t === 'edge') return this.buildEdge(b);
    if (t === 'market') return this.buildMarket(b);
    if (t === 'station') return this.buildStation(b);
    if (t === 'yeshiva') return this.buildYeshiva(b);
    if (t === 'hall') return this.buildHall(b);
    if (t !== 'garage') this.buildResidential(b, ['beitmidrash', 'shtiebel', 'mikveh'].includes(t));
    if (t === 'beitmidrash') this.buildBeitMidrash(b);
    if (t === 'shtiebel') this.buildSmallLandmark(b, 'shtiebel', 'שטיבלך', 'בית תפילה', 0x2c4a6e, true);
    if (t === 'mikveh') this.buildSmallLandmark(b, 'mikveh', 'מקווה', 'שעות פתיחה בשלט', 0x3d6b6b, false);
    if (t === 'garage') { this.buildResidential(b, true); this.buildSmallLandmark(b, 'garage', 'המוסך של שלמה', 'תיקונים · פחחות · חשמל רכב', 0x6b4a2c, false); }
  }

  // perimeter ring of buildings. opts.gaps: {n,s,e,w}: array of gap centers (relative 0..1) or count
  perimeter(b, { depth = 12, gaps = null, sides = 'nsew', floorsMin = 3, floorsMax = 6, shopChance = 0.45 } = {}) {
    const r = this.rnd; const out = [];
    const g = gaps || { n: r() < 0.5 ? [0.3 + r() * 0.4] : [], s: [], e: [], w: [] };
    if (!gaps) { if (g.n.length) g.s = [0.3 + r() * 0.4]; else { g.e = [0.3 + r() * 0.4]; g.w = [0.3 + r() * 0.4]; } if (r() < 0.4) g.e.push(0.15); }
    const sideDefs = {
      n: { a: b.x0, bb: b.x1, fixed: b.z0, axis: 'x', front: 'n' },
      s: { a: b.x0, bb: b.x1, fixed: b.z1, axis: 'x', front: 's' },
      w: { a: b.z0 + depth, bb: b.z1 - depth, fixed: b.x0, axis: 'z', front: 'w' },
      e: { a: b.z0 + depth, bb: b.z1 - depth, fixed: b.x1, axis: 'z', front: 'e' },
    };
    for (const sd of sides) {
      const S = sideDefs[sd]; const len = S.bb - S.a; const gapC = (g[sd] || []).map(f => S.a + f * len);
      let p = S.a;
      while (p < S.bb - 0.5) {
        let w = 9 + r() * 9; if (S.bb - p - w < 7) w = S.bb - p;
        let q = p + w; let gapHit = null;
        for (const gc of gapC) if (gc + 2.5 > p && gc - 2.5 < q) gapHit = gc;
        if (gapHit !== null) {
          const gs = gapHit - 2.5, ge = gapHit + 2.5;
          if (gs - p > 5) { q = gs; } else { // record alley + skip
            this.alley(S, sd, depth, gs, ge); p = ge; gapC.splice(gapC.indexOf(gapHit), 1); continue;
          }
        }
        let x0, x1, z0, z1;
        if (S.axis === 'x') { x0 = p; x1 = q; z0 = sd === 'n' ? S.fixed : S.fixed - depth; z1 = z0 + depth; }
        else { z0 = p; z1 = q; x0 = sd === 'w' ? S.fixed : S.fixed - depth; x1 = x0 + depth; }
        const floors = floorsMin + Math.floor(r() * (floorsMax - floorsMin + 1));
        const shop = (b.roadN && sd === 'n' || b.roadS && sd === 's' || b.roadE && sd === 'e' || b.roadW && sd === 'w') && r() < shopChance;
        out.push(this.building(x0, x1, z0, z1, floors, STYLES[Math.floor(r() * STYLES.length)], S.front, { shop }));
        p = q;
      }
    }
    return out;
  }

  alley(S, sd, depth, gs, ge) {
    // remember alley mouth as a spawn point (protesters arrive from alleys)
    if (S.axis === 'x') { const z = sd === 'n' ? S.fixed + depth / 2 : S.fixed - depth / 2; this.spawnPoints.push({ x: (gs + ge) / 2, z }); }
    else { const x = sd === 'w' ? S.fixed + depth / 2 : S.fixed - depth / 2; this.spawnPoints.push({ x, z: (gs + ge) / 2 }); }
  }

  building(x0, x1, z0, z1, floors, style, front, { shop = false, door = true, details = true, ladderChance = 0.18, mat = null } = {}) {
    const r = this.rnd; const h = GF + (floors - 1) * FH; const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const fac = this.geo(cx, cz, mat || 'fac_' + style); const roof = this.geo(cx, cz, 'roof');
    const uo = Math.floor(r() * 8) * 3; const vb = shop ? GF : 0.6;
    const faces = { n: [x0, z0, x1, z0, 0, -1], s: [x0, z1, x1, z1, 0, 1], w: [x0, z0, x0, z1, -1, 0], e: [x1, z0, x1, z1, 1, 0] };
    for (const [k, f] of Object.entries(faces)) {
      const uOff = (k === 'n' || k === 's' ? f[0] : f[1]) + uo;
      if (k === front && shop) {
        this.geo(cx, cz, 'shop').wall(f[0], f[1], f[2], f[3], 0, GF, f[4], f[5], { tileW: 24, tileH: GF, vBase: 0, uOff: Math.floor(r() * 4) * 6 });
        fac.wall(f[0], f[1], f[2], f[3], GF, h, f[4], f[5], { tileW: 24, tileH: 12, vBase: vb, uOff });
      } else fac.wall(f[0], f[1], f[2], f[3], 0, h, f[4], f[5], { tileW: 24, tileH: 12, vBase: shop ? GF - 12 : vb, uOff });
    }
    roof.hquad(x0, x1, z0, z1, h, true, 6);
    // parapet
    const pp = this.geo(cx, cz, 'stone'); const ph = 0.55, pt = 0.25;
    pp.box(x0, x1, h, h + ph, z0, z0 + pt, { top: pp, tileW: 4, tileH: 4 }); pp.box(x0, x1, h, h + ph, z1 - pt, z1, { top: pp, tileW: 4, tileH: 4 });
    pp.box(x0, x0 + pt, h, h + ph, z0, z1, { top: pp, tileW: 4, tileH: 4 }); pp.box(x1 - pt, x1, h, h + ph, z0, z1, { top: pp, tileW: 4, tileH: 4 });
    this.addCollider(x0, x1, 0, h, z0, z1, { kind: 'building' });
    this.markRect(this.ground, x0, x1, z0, z1, 4);
    const B = { x0, x1, z0, z1, h, floors, front, shop, cx, cz };
    this.buildings.push(B);
    if (details) this.buildingDetails(B, door, ladderChance);
    return B;
  }

  // front-facing frame helper: returns functions mapping (along, out) -> world x,z
  frame(B, side) {
    const { x0, x1, z0, z1 } = B;
    switch (side) {
      case 'n': return { len: x1 - x0, at: (a, o) => [x0 + a, z0 - o], ry: Math.PI, nx: 0, nz: -1 };
      case 's': return { len: x1 - x0, at: (a, o) => [x1 - a, z1 + o], ry: 0, nx: 0, nz: 1 };
      case 'w': return { len: z1 - z0, at: (a, o) => [x0 - o, z1 - a], ry: -Math.PI / 2, nx: -1, nz: 0 };
      default: return { len: z1 - z0, at: (a, o) => [x1 + o, z0 + a], ry: Math.PI / 2, nx: 1, nz: 0 };
    }
  }

  buildingDetails(B, door, ladderChance) {
    const r = this.rnd; const back = { n: 's', s: 'n', e: 'w', w: 'e' }[B.front];
    for (const side of [B.front, back]) {
      const F = this.frame(B, side); const nMod = Math.floor(F.len / 3);
      const cols = []; for (let m = 0; m < nMod; m++) if (r() < (side === B.front ? 0.38 : 0.3)) cols.push(m);
      for (let f = 1; f < B.floors; f++) {
        const y = GF + (f - 1) * FH;
        for (let m = 0; m < nMod; m++) {
          const a = (F.len - nMod * 3) / 2 + m * 3 + 1.5; const [x, z] = F.at(a, 0);
          if (cols.includes(m) && r() < 0.9) {
            this.inst(x, z, 'balconySlab').add(x, y, z, F.ry);
            this.inst(x, z, 'railing').add(x, y, z, F.ry);
            if (r() < 0.45) { const [lx, lz] = F.at(a, 1.25); this.inst(x, z, 'laundry').add(lx, y + 1.55, lz, F.ry, 0.95, 1, 1); }
            if (f === 1) this.covers.push({ x, z, r: 1.6 });
          } else {
            if (r() < 0.12) { const [lx, lz] = F.at(a, 0.55); this.inst(x, z, 'laundry').add(lx, y + 2.1, lz, F.ry, 0.8, 0.9, 1); }
            if (r() < 0.14) { const [ax, az] = F.at(a + 1.1, 0); this.inst(x, z, 'ac').add(ax, y + 0.9, az, F.ry); }
          }
        }
      }
      // posters on ground floor of front & back
      const np = side === B.front ? 1 + Math.floor(r() * 3) : Math.floor(r() * 2);
      for (let i = 0; i < np; i++) { const a = 1 + r() * (F.len - 2); const [x, z] = F.at(a, 0); this.inst(x, z, 'poster').add(x, 1.5 + r() * 0.6, z, F.ry, 1, 1.35, 1, null, Math.floor(r() * 16), 0, (r() - 0.5) * 0.08); }
      // awnings over shops
      if (side === B.front && B.shop) for (let a = 3; a < F.len - 2; a += 6) { const [x, z] = F.at(a, 0); this.inst(x, z, 'awning').add(x, GF - 0.2, z, F.ry, 4.5, 1, 1, ['#8a2d2d', '#2d5a8a', '#3d7a3d', '#a07a2a', '#555'][Math.floor(r() * 5)]); this.covers.push({ x: F.at(a, 1)[0], z: F.at(a, 1)[1], r: 2.2 }); }
    }
    // entrance door on front (residential)
    const F = this.frame(B, B.front);
    if (door && !B.shop) {
      const a = F.len / 2; const [x, z] = F.at(a, 0); this.inst(x, z, 'door').add(x, 0.15, z, F.ry);
      const [hx, hz] = F.at(a, 0.8);
      this.doors.push({ x: hx, z: hz, ry: F.ry });
      if (r() < 0.45) this.hideSpots.push({ x: hx, z: hz, type: 'stair', label: 'חדר מדרגות', full: true, ry: F.ry });
      this.spawnPoints.push({ x: F.at(a, 1.5)[0], z: F.at(a, 1.5)[1] });
    }
    // roof details
    const nh = 1 + Math.floor(r() * 3);
    for (let i = 0; i < nh; i++) {
      const x = B.x0 + 2 + r() * (B.x1 - B.x0 - 4), z = B.z0 + 2 + r() * (B.z1 - B.z0 - 4);
      this.inst(x, z, 'heaterTank').add(x, B.h, z, 0); this.inst(x, z, 'heaterPanel').add(x, B.h, z, 0);
    }
    if (r() < 0.5) { const x = B.x0 + 2 + r() * (B.x1 - B.x0 - 4), z = B.z0 + 2 + r() * (B.z1 - B.z0 - 4); this.inst(x, z, 'antenna').add(x, B.h, z, r() * 3); }
    if (r() < 0.35 && B.x1 - B.x0 > 9 && B.z1 - B.z0 > 9) {
      const x = B.cx + (r() - 0.5) * 3, z = B.cz + (r() - 0.5) * 3;
      this.inst(x, z, 'roofHut').add(x, B.h, z, 0); this.addCollider(x - 1.3, x + 1.3, B.h, B.h + 2.6, z - 1.3, z + 1.3, { nav: false });
    }
    // ladder on side wall (front) to the roof
    if (r() < ladderChance) {
      const a = F.len < 6 ? F.len / 2 : (r() < 0.5 ? 1.2 : F.len - 1.2); this.addLadder(B, B.front, a);
    }
  }

  addLadder(B, side, a) {
    const F = this.frame(B, side); const [x, z] = F.at(a, 0.12);
    for (let y = 0; y < B.h + 1; y++) this.inst(x, z, 'ladder').add(x, y, z, F.ry);
    const [bx, bz] = F.at(a, 0.7); const [tx, tz] = F.at(a, -0.9);
    this.ladders.push({ x: bx, z: bz, top: B.h, ry: F.ry, nx: F.nx, nz: F.nz, tx, tz, wx: x, wz: z });
  }

  buildResidential(b, clear = false) {
    const r = this.rnd;
    this.perimeter(b, clear ? { gaps: { n: [], s: [0.5], e: [0.3], w: [0.7] } } : {});
    // courtyard props
    const ix0 = b.x0 + 13, ix1 = b.x1 - 13, iz0 = b.z0 + 13, iz1 = b.z1 - 13;
    const nT = clear ? 0 : 2 + Math.floor(r() * 3);
    for (let i = 0; i < nT; i++) this.tree(ix0 + 2 + r() * (ix1 - ix0 - 4), iz0 + 2 + r() * (iz1 - iz0 - 4), r() < 0.25);
    const nD = 1 + Math.floor(r() * 3);
    for (let i = 0; i < nD; i++) { const side = Math.floor(r() * 4); const p = 0.2 + r() * 0.6; let x, z, ry;
      if (side === 0) { x = ix0 + p * (ix1 - ix0); z = iz0 + 0.5; ry = 0; } else if (side === 1) { x = ix0 + p * (ix1 - ix0); z = iz1 - 0.5; ry = 0; }
      else if (side === 2) { x = ix0 + 0.5; z = iz0 + p * (iz1 - iz0); ry = Math.PI / 2; } else { x = ix1 - 0.5; z = iz0 + p * (iz1 - iz0); ry = Math.PI / 2; }
      this.dumpster(x, z, ry); }
    for (let i = 0; i < (clear ? 0 : 2); i++) { const x = ix0 + 3 + r() * (ix1 - ix0 - 6), z = iz0 + 3 + r() * (iz1 - iz0 - 6); this.inst(x, z, 'bench').add(x, 0.15, z, Math.floor(r() * 4) * Math.PI / 2, 1, 1, 1, '#6b4f36'); }
    // laundry lines across courtyard
    for (let i = 0; i < (clear ? 0 : 2); i++) { const x = ix0 + 4 + r() * (ix1 - ix0 - 8), z = iz0 + 4 + r() * (iz1 - iz0 - 8); this.inst(x, z, 'laundry').add(x, 2.2, z, r() * Math.PI, 1.2, 1, 1); this.inst(x, z, 'pipe').add(x - 1.6, 0.15, z, 0, 1, 2.2, 1); }
    // street side dumpsters
    if (b.roadS && r() < 0.6) this.dumpster(b.x0 + 8 + r() * (b.x1 - b.x0 - 16), b.z1 + 1.6, 0);
    if (b.roadE && r() < 0.4) this.dumpster(b.x1 + 1.6, b.z0 + 8 + r() * (b.z1 - b.z0 - 16), Math.PI / 2);
    // landmark-ish named blocks
    if (['home', 'chavruta', 'friend1', 'friend2', 'friend3'].includes(b.type)) this.markHouse(b);
    // patrol loop around this block (sidewalk)
    if (r() < 0.35) this.patrolLoops.push(this.blockLoop(b));
  }

  markHouse(b) {
    // find a building on the side facing the nearest road with a door; name it
    const cand = this.buildings.filter(B => B.cx > b.x0 - 1 && B.cx < b.x1 + 1 && B.cz > b.z0 - 1 && B.cz < b.z1 + 1 && !B.shop);
    let best = cand[0]; const prefer = b.type === 'chavruta' ? 's' : 'n';
    for (const B of cand) if (B.front === prefer) { best = B; break; }
    if (!best) return;
    const F = this.frame(best, best.front); const [x, z] = F.at(F.len / 2, 2.2); const [dx, dz] = F.at(F.len / 2, 0.8);
    this.landmarks[b.type] = { x, z, door: { x: dx, z: dz }, name: LANDMARK_NAMES[b.type], ry: F.ry };
    const label = { home: 'משפחת גולדבלט', chavruta: 'משפחת פרידמן', friend1: 'משפחת שטרן', friend2: 'משפחת ברגר', friend3: 'משפחת הלפרין' }[b.type];
    this.sign(best, best.front, F.len / 2, 2.9, label, '#1c2b45', 2.2, 0.45);
    if (b.type === 'home' && best.floors >= 3) this.addLadder(best, best.front, 1.0);
  }

  sign(B, side, a, y, text, bg = '#1a3d6b', w = 4, h = 0.8, sub = null) {
    const F = this.frame(B, side); const [x, z] = F.at(a, 0.06);
    const tex = makeTextTexture(text, { w: 512, h: Math.round(512 * h / w), bg, fg: '#fff', font: `bold ${Math.round(512 * h / w * 0.5)}px`, border: '#d8c07a', sub });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.05, roughness: 0.6 }));
    m.position.set(x, y, z); m.rotation.y = F.ry; this.chunkAt(x, z).group.add(m); this.signs = this.signs || []; this.signs.push(m);
    return m;
  }

  blockLoop(b, o = 1.5) {
    const x0 = b.x0 - o, x1 = b.x1 + o, z0 = b.z0 - o, z1 = b.z1 + o; const pts = [];
    const step = 16;
    for (let x = x0; x < x1; x += step) pts.push({ x, z: z0 });
    for (let z = z0; z < z1; z += step) pts.push({ x: x1, z });
    for (let x = x1; x > x0; x -= step) pts.push({ x, z: z1 });
    for (let z = z1; z > z0; z -= step) pts.push({ x: x0, z });
    return pts;
  }

  tree(x, z, cypress = false) {
    const s = 0.8 + this.rnd() * 0.5;
    this.inst(x, z, 'trunk').add(x, 0.12, z, this.rnd() * 6, s, s, s);
    if (cypress) this.inst(x, z, 'cypress').add(x, 0.12, z, 0, s, s, s);
    else this.inst(x, z, 'canopy').add(x, 0.12, z, this.rnd() * 6, s, s, s, ['#4f7a3a', '#5d8a40', '#476e34', '#6a8a45'][Math.floor(this.rnd() * 4)]);
    this.addCollider(x - 0.25, x + 0.25, 0, 3, z - 0.25, z + 0.25, { nav: false, opaque: false });
    this.trees.push({ x, z });
  }

  dumpster(x, z, ry) {
    this.inst(x, z, 'dumpster').add(x, 0.15, z, ry, 1, 1, 1, ['#6f8f6f', '#7f8f9f', '#8f8f6f'][Math.floor(this.rnd() * 3)]);
    const hw = Math.abs(Math.cos(ry)) > 0.5 ? [1, 0.6] : [0.6, 1];
    this.addCollider(x - hw[0], x + hw[0], 0, 1.4, z - hw[1], z + hw[1], { kind: 'dumpster', opaque: false });
    // hide spot behind (pick side away from street = toward block center is unknown; use both normals, the player picks nearest)
    const nx = Math.abs(Math.cos(ry)) > 0.5 ? 0 : 1, nz = 1 - nx;
    this.hideSpots.push({ x: x + nx * 1.4, z: z + nz * 1.4, type: 'bin', label: 'מאחורי פח האשפה', full: false, ry: Math.atan2(nx, nz) });
    this.hideSpots.push({ x: x - nx * 1.4, z: z - nz * 1.4, type: 'bin', label: 'מאחורי פח האשפה', full: false, ry: Math.atan2(-nx, -nz) });
  }

  buildEdge(b) {
    // buildings only along sides facing a road; outer sides face the city wall
    const depth = 12; const r = this.rnd;
    const row = (sd, ax, bx, fixed) => {
      let p = ax;
      while (p < bx - 0.5) {
        let w = 10 + r() * 8; if (bx - p - w < 7) w = bx - p; const q = p + w; const fl = 3 + Math.floor(r() * 4);
        if (sd === 'n' || sd === 's') this.building(p, q, sd === 'n' ? fixed : fixed - depth, sd === 'n' ? fixed + depth : fixed, fl, STYLES[Math.floor(r() * 5)], sd, { shop: r() < 0.3 });
        else this.building(sd === 'w' ? fixed : fixed - depth, sd === 'w' ? fixed + depth : fixed, p, q, fl, STYLES[Math.floor(r() * 5)], sd, { shop: r() < 0.3 });
        p = q;
      }
    };
    if (b.roadN) row('n', b.x0, b.x1, b.z0);
    if (b.roadS) row('s', b.x0, b.x1, b.z1);
    if (b.roadE) row('e', b.z0 + (b.roadN ? depth : 0), b.z1 - (b.roadS ? depth : 0), b.x1);
    if (b.roadW) row('w', b.z0 + (b.roadN ? depth : 0), b.z1 - (b.roadS ? depth : 0), b.x0);
    const n = Math.floor(Math.max(b.x1 - b.x0, b.z1 - b.z0) / 40);
    for (let i = 0; i < n; i++) {
      const x = b.x0 + 3 + r() * (b.x1 - b.x0 - 6), z = b.z0 + 3 + r() * (b.z1 - b.z0 - 6);
      if (this.navFree(x, z) && this.navFree(x + 1, z + 1) && this.navFree(x - 1, z - 1)) this.tree(x, z, r() < 0.6);
    }
  }

  buildPark(b) {
    this.slab(b, 'grass'); const r = this.rnd;
    const cx = b.cx, cz = b.cz;
    // cross paths
    const p = this.geo(cx, cz, 'plaza'); p.hquad(cx - 2, cx + 2, b.z0, b.z1, 0.14, true, 4); p.hquad(b.x0, b.x1, cz - 2, cz + 2, 0.14, true, 4);
    p.hquad(cx - 8, cx + 8, cz - 8, cz + 8, 0.145, true, 4);
    this.markRect(this.ground, cx - 2, cx + 2, b.z0, b.z1, 2); this.markRect(this.ground, b.x0, b.x1, cz - 2, cz + 2, 2); this.markRect(this.ground, cx - 8, cx + 8, cz - 8, cz + 8, 2);
    for (let i = 0; i < 26; i++) { const x = b.x0 + 3 + r() * (b.x1 - b.x0 - 6), z = b.z0 + 3 + r() * (b.z1 - b.z0 - 6); if (Math.abs(x - cx) < 4 || Math.abs(z - cz) < 4) continue; this.tree(x, z, r() < 0.3); }
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const x = cx + Math.cos(a) * 9.5, z = cz + Math.sin(a) * 9.5; this.inst(x, z, 'bench').add(x, 0.14, z, -a - Math.PI / 2, 1, 1, 1, '#5d4632'); }
    this.inst(cx + 18, cz + 18, 'slide').add(cx + 18, 0.12, cz + 18, 0.5, 1, 1, 1, '#d04a2a');
    this.addCollider(cx + 16.5, cx + 20.5, 0, 2.2, cz + 15.5, cz + 20.5, { nav: true, opaque: false });
    // central fountain
    const f = this.geo(cx, cz, 'stone'); f.box(cx - 2.5, cx + 2.5, 0.14, 0.75, cz - 2.5, cz + 2.5, { top: f, tileW: 3, tileH: 3 });
    this.addCollider(cx - 2.5, cx + 2.5, 0, 0.75, cz - 2.5, cz + 2.5);
    this.landmarks.park = { x: cx, z: cz + 11, name: LANDMARK_NAMES.park };
    // bushes as hiding spots
    for (const [dx, dz] of [[-20, -20], [20, -22], [-22, 20]]) this.hideSpots.push({ x: cx + dx, z: cz + dz, type: 'bush', label: 'בין השיחים', full: false, ry: 0 });
    for (const [dx, dz] of [[-20, -20], [20, -22], [-22, 20]]) for (let k = 0; k < 5; k++) { const x = cx + dx + (r() - 0.5) * 4, z = cz + dz + (r() - 0.5) * 4; this.inst(x, z, 'canopy').add(x, -3.2, z, r() * 6, 0.7, 0.75, 0.7, '#3f6a32'); }
    this.patrolLoops.push(this.blockLoop(b));
  }

  buildMarket(b) {
    const r = this.rnd;
    this.perimeter(b, { gaps: { n: [0.5], s: [0.5], e: [0.5], w: [0.5] }, shopChance: 0.9, floorsMax: 4 });
    const ix0 = b.x0 + 14, ix1 = b.x1 - 14, iz0 = b.z0 + 14, iz1 = b.z1 - 14;
    const canopyCols = ['#c0392b', '#e8e2d0', '#2e86c1', '#d4ac0d', '#27ae60', '#e67e22', '#ecf0f1'];
    const prodCols = ['#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#8e44ad', '#d35400', '#16a085'];
    for (let row = 0; row < 4; row++) {
      const z = iz0 + 3 + row * ((iz1 - iz0 - 6) / 3);
      for (let x = ix0 + 2; x < ix1 - 2; x += 3.2) {
        if (Math.abs(x - b.cx) < 3) continue;
        const ry = row % 2 ? Math.PI : 0;
        this.inst(x, z, 'stallTable').add(x, 0.15, z, ry, 1, 1, 1, '#7a5a3c');
        this.inst(x, z, 'stallCanopy').add(x, 0.15, z, ry, 1, 1, 1, canopyCols[Math.floor(r() * canopyCols.length)]);
        this.inst(x, z, 'produce').add(x, 0.15, z, ry, 1, 1, 1, prodCols[Math.floor(r() * prodCols.length)]);
        this.addCollider(x - 1.35, x + 1.35, 0, 1.05, z - 0.7, z + 0.7, { kind: 'stall', opaque: false });
        this.covers.push({ x, z: z + (row % 2 ? -1 : 1), r: 1.8 });
      }
    }
    // crates
    for (let i = 0; i < 30; i++) { const x = ix0 + r() * (ix1 - ix0), z = iz0 + r() * (iz1 - iz0); if (!this.navFree(x, z)) continue; this.inst(x, z, 'crate').add(x, 0.15, z, r() * 3, 1, 1, 1, '#9a7b4f'); }
    this.landmarks.market = { x: b.cx, z: b.cz, name: LANDMARK_NAMES.market, x0: ix0, x1: ix1, z0: iz0, z1: iz1 };
    this.patrolLoops.push([{ x: ix0 + 1, z: iz0 + 1 + (iz1 - iz0) / 6 }, { x: ix1 - 1, z: iz0 + 1 + (iz1 - iz0) / 6 }, { x: ix1 - 1, z: iz1 - 1 - (iz1 - iz0) / 6 }, { x: ix0 + 1, z: iz1 - 1 - (iz1 - iz0) / 6 }]);
  }

  buildStation(b) {
    const r = this.rnd;
    // terminal building on north side
    const T = this.building(b.x0 + 4, b.x1 - 4, b.z0, b.z0 + 16, 2, 'stone', 's', { shop: true, door: false, ladderChance: 0 });
    this.sign(T, 's', (T.x1 - T.x0) / 2, 5.2, 'התחנה המרכזית', '#1f6b3a', 9, 1.4);
    // canopy over platforms
    const c = this.geo(b.cx, b.cz, 'metalLight'); const y = 5;
    c.box(b.x0 + 6, b.x1 - 6, y, y + 0.35, b.z0 + 22, b.z1 - 8, { top: c, tileW: 4, tileH: 4, bottom: c });
    for (let x = b.x0 + 8; x < b.x1 - 6; x += 10) for (const z of [b.z0 + 24, b.z1 - 10]) { c.box(x - 0.25, x + 0.25, 0, y, z - 0.25, z + 0.25, { top: null, tileW: 1, tileH: 4 }); this.addCollider(x - 0.3, x + 0.3, 0, y, z - 0.3, z + 0.3, { nav: true }); }
    this.addCollider(b.x0 + 6, b.x1 - 6, y, y + 0.35, b.z0 + 22, b.z1 - 8, { nav: false });
    for (let z = b.z0 + 28; z < b.z1 - 10; z += 10) { // platforms (curbs)
      const p = this.geo(b.cx, z, 'stone'); p.box(b.x0 + 10, b.x1 - 10, 0.15, 0.35, z - 1, z + 1, { top: p, tileW: 2, tileH: 1 });
      for (let x = b.x0 + 14; x < b.x1 - 12; x += 8) this.inst(x, z, 'bench').add(x, 0.35, z, 0, 1, 1, 1, '#2f5d8a');
      this.addCollider(b.x0 + 10, b.x1 - 10, 0, 0.35, z - 1, z + 1, { nav: false });
    }
    this.covers.push({ x: b.cx, z: b.cz + 8, r: 20 });
    this.landmarks.station = { x: b.cx, z: b.z0 + 20, name: LANDMARK_NAMES.station, bays: [] };
    for (let z = b.z0 + 33, k = 0; z < b.z1 - 10 && k < 3; z += 10, k++) this.landmarks.station.bays.push({ x: b.cx - 8, z, ry: Math.PI / 2 });
    for (let i = 0; i < 2; i++) this.dumpster(b.x0 + 4, b.z0 + 26 + i * 14, Math.PI / 2);
    this.patrolLoops.push(this.blockLoop(b));
  }

  buildYeshiva(b) {
    const r = this.rnd;
    // side rows on west & east
    this.perimeter(b, { sides: 'we', gaps: { w: [0.5], e: [0.5], n: [], s: [] }, shopChance: 0 });
    const x0 = b.x0 + 16, x1 = b.x1 - 16, z0 = b.z0 + 6, z1 = b.z0 + 30;
    const Y = this.building(x0, x1, z0, z1, 4, 'stone', 's', { shop: false, door: false, ladderChance: 0, details: false });
    // grand entrance with columns + steps
    const g = this.geo(b.cx, z1, 'stone');
    for (let k = -2; k <= 2; k++) { const x = b.cx + k * 3; g.box(x - 0.35, x + 0.35, 0.15, 7.5, z1 + 2.3, z1 + 3, { top: g, tileW: 1, tileH: 4 }); this.addCollider(x - 0.35, x + 0.35, 0, 7.5, z1 + 2.3, z1 + 3); }
    g.box(b.cx - 8, b.cx + 8, 7.5, 8.1, z1, z1 + 3.3, { top: g, tileW: 4, tileH: 4, bottom: g });
    g.box(b.cx - 7, b.cx + 7, 0.15, 0.45, z1, z1 + 3.6, { top: g }); g.box(b.cx - 7, b.cx + 7, 0.15, 0.3, z1 + 3.6, z1 + 4.4, { top: g });
    this.covers.push({ x: b.cx, z: z1 + 1.5, r: 7 });
    this.inst(b.cx, z1, 'door').add(b.cx, 0.45, z1, 0, 1.8, 1.6, 1);
    this.sign(Y, 's', (x1 - x0) / 2, 9.8, 'ישיבת אור העיר', '#203a63', 14, 2.0, 'נוסדה לפני שנים רבות');
    // dome
    const dome = new THREE.Mesh(new THREE.SphereGeometry(6, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xb8a060, metalness: 0.75, roughness: 0.3 }));
    dome.position.set(b.cx, Y.h + 0.5, (z0 + z1) / 2); dome.castShadow = true; this.chunkAt(b.cx, z0).group.add(dome);
    const drum = this.geo(b.cx, z0, 'stone'); drum.box(b.cx - 6.2, b.cx + 6.2, Y.h, Y.h + 0.6, (z0 + z1) / 2 - 6.2, (z0 + z1) / 2 + 6.2, { top: drum });
    // courtyard plaza
    this.geo(b.cx, b.cz, 'plaza').hquad(b.x0 + 13, b.x1 - 13, z1 + 4.4, b.z1, 0.16, true, 4);
    for (const dx of [-14, 14]) for (const dz of [8, 20]) this.tree(b.cx + dx, z1 + dz, true);
    for (let i = 0; i < 4; i++) this.inst(b.cx - 9 + i * 6, z1 + 14, 'bench').add(b.cx - 9 + i * 6, 0.15, z1 + 14, 0, 1, 1, 1, '#5d4632');
    this.landmarks.yeshiva = { x: b.cx, z: z1 + 6, door: { x: b.cx, z: z1 + 1.2 }, name: LANDMARK_NAMES.yeshiva };
    this.hideSpots.push({ x: b.cx, z: z1 + 1.2, type: 'yeshiva', label: 'להיכנס לישיבה', full: true, ry: 0 });
    // tall windows (glass bands) on the facade
    const gl = this.geo(b.cx, z1, 'glassHall');
    for (let k = -5; k <= 5; k++) { if (Math.abs(k) < 3) continue; const x = b.cx + k * 3.2; gl.wall(x - 0.8, z1 + 0.03, x + 0.8, z1 + 0.03, 4.5, 11, 0, 1, { tileW: 1.6, tileH: 6.5 }); }
    this.patrolLoops.push(this.blockLoop(b));
  }

  buildBeitMidrash(b) {
    // hall in the courtyard, accessible via the alleys
    const x0 = b.x0 + 16, x1 = b.x1 - 16, z0 = b.z0 + 16, z1 = b.z1 - 18;
    const H = this.building(x0, x1, z0, z1, 2, 'stoneDark', 's', { door: false, ladderChance: 0, details: false });
    this.sign(H, 's', (x1 - x0) / 2, 5.0, 'בית המדרש הגדול', '#4a2c1a', 8, 1.2);
    this.inst(b.cx, z1, 'door').add(b.cx, 0.15, z1, 0, 1.4, 1.3, 1);
    const gl = this.geo(b.cx, z1, 'glassHall');
    for (let k = -3; k <= 3; k++) { if (k === 0) continue; const x = b.cx + k * 4; gl.wall(x - 1, z1 + 0.03, x + 1, z1 + 0.03, 1.5, 6.2, 0, 1, { tileW: 2, tileH: 4.7 }); }
    this.landmarks.beitmidrash = { x: b.cx, z: z1 + 3, door: { x: b.cx, z: z1 + 1 }, name: LANDMARK_NAMES.beitmidrash };
    this.hideSpots.push({ x: b.cx, z: z1 + 1, type: 'midrash', label: 'להיכנס לבית המדרש', full: true, ry: 0 });
  }

  buildSmallLandmark(b, key, title, sub, color, hide) {
    // convert the courtyard into a small building with a sign
    const x0 = b.cx - 8, x1 = b.cx + 8, z0 = b.cz - 6, z1 = b.cz + 6;
    const H = this.building(x0, x1, z0, z1, 2, 'plaster', 's', { door: false, ladderChance: 0, details: false });
    this.sign(H, 's', 8, 4.6, title, '#' + color.toString(16).padStart(6, '0'), 6, 1.1, sub);
    this.inst(b.cx, z1, 'door').add(b.cx, 0.15, z1, 0);
    this.landmarks[key] = { x: b.cx, z: z1 + 3, door: { x: b.cx, z: z1 + 1 }, name: LANDMARK_NAMES[key] };
    if (hide) this.hideSpots.push({ x: b.cx, z: z1 + 1, type: 'shtiebel', label: 'להיכנס לשטיבל', full: true, ry: 0 });
  }

  buildHall(b) {
    const r = this.rnd;
    this.perimeter(b, { sides: 'nwe', gaps: { n: [0.5], w: [], e: [], s: [] }, shopChance: 0.2 });
    const x0 = b.x0 + 14, x1 = b.x1 - 14, z0 = b.z0 + 16, z1 = b.z1 - 14;
    const H = this.building(x0, x1, z0, z1, 3, 'stone', 's', { door: false, ladderChance: 0, details: false });
    this.sign(H, 's', (x1 - x0) / 2, 7.4, 'אולמי שמחה', '#6b1d3a', 10, 1.6, 'אירועים ושמחות');
    const gl = this.geo(b.cx, z1, 'glassHall'); gl.wall(x0 + 3, z1 + 0.03, x1 - 3, z1 + 0.03, 0.15, 5.5, 0, 1, { tileW: 4, tileH: 5 });
    this.addCollider(x0, x1, 0, 0.1, z1, z1 + 0.1, { nav: false });
    // string lights across plaza
    for (let i = 0; i < 6; i++) for (let k = 0; k < 24; k++) { const x = x0 + 2 + k * ((x1 - x0 - 4) / 23); const z = z1 + 2 + i * 1.8; this.inst(x, z, 'bulb').add(x, 5.2 - Math.sin(k / 23 * Math.PI) * 0.6, z, 0); }
    this.landmarks.hall = { x: b.cx, z: z1 + 6, door: { x: b.cx, z: z1 + 1 }, name: LANDMARK_NAMES.hall };
    this.hideSpots.push({ x: b.cx + 6, z: z1 + 1, type: 'hall', label: 'להיכנס לאולם', full: true, ry: 0 });
    this.patrolLoops.push(this.blockLoop(b));
  }

  buildBase(b) {
    this.slab(b, 'dirt'); const r = this.rnd;
    // fence around (with gate on south side and a gap at the north-west corner hidden behind bushes)
    const fz = [b.z0 + 1, b.z1 - 1], fx = [b.x0 + 1, b.x1 - 1]; const H = 2.8;
    const fenceSeg = (ax, az, bx, bz) => {
      const len = Math.hypot(bx - ax, bz - az); const cx = (ax + bx) / 2, cz = (az + bz) / 2; const ry = Math.atan2(bz - az, bx - ax);
      this.inst(cx, cz, 'fence').add(cx, 0.15, cz, -ry, len, H, 1);
      for (let t = 0; t <= len; t += 3) { const x = ax + (bx - ax) * t / len, z = az + (bz - az) * t / len; this.inst(x, z, 'fencePost').add(x, 0.15, z, 0, 1, H, 1); }
      this.addCollider(Math.min(ax, bx) - 0.15, Math.max(ax, bx) + 0.15, 0, H, Math.min(az, bz) - 0.15, Math.max(az, bz) + 0.15, { kind: 'fence', opaque: false });
    };
    const gate = b.cx; fenceSeg(fx[0], fz[1], gate - 4, fz[1]); fenceSeg(gate + 4, fz[1], fx[1], fz[1]);
    fenceSeg(fx[0] + 3, fz[0], fx[1], fz[0]); // gap of 3m at NW corner (hole in fence)
    fenceSeg(fx[0], fz[0] + 0.01, fx[0], fz[1]); fenceSeg(fx[1], fz[0], fx[1], fz[1]);
    // gate barrier and booth
    this.inst(gate, fz[1], 'jersey').add(gate - 3, 0.15, fz[1] + 1.2, Math.PI / 2, 1, 1, 0.6);
    const bo = this.geo(gate + 6, fz[1] - 2, 'plaster'); bo.box(gate + 5, gate + 7.5, 0.15, 2.7, fz[1] - 3.5, fz[1] - 1, { top: this.geo(gate + 6, fz[1] - 2, 'roof') }); this.addCollider(gate + 5, gate + 7.5, 0, 2.7, fz[1] - 3.5, fz[1] - 1);
    // barracks + office
    const B1 = this.building(b.x0 + 6, b.x0 + 30, b.z0 + 8, b.z0 + 20, 2, 'plaster', 's', { door: true, details: false, ladderChance: 0, mat: 'plaster' });
    const B2 = this.building(b.x1 - 28, b.x1 - 6, b.z0 + 8, b.z0 + 18, 1, 'plaster', 's', { door: true, details: false, ladderChance: 0, mat: 'plaster' });
    const OF = this.building(b.x0 + 8, b.x0 + 24, b.z1 - 24, b.z1 - 14, 2, 'plaster', 'e', { door: true, details: false, ladderChance: 0, mat: 'plaster' });
    this.sign(OF, 'e', 5, 4.2, 'משרד המבצעים', '#3c4a2a', 4.5, 0.8);
    this.sign(B1, 's', 12, 4.4, 'בסיס מ"צ – הכניסה למורשים בלבד', '#3c4a2a', 10, 1.0);
    // watch tower
    const tw = this.geo(b.x1 - 6, b.z1 - 6, 'olive'); const tx = b.x1 - 7, tz = b.z1 - 7;
    for (const [dx, dz] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) tw.box(tx + dx - 0.12, tx + dx + 0.12, 0, 7, tz + dz - 0.12, tz + dz + 0.12, { top: null, tileW: 1, tileH: 1 });
    tw.box(tx - 1.8, tx + 1.8, 7, 9.4, tz - 1.8, tz + 1.8, { top: this.geo(tx, tz, 'roof'), tileW: 2, tileH: 2 });
    this.addCollider(tx - 1.8, tx + 1.8, 7, 9.4, tz - 1.8, tz + 1.8, { nav: false });
    // phone locker (mission 8) inside office yard: a small table
    const px = OF.x1 + 2.5, pz = (OF.z0 + OF.z1) / 2;
    this.inst(px, pz, 'stallTable').add(px, 0.15, pz, Math.PI / 2, 0.6, 0.9, 0.6, '#555');
    this.landmarks.base = { x: b.cx, z: fz[1] + 4, name: LANDMARK_NAMES.base, gate: { x: gate, z: fz[1] }, hole: { x: fx[0] + 1.5, z: fz[0] - 1.5 }, phone: { x: px, z: pz }, inside: { x0: fx[0], x1: fx[1], z0: fz[0], z1: fz[1] }, parking: [] };
    for (let i = 0; i < 3; i++) this.landmarks.base.parking.push({ x: b.cx - 6 + i * 6, z: b.cz + 6, ry: 0 });
    // floodlights (lamps inside base)
    for (const [x, z] of [[b.x0 + 4, b.z1 - 4], [b.x1 - 4, b.z0 + 4], [b.cx, b.cz]]) { this.lamps.push({ x, z, ry: Math.PI / 4 }); this.inst(x, z, 'lampPole').add(x, 0.15, z, Math.PI / 4); this.inst(x, z, 'lampHead').add(x, 0.15, z, Math.PI / 4); }
    // bushes outside the hole
    for (let k = 0; k < 6; k++) { const x = fx[0] + 1 + (r() - 0.3) * 6, z = fz[0] - 3 - r() * 3; this.inst(x, z, 'canopy').add(x, -3.3, z, r() * 6, 0.8, 0.8, 0.8, '#3f6a32'); }
    this.hideSpots.push({ x: fx[0] + 2, z: fz[0] - 3.5, type: 'bush', label: 'בין השיחים', full: false, ry: 0 });
    this.hideSpots.push({ x: OF.x0 - 1.5, z: OF.z0 - 1.5, type: 'bin', label: 'מאחורי המחסן', full: false, ry: 0 });
    this.baseLoop = [{ x: b.x0 + 8, z: b.z0 + 24 }, { x: b.x1 - 8, z: b.z0 + 24 }, { x: b.x1 - 8, z: b.z1 - 8 }, { x: b.x0 + 30, z: b.z1 - 8 }];
  }

  // military prison "כלא 4": walled compound, cage cell block, yard, laundry with a truck, kitchen, towers with searchlights
  buildJail(b) {
    this.slab(b, 'dirt'); const r = this.rnd;
    const X0 = b.x0 + 1, X1 = b.x1 - 1, Z0 = b.z0 + 1, Z1 = b.z1 - 1, cx = b.cx, cz = b.cz; const WH = 5, T = 0.6;
    const wall = this.geo(cx, cz, 'plaster'); const top = this.geo(cx, cz, 'roof');
    const seg = (x0, x1, z0, z1) => { wall.box(x0, x1, 0, WH, z0, z1, { top, tileW: 6, tileH: 5 }); this.addCollider(x0, x1, 0, WH, z0, z1, { kind: 'wall' }); };
    const gw = 4, sg0 = cz - 14, sg1 = cz - 8; // main gate (south) and service gate (west)
    seg(X0, X1, Z0, Z0 + T); seg(X1 - T, X1, Z0, Z1); seg(X0, cx - gw, Z1 - T, Z1); seg(cx + gw, X1, Z1 - T, Z1);
    seg(X0, X0 + T, Z0, sg0); seg(X0, X0 + T, sg1, Z1);
    // razor wire along the top
    for (let x = X0; x < X1; x += 3) { this.inst(x, Z0, 'fence').add(x + 1.5, WH, Z0 + 0.3, 0, 3, 0.7, 1); }
    for (let z = Z0; z < Z1; z += 3) { this.inst(X1, z, 'fence').add(X1 - 0.3, WH, z + 1.5, Math.PI / 2, 3, 0.7, 1); if (z + 3 < sg0 || z > sg1) this.inst(X0, z, 'fence').add(X0 + 0.3, WH, z + 1.5, Math.PI / 2, 3, 0.7, 1); }
    // gates (movable meshes + colliders)
    const gateMat = this.M.metalDark;
    const mkGate = (x0, x1, z0, z1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 4.2, z1 - z0), gateMat); m.position.set((x0 + x1) / 2, 2.1, (z0 + z1) / 2); m.castShadow = true; this.chunkAt(m.position.x, m.position.z).group.add(m); const c = this.addCollider(x0, x1, 0, 4.2, z0, z1, { nav: false, kind: 'gate' }); return { mesh: m, c, open: false, closed: { minY: 0, maxY: 4.2 } }; };
    const mainGate = mkGate(cx - gw, cx + gw, Z1 - 0.35, Z1 - 0.15), serviceGate = mkGate(X0 + 0.15, X0 + 0.35, sg0, sg1);
    // booth outside the main gate
    const bo = this.geo(cx + 8, Z1 + 3, 'plaster'); bo.box(cx + 6, cx + 8.5, 0.15, 2.7, Z1 + 1.5, Z1 + 4, { top }); this.addCollider(cx + 6, cx + 8.5, 0, 2.7, Z1 + 1.5, Z1 + 4);
    // cell block: 6 cages along the north wall
    const cells = []; const cz0 = Z0 + 3, cz1 = Z0 + 7.5, CW = 5; const cx0 = cx - 3 * CW;
    const cw = this.geo(cx, cz0, 'plaster'); const bars = this.geo(cx, cz1, 'metalDark');
    cw.box(cx0 - 0.3, cx0 + 6 * CW + 0.3, 0.15, 3.2, cz0 - 0.3, cz0, { top, tileW: 6, tileH: 3 }); this.addCollider(cx0 - 0.3, cx0 + 6 * CW + 0.3, 0, 3.2, cz0 - 0.3, cz0);
    this.geo(cx, cz0, 'paving').hquad(cx0, cx0 + 6 * CW, cz0, cz1 + 3, 0.2, true, 3);
    for (let i = 0; i <= 6; i++) { const x = cx0 + i * CW; cw.box(x - 0.15, x + 0.15, 0.15, 3.2, cz0, cz1, { top, tileW: 4, tileH: 3 }); this.addCollider(x - 0.15, x + 0.15, 0, 3.2, cz0, cz1); }
    for (let i = 0; i < 6; i++) {
      const x0 = cx0 + i * CW, x1 = x0 + CW; const dx0 = x0 + 3.2, dx1 = x0 + 4.6; // door near the right
      for (let x = x0 + 0.3; x < x1 - 0.2; x += 0.16) if (x < dx0 - 0.03 || x > dx1 + 0.03) bars.box(x - 0.02, x + 0.02, 0.2, 3.1, cz1 - 0.02, cz1 + 0.02, { top: null, tileW: 1, tileH: 1 });
      const dg = new GeoBucket(); for (let x = 0.08; x < dx1 - dx0; x += 0.16) dg.box(x - 0.02, x + 0.02, 0.2, 2.9, -0.02, 0.02, { top: null, tileW: 1, tileH: 1 }); dg.box(0, dx1 - dx0, 2.85, 2.95, -0.04, 0.04, { top: dg, tileW: 1, tileH: 1 }); dg.box(0, dx1 - dx0, 1.2, 1.26, -0.04, 0.04, { top: dg, tileW: 1, tileH: 1 }); dg.box(dx1 - dx0 - 0.25, dx1 - dx0 - 0.1, 1.0, 1.25, -0.08, 0.08, { top: dg, tileW: 1, tileH: 1 });
      const doorMesh = new THREE.Mesh(dg.toGeometry(), this.M.metalDark); doorMesh.position.set(dx0, 0, cz1); doorMesh.castShadow = true; this.chunkAt(dx0, cz1).group.add(doorMesh);
      bars.box(x0, x1, 3.05, 3.15, cz1 - 0.05, cz1 + 0.05, { top: bars, tileW: 1, tileH: 1 }); bars.box(x0, x1, 1.1, 1.16, cz1 - 0.04, cz1 + 0.04, { top: bars, tileW: 1, tileH: 1 });
      for (let z = cz0 + 0.5; z < cz1; z += 0.6) bars.box(x0 + 0.15, x1 - 0.15, 3.12, 3.16, z - 0.02, z + 0.02, { top: bars, tileW: 1, tileH: 1 });
      this.addCollider(x0, dx0, 0, 3.1, cz1 - 0.06, cz1 + 0.06, { kind: 'bars', opaque: false }); this.addCollider(dx1, x1, 0, 3.1, cz1 - 0.06, cz1 + 0.06, { kind: 'bars', opaque: false });
      const door = this.addCollider(dx0, dx1, 0, 3.1, cz1 - 0.06, cz1 + 0.06, { kind: 'bars', opaque: false, nav: false });
      // bunk
      const bk = this.geo(x0 + 1.2, cz0 + 1, 'olive'); bk.box(x0 + 0.4, x0 + 2.4, 0.2, 0.65, cz0 + 0.2, cz0 + 1.1, { top: bk, tileW: 2, tileH: 1 }); this.addCollider(x0 + 0.4, x0 + 2.4, 0, 0.65, cz0 + 0.2, cz0 + 1.1, { nav: false });
      cells.push({ i, x: (x0 + x1) / 2, z: (cz0 + cz1) / 2, door: { x: (dx0 + dx1) / 2, z: cz1, c: door, open: false, mesh: doorMesh }, bunk: { x: x0 + 1.4, z: cz0 + 1.4 }, x0, x1, z0: cz0, z1: cz1 });
    }
    this.markRect(this.ground, cx0, cx0 + 6 * CW, cz0, cz1 + 3, 2);
    // guard office, laundry, kitchen
    const OF = this.building(cx + 17, cx + 27, Z0 + 3, Z0 + 11, 1, 'plaster', 's', { door: true, details: false, ladderChance: 0, mat: 'plaster' });
    this.sign(OF, 's', 5, 3.0, 'חדר שומרים', '#3c4a2a', 3.5, 0.7);
    const LA = this.building(X0 + 9, X0 + 19, cz - 6, cz + 4, 1, 'plaster', 'w', { door: true, details: false, ladderChance: 0, mat: 'plaster' });
    this.sign(LA, 'w', 5, 3.0, 'מכבסה', '#2a4a6b', 3.2, 0.7);
    const KI = this.building(X0 + 0.6, X0 + 12, Z1 - 15, Z1 - 6, 1, 'plaster', 'e', { door: true, details: false, ladderChance: 0, mat: 'plaster' });
    this.sign(KI, 'e', 4.5, 3.0, 'מטבח', '#6b3a2a', 3.0, 0.7);
    // crates beside the kitchen (a way onto its roof, and from there onto the wall)
    const cr = this.geo(X0 + 13, Z1 - 12, 'olive');
    cr.box(X0 + 12, X0 + 13.2, 0.15, 1.15, Z1 - 12, Z1 - 10.8, { top: cr, tileW: 1, tileH: 1 }); this.addCollider(X0 + 12, X0 + 13.2, 0, 1.15, Z1 - 12, Z1 - 10.8);
    cr.box(X0 + 12, X0 + 13.2, 0.15, 2.25, Z1 - 13.2, Z1 - 12, { top: cr, tileW: 1, tileH: 1 }); this.addCollider(X0 + 12, X0 + 13.2, 0, 2.25, Z1 - 13.2, Z1 - 12);
    // laundry carts by the parked truck (hide spot that leaves with the truck)
    const truck = { x: X0 + 6.2, z: cz - 11, ry: -Math.PI / 2 };
    this.inst(truck.x, truck.z + 3, 'dumpster').add(truck.x + 2.5, 0.15, cz - 7.2, 0, 0.6, 0.7, 0.6, '#6a7a9a');
    this.hideSpots.push({ x: truck.x + 2.5, z: cz - 6.3, type: 'laundry', label: 'להיכנס לעגלת הכביסה', full: true, ry: 0, laundry: true });
    // towers with searchlights
    const towers = [];
    for (const [tx, tz] of [[X1 - 4, Z0 + 4], [X0 + 4, Z1 - 4]]) {
      const tw = this.geo(tx, tz, 'olive');
      for (const [dx, dz] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) tw.box(tx + dx - 0.12, tx + dx + 0.12, 0, 7, tz + dz - 0.12, tz + dz + 0.12, { top: null, tileW: 1, tileH: 1 });
      tw.box(tx - 1.8, tx + 1.8, 7, 9.4, tz - 1.8, tz + 1.8, { top, tileW: 2, tileH: 2 }); this.addCollider(tx - 1.8, tx + 1.8, 7, 9.4, tz - 1.8, tz + 1.8, { nav: false });
      towers.push({ x: tx, z: tz, y: 9 });
    }
    // yard: hoop, benches
    const hp = this.geo(cx + 6, cz + 4, 'metalDark'); hp.box(cx + 9.9, cx + 10.1, 0.15, 3.4, cz + 4, cz + 4.2, { top: hp, tileW: 1, tileH: 1 }); hp.box(cx + 9.2, cx + 10.8, 3.0, 4.0, cz + 4.2, cz + 4.3, { top: hp, tileW: 1, tileH: 1 });
    for (const [x, z, ry] of [[cx - 6, cz + 2, 0], [cx - 2, cz + 2, 0], [cx + 2, cz + 10, Math.PI]]) this.inst(x, z, 'bench').add(x, 0.15, z, ry);
    for (const [x, z] of [[cx - 10, cz], [cx + 10, cz + 12], [X1 - 6, cz - 4], [cx, Z0 + 12]]) { this.lamps.push({ x, z, ry: 0 }); this.inst(x, z, 'lampPole').add(x, 0.15, z, 0); this.inst(x, z, 'lampHead').add(x, 0.15, z, 0); }
    const signTex = makeTextTexture('כלא צבאי 4', { w: 512, h: 128, bg: '#2a3320', fg: '#f0e8c8', font: 'bold 64px', sub: 'אסורה הכניסה ללא אישור' });
    const sgn = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6 })); sgn.position.set(cx - 8, 3.6, Z1 + 0.02); this.chunkAt(cx, Z1).group.add(sgn);
    this.landmarks.jail = { x: cx, z: Z1 + 5, name: LANDMARK_NAMES.jail, gate: { x: cx, z: Z1 }, cells, office: { x: OF.cx, z: OF.z1 + 1.5 }, laundry: { x: LA.x0 - 1.5, z: LA.cz }, laundryCart: { x: truck.x + 2.5, z: cz - 6.3 }, truck, kitchen: { x: KI.x1 + 1.5, z: KI.cz }, crates: { x: X0 + 12.6, z: Z1 - 10 },
      service: { x: X0, z: (sg0 + sg1) / 2 }, gates: { main: mainGate, service: serviceGate }, inside: { x0: X0, x1: X1, z0: Z0, z1: Z1 }, towers, release: { x: cx + 3, z: Z1 + 6 }, outsideWest: { x: X0 - 14, z: (sg0 + sg1) / 2 },
      yardLoop: [{ x: cx - 12, z: cz - 2 }, { x: cx + 12, z: cz - 2 }, { x: cx + 12, z: cz + 14 }, { x: cx - 12, z: cz + 14 }], corridor: [{ x: cx0 + 2, z: cz1 + 1.5 }, { x: cx0 + 6 * CW - 2, z: cz1 + 1.5 }, { x: OF.cx, z: OF.z1 + 2 }, { x: cx + 8, z: cz + 6 }, { x: cx - 8, z: cz + 6 }],
      yard: { x0: cx - 14, x1: cx + 14, z0: cz - 4, z1: cz + 18 } };
  }
  setGate(g, open) { g.open = open; g.mesh.visible = !open; if (open) { g.c.minY = -60; g.c.maxY = -50; } else { g.c.minY = g.closed.minY; g.c.maxY = g.closed.maxY; } }
  setDoor(d, open) { d.open = open; if (d.mesh) d.mesh.rotation.y = open ? -1.6 : 0; if (open) { d.c.minY = -60; d.c.maxY = -50; } else { d.c.minY = 0; d.c.maxY = 3.1; } }

  buildCheckpoint() {
    const x = -300, z = -40;
    // barrier arms, jersey barriers, booth
    this.inst(x, z, 'jersey').add(x + 4, 0, z - 3.5, 0, 1, 1, 1); this.inst(x, z, 'jersey').add(x - 4, 0, z + 3.5, 0, 1, 1, 1);
    const g = this.geo(x, z, 'plaster'); g.box(x - 1.2, x + 1.2, 0, 2.7, z + 6, z + 8.5, { top: this.geo(x, z, 'roof') }); this.addCollider(x - 1.2, x + 1.2, 0, 2.7, z + 6, z + 8.5);
    const armGeo = new THREE.BoxGeometry(0.16, 0.15, 9.6); armGeo.translate(0, 0, 4.8); const arm = new THREE.Mesh(armGeo, this.M.curb); arm.position.set(x, 1.07, z - 4.8); arm.castShadow = true; this.chunkAt(x, z).group.add(arm);
    this.checkpointBarrier = this.addCollider(x - 0.1, x + 0.1, 0, 1.15, z - 5, z + 5, { opaque: false, kind: 'barrier', nav: false }); this.checkpointArm = arm;
    this.landmarks.checkpoint = { x: x + 8, z, name: LANDMARK_NAMES.checkpoint, post: [{ x: x + 3, z: z - 2.5 }, { x: x + 3, z: z + 2.5 }] };
    const tex = makeTextTexture('מחסום מ"צ – עצור לבדיקה', { w: 512, h: 96, bg: '#c21b1b', fg: '#fff', font: 'bold 44px' });
    const s = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.75), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 })); s.position.set(x + 2, 3.1, z + 7.2); s.rotation.y = Math.PI / 2; this.chunkAt(x, z).group.add(s);
    this.lamps.push({ x: x + 2, z: z - 6, ry: Math.PI / 2 }); this.inst(x, z, 'lampPole').add(x + 2, 0, z - 6, 0); this.inst(x, z, 'lampHead').add(x + 2, 0, z - 6, 0);
  }

  buildBoundary() {
    // city wall
    const h = 4; const w = this.geo(0, 0, 'stone');
    const seg = (x0, x1, z0, z1) => { const g = this.geo((x0 + x1) / 2, (z0 + z1) / 2, 'stone'); g.box(x0, x1, 0, h, z0, z1, { top: g, tileW: 4, tileH: 4 }); this.addCollider(x0, x1, 0, h + 30, z0, z1); };
    seg(-322, 322, -322, -318); seg(-322, 322, 318, 322); seg(318, 322, -318, 318);
    seg(-322, -318, -318, -46); seg(-322, -318, -34, 318);
    // invisible wall at the end of the entrance road
    this.addCollider(-345, -340, 0, 30, -46, -34, { opaque: false });
    this.addCollider(-345, -318, 0, 30, -48, -45.5, { opaque: false }); this.addCollider(-345, -318, 0, 30, -34.5, -32, { opaque: false });
    // distant hills (ring)
    const hills = new THREE.CylinderGeometry(1, 1, 1, 96, 6, true); const pa = hills.attributes.position; const rnd = mulberry32(11);
    const hh = []; for (let i = 0; i <= 96; i++) hh.push(0.4 + rnd() * 0.6);
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i) + 0.5, z = pa.getZ(i); const a = Math.atan2(z, x); const k = Math.round(((a + Math.PI) / (Math.PI * 2)) * 96) % 96;
      const hgt = (Math.sin(a * 5) * 0.3 + 0.7 + hh[k] * 0.4) * 70; const rad = 820 - y * 300;
      pa.setXYZ(i, Math.cos(a) * rad, y * hgt - 2, Math.sin(a) * rad);
    }
    hills.computeVertexNormals();
    const hm = new THREE.Mesh(hills, new THREE.MeshStandardMaterial({ color: 0x8a8060, roughness: 1, side: THREE.DoubleSide })); hm.frustumCulled = false; this.group.add(hm);
    // a ring of distant (low detail) houses on the hills
    const far = new InstBucket(); const r = this.rnd;
    for (let i = 0; i < 260; i++) { const a = r() * Math.PI * 2, d = 420 + r() * 320; far.add(Math.cos(a) * d, 0, Math.sin(a) * d, r() * 3, 8 + r() * 12, 6 + r() * 14, 8 + r() * 10); }
    const fg = new THREE.BoxGeometry(1, 1, 1); fg.translate(0, 0.5, 0);
    const fm = far.build(fg, new THREE.MeshStandardMaterial({ color: 0xd8cbb0, roughness: 1 }), { shadow: false, receive: false }); fm.frustumCulled = false; this.group.add(fm);
  }

  buildLamps() {
    const R = ROADS; let k = 0;
    for (const r of R) for (let a = -HALF + 12; a < HALF - 12; a += 26) {
      // skip intersections
      if (R.some(q => Math.abs(q - a) < RH + 4)) continue;
      const side = (k++ % 2) ? 1 : -1; const o = (RH + 0.6) * side;
      // lamp along road z=r (x varies)
      this.lamp(a, r + o, side > 0 ? Math.PI : 0);
      if (!R.some(q => Math.abs(q - (a + 13)) < RH + 4) && a + 13 < HALF - 12) this.lamp(r + o, a + 13, side > 0 ? -Math.PI / 2 : Math.PI / 2);
    }
  }
  lamp(x, z, ry) {
    if (!this.navFree(x, z)) return;
    this.inst(x, z, 'lampPole').add(x, 0.15, z, ry); this.inst(x, z, 'lampHead').add(x, 0.15, z, ry);
    const hx = x + Math.sin(ry) * 1.5, hz = z + Math.cos(ry) * 1.5;
    this.lamps.push({ x: hx, z: hz, px: x, pz: z, ry });
    this.addCollider(x - 0.12, x + 0.12, 0, 6, z - 0.12, z + 0.12, { nav: false, opaque: false });
  }

  makePatrolLoops() {
    // road-side loops around random block pairs as additional routes
    const r = this.rnd;
    for (let i = 0; i < 6; i++) {
      const xi = 1 + Math.floor(r() * 6), zi = 1 + Math.floor(r() * 6);
      const x = ROADS[xi], z = ROADS[zi], x2 = ROADS[Math.min(7, xi + 1)], z2 = ROADS[Math.min(7, zi + 1)];
      const o = RH + 1.5;
      this.patrolLoops.push([{ x: x + o, z: z + o }, { x: x2 - o, z: z + o }, { x: x2 - o, z: z2 - o }, { x: x + o, z: z2 - o }]);
    }
    // sanitize: keep only points on walkable cells
    this.patrolLoops = this.patrolLoops.map(L => L.filter(p => this.navFree(p.x, p.z))).filter(L => L.length >= 3);
  }

  finalize() {
    const L = this.lib, M = this.M;
    M.canopy.color.set(0xffffff); M.wood.color.set(0xffffff); M.dumpster.color.set(0xffffff);
    const matFor = {
      balconySlab: M.concrete, railing: M.railing, laundry: M.laundry, ac: M.white, poster: M.poster, awning: M.canvas, door: M.door,
      heaterTank: M.white, heaterPanel: M.panel, antenna: M.metalDark, roofHut: M.plaster, ladder: M.metalDark,
      trunk: M.trunk, canopy: M.canopy, cypress: M.cypress, dumpster: M.dumpster, bench: M.wood, pipe: M.metalDark,
      stallTable: M.wood, stallCanopy: M.canvas, produce: M.produce, crate: M.wood, slide: M.plastic,
      lampPole: M.metalDark, lampHead: M.lampHead, jersey: M.jersey, fence: M.fence, fencePost: M.metalLight, bulb: M.bulb,
    };
    const detailKeys = new Set(['laundry', 'ac', 'poster', 'heaterTank', 'heaterPanel', 'antenna', 'produce', 'crate', 'bench', 'pipe', 'bulb', 'awning', 'railing']);
    const noShadow = new Set(['laundry', 'poster', 'awning', 'bulb', 'lampHead', 'produce']);
    for (const ch of this.chunks) {
      for (const [key, bucket] of Object.entries(ch.geo)) {
        const g = bucket.toGeometry(); if (!g) continue; const mat = M[key];
        const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.castShadow = !['crosswalk', 'road', 'asphalt', 'paving', 'plaza', 'grass', 'dirt', 'curb', 'glassHall'].includes(key);
        mesh.matrixAutoUpdate = false; ch.group.add(mesh);
      }
      for (const [key, bucket] of Object.entries(ch.inst)) {
        const geo = L[key]; const mat = matFor[key]; if (!geo || !mat) { console.warn('missing prop', key); continue; }
        const im = bucket.build(geo, mat, { shadow: !noShadow.has(key), receive: true }); if (!im) continue;
        im.matrixAutoUpdate = false;
        (detailKeys.has(key) ? ch.detail : ch.group).add(im);
      }
      ch.geo = null; ch.inst = null;
    }
    // light pools (global instanced, visible at night)
    const pools = new InstBucket(); for (const l of this.lamps) pools.add(l.x, 0.2, l.z, 0, 13, 1, 13);
    this.lightPools = pools.build(L.lightPool, M.lightPool, { shadow: false, receive: false }); this.lightPools.renderOrder = 2; this.group.add(this.lightPools);
    // real point lights pool (assigned to nearest lamps each frame)
    this.pointLights = [];
    for (let i = 0; i < 10; i++) { const pl = new THREE.PointLight(0xffc98a, 0, 22, 1.6); pl.visible = false; this.group.add(pl); this.pointLights.push(pl); }
    this.mapCanvas = this.renderMapImage();
  }

  setNight(night, focus, maxLights) {
    for (const m of this.nightMats) m.emissiveIntensity = night * (m === this.M.shop ? 0.65 : m === this.M.glassHall ? 0.9 : 0.6);
    this.M.lampHead.emissiveIntensity = night * 6; this.M.bulb.emissiveIntensity = night * 8;
    this.M.lightPool.opacity = night * 0.55;
    if (this.signs) for (const s of this.signs) s.material.emissiveIntensity = 0.05 + night * 0.32;
    // assign point lights to nearest lamps
    if (night < 0.05) { for (const pl of this.pointLights) pl.visible = false; return; }
    const arr = this._lampSort || (this._lampSort = []); arr.length = 0;
    for (const l of this.lamps) { const d = (l.x - focus.x) ** 2 + (l.z - focus.z) ** 2; if (d < 70 * 70) arr.push([d, l]); }
    arr.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < this.pointLights.length; i++) {
      const pl = this.pointLights[i]; const e = arr[i];
      if (!e || i >= maxLights) { pl.visible = false; continue; }
      pl.visible = true; pl.position.set(e[1].x, 5.6, e[1].z); pl.intensity = night * 60;
    }
  }

  // detail LOD by distance from camera
  updateLOD(cam, detailDist) {
    for (const ch of this.chunks) {
      const dx = Math.max(Math.abs(cam.x - ch.cx) - CHUNK / 2, 0), dz = Math.max(Math.abs(cam.z - ch.cz) - CHUNK / 2, 0);
      ch.detail.visible = Math.hypot(dx, dz) < detailDist;
    }
  }

  lightLevelAt(x, z, night) {
    // 0 = dark, 1 = bright
    if (night < 0.3) return 1;
    let best = 0; for (const l of this.lamps) { const d2 = (l.x - x) ** 2 + (l.z - z) ** 2; if (d2 < 81) best = Math.max(best, 1 - Math.sqrt(d2) / 9); }
    return Math.max(1 - night, best);
  }

  renderMapImage() {
    const S = 1280, k = S / (HALF * 2); const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
    x.fillStyle = '#6d6650'; x.fillRect(0, 0, S, S);
    const col = ['#3b3e44', '#b9b3a6', '#cfc7b4', '#6f9a58', '#e7dcc4', '#9c8a68'];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { x.fillStyle = col[this.ground[j * N + i]]; x.fillRect(i * CELL * k, j * CELL * k, CELL * k + 0.6, CELL * k + 0.6); }
    x.strokeStyle = 'rgba(90,70,40,0.7)'; x.lineWidth = 1.2;
    for (const B of this.buildings) { x.fillStyle = '#e7dcc4'; x.fillRect((B.x0 + HALF) * k, (B.z0 + HALF) * k, (B.x1 - B.x0) * k, (B.z1 - B.z0) * k); x.strokeRect((B.x0 + HALF) * k, (B.z0 + HALF) * k, (B.x1 - B.x0) * k, (B.z1 - B.z0) * k); }
    // roads center dash
    x.strokeStyle = 'rgba(255,255,255,0.35)'; x.setLineDash([6, 8]); x.lineWidth = 1;
    for (const r of ROADS) { x.beginPath(); x.moveTo(0, (r + HALF) * k); x.lineTo(S, (r + HALF) * k); x.stroke(); x.beginPath(); x.moveTo((r + HALF) * k, 0); x.lineTo((r + HALF) * k, S); x.stroke(); }
    x.setLineDash([]);
    return c;
  }
}
