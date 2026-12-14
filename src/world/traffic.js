// Vehicles: many civilian types, buses and MP jeeps driving on the road grid (right-hand traffic).
// Also shared vehicle collision used by the player's driving and by pursuing jeeps.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROADS, RH } from './city.js';
import { makeBusSide, makeJeepSide, makeTextTexture } from '../engine/textures.js';
import { damp, dampAngle, mulberry32, clamp } from '../engine/util.js';

const LANE = 2.3;
const ni = g => (g.index ? g.toNonIndexed() : g);
const merge = a => { const g = mergeGeometries(a.filter(Boolean).map(ni)); g.computeBoundingSphere(); return g; };
const box = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
const cyl = (r, h, x, y, z, seg = 10) => { const g = new THREE.CylinderGeometry(r, r, h, seg); g.translate(x, y, z); return g; };
const xcyl = (r, h, x, y, z, seg = 10) => { const g = new THREE.CylinderGeometry(r, r, h, seg); g.rotateZ(Math.PI / 2); g.translate(x, y, z); return g; };
const wheel = (x, z, r = 0.34, w = 0.24) => { const g = new THREE.CylinderGeometry(r, r, w, 24); g.rotateZ(Math.PI / 2); g.translate(x, r, z); return g; };
const rim = (x, z, r = 0.34, w = 0.24) => { const g = new THREE.CylinderGeometry(r * 0.6, r * 0.6, w + 0.02, 5 * 4); g.rotateZ(Math.PI / 2); g.translate(x, r, z); return g; };
// side profile [z, y] extruded across the width (x)
function profile(pts, width, bevel = 0.05) {
  const sh = new THREE.Shape(); pts.forEach(([z, y], i) => (i ? sh.lineTo(z, y) : sh.moveTo(z, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 1 });
  g.rotateY(-Math.PI / 2); g.translate(width / 2 - bevel, 0, 0); return g;
}
// real cars are not boxes: the greenhouse leans inward (tumblehome) and the nose/tail are rounded in plan
function sculpt(g, L, beltY = 0.85) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let k = 1; if (y > beltY) k -= Math.min(0.2, (y - beltY) * 0.3);
    const e = Math.max(0, Math.abs(z) - (L - 0.55)) / 0.55; k *= 1 - e * e * 0.09;
    if (y < 0.5) k *= 1 - (0.5 - y) * 0.06;
    p.setX(i, x * k);
  }
  g.computeVertexNormals(); return g;
}

// vehicle catalogue (player-facing names in Hebrew)
export const VTYPES = {
  sedan: { name: 'מכונית', len: 4.5, wid: 1.8, h: 1.45, max: 26, accel: 9, wb: 2.7, ai: [9, 12], seat: { x: -0.38, y: 0.55, z: -0.1 } },
  hatch: { name: 'מכונית קטנה', len: 3.8, wid: 1.7, h: 1.5, max: 22, accel: 8.5, wb: 2.4, ai: [8, 11], seat: { x: -0.36, y: 0.55, z: -0.1 } },
  taxi: { name: 'מונית', len: 4.5, wid: 1.8, h: 1.45, max: 26, accel: 9, wb: 2.7, ai: [10, 13], seat: { x: -0.38, y: 0.55, z: -0.1 } },
  van: { name: 'מיניבוס', len: 5.4, wid: 2.0, h: 2.3, max: 20, accel: 6.5, wb: 3.3, ai: [8, 10], seat: { x: -0.45, y: 0.9, z: 1.2 } },
  pickup: { name: 'טנדר', len: 5.2, wid: 1.9, h: 1.65, max: 23, accel: 8, wb: 3.1, ai: [8, 11], seat: { x: -0.4, y: 0.7, z: 0.6 } },
  truck: { name: 'משאית חלוקה', len: 7.0, wid: 2.3, h: 3.1, max: 17, accel: 4.5, wb: 4.2, ai: [7, 9], seat: { x: -0.5, y: 1.2, z: 2.6 } },
  scooter: { name: 'קטנוע', len: 1.9, wid: 0.7, h: 1.2, max: 23, accel: 10, wb: 1.3, ai: [8, 11], open: true, seat: { x: 0, y: 0.62, z: -0.15 } },
  bicycle: { name: 'אופניים', len: 1.75, wid: 0.6, h: 1.0, max: 12, accel: 4.5, wb: 1.05, ai: [4, 5.5], open: true, pedal: true, seat: { x: 0, y: 0.82, z: -0.25 } },
  bus: { name: 'אוטובוס', len: 11.5, wid: 2.5, h: 3.0, max: 16, accel: 3.6, wb: 7.0, ai: [7, 8.5], seat: { x: -0.7, y: 1.2, z: 4.6 } },
  jeep: { name: 'ג\'יפ מ"צ', len: 4.6, wid: 1.95, h: 2.3, max: 25, accel: 9, wb: 3.0, ai: [10, 12], seat: { x: -0.45, y: 0.9, z: 0.1 } },
};
const CIV_WEIGHTS = [['sedan', 30], ['hatch', 22], ['taxi', 12], ['van', 10], ['pickup', 8], ['truck', 5], ['scooter', 9], ['bicycle', 6]];

function vehicleGeometry(type) {
  const T = VTYPES[type];
  if (type === 'bus') return {
    body: merge([box(2.5, 2.6, 11.5, 0, 1.75, 0), box(2.3, 0.25, 11.2, 0, 3.1, 0)]), glass: merge([box(2.52, 1.0, 9.6, 0, 2.35, -0.6), box(2.3, 1.3, 0.05, 0, 2.2, 5.76)]),
    trim: merge([box(2.54, 0.3, 11.52, 0, 0.55, 0)]),
    wheels: merge([wheel(-1.1, 3.8, 0.5, 0.3), wheel(1.1, 3.8, 0.5, 0.3), wheel(-1.1, -3.6, 0.5, 0.3), wheel(1.1, -3.6, 0.5, 0.3)]),
    rims: merge([rim(-1.1, 3.8, 0.5, 0.3), rim(1.1, 3.8, 0.5, 0.3), rim(-1.1, -3.6, 0.5, 0.3), rim(1.1, -3.6, 0.5, 0.3)]),
    front: merge([box(0.3, 0.18, 0.05, -0.9, 0.85, 5.76), box(0.3, 0.18, 0.05, 0.9, 0.85, 5.76)]), rear: merge([box(0.3, 0.25, 0.05, -1.0, 0.95, -5.76), box(0.3, 0.25, 0.05, 1.0, 0.95, -5.76)]) };
  if (type === 'jeep') return {
    body: merge([box(1.95, 1.0, 4.6, 0, 0.95, 0), box(1.9, 0.85, 2.7, 0, 1.85, -0.45), box(0.5, 0.5, 0.2, 0, 1.2, -2.4), box(1.7, 0.12, 0.5, 0, 1.4, 1.9)]), glass: merge([box(1.8, 0.55, 0.05, 0, 1.95, 0.92), box(1.92, 0.45, 2.4, 0, 1.95, -0.5)]),
    trim: merge([box(2.0, 0.25, 0.2, 0, 0.6, 2.35), box(2.0, 0.25, 0.2, 0, 0.6, -2.35), box(0.08, 0.6, 0.05, -0.5, 1.0, 2.32), box(0.08, 0.6, 0.05, 0.5, 1.0, 2.32)]),
    wheels: merge([wheel(-0.92, 1.5, 0.4, 0.3), wheel(0.92, 1.5, 0.4, 0.3), wheel(-0.92, -1.5, 0.4, 0.3), wheel(0.92, -1.5, 0.4, 0.3)]),
    rims: merge([rim(-0.92, 1.5, 0.4, 0.3), rim(0.92, 1.5, 0.4, 0.3), rim(-0.92, -1.5, 0.4, 0.3), rim(0.92, -1.5, 0.4, 0.3)]),
    front: merge([box(0.25, 0.2, 0.05, -0.7, 1.05, 2.31), box(0.25, 0.2, 0.05, 0.7, 1.05, 2.31)]), rear: merge([box(0.2, 0.25, 0.05, -0.85, 1.05, -2.31), box(0.2, 0.25, 0.05, 0.85, 1.05, -2.31)]),
    bar: merge([box(0.5, 0.12, 0.25, -0.3, 2.34, -0.3)]), bar2: merge([box(0.5, 0.12, 0.25, 0.3, 2.34, -0.3)]) };
  if (type === 'scooter') return {
    body: merge([box(0.36, 0.12, 0.9, 0, 0.36, -0.05), box(0.42, 0.42, 0.55, 0, 0.55, -0.45), (() => { const g = box(0.4, 0.75, 0.1, 0, 0.75, 0.45); g.rotateX(-0.25); g.translate(0, 0.17, 0.1); return g; })()]),
    trim: merge([box(0.3, 0.1, 0.55, 0, 0.8, -0.42), xcyl(0.02, 0.6, 0, 1.12, 0.52, 6), cyl(0.025, 0.55, 0, 0.75, 0.62, 6)]),
    glass: merge([(() => { const g = box(0.36, 0.25, 0.02, 0, 1.25, 0.56); g.rotateX(-0.3); g.translate(0, 0.38, 0.35); return g; })()]),
    wheels: merge([wheel(0, 0.68, 0.27, 0.1), wheel(0, -0.62, 0.27, 0.1)]), rims: merge([rim(0, 0.68, 0.27, 0.1), rim(0, -0.62, 0.27, 0.1)]),
    front: merge([box(0.12, 0.1, 0.05, 0, 0.98, 0.62)]), rear: merge([box(0.15, 0.06, 0.05, 0, 0.72, -0.74)]) };
  if (type === 'bicycle') {
    const tube = (a, b, r = 0.022) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const L = Math.hypot(dx, dy, dz); const g = new THREE.CylinderGeometry(r, r, L, 6); g.translate(0, L / 2, 0); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize()); g.applyQuaternion(q); g.translate(a[0], a[1], a[2]); return g; };
    const tyre = z => { const g = new THREE.TorusGeometry(0.33, 0.028, 6, 20); g.rotateY(Math.PI / 2); g.translate(0, 0.35, z); return g; };
    return {
      body: merge([tube([0, 0.35, -0.53], [0, 0.78, -0.2]), tube([0, 0.78, -0.2], [0, 0.82, 0.38]), tube([0, 0.35, -0.53], [0, 0.4, -0.05]), tube([0, 0.4, -0.05], [0, 0.78, -0.2]), tube([0, 0.4, -0.05], [0, 0.82, 0.38]), tube([0, 0.35, 0.53], [0, 0.95, 0.42])]),
      trim: merge([box(0.14, 0.05, 0.24, 0, 0.83, -0.23), xcyl(0.015, 0.5, 0, 0.97, 0.42, 6)]),
      wheels: merge([tyre(0.53), tyre(-0.53)]), rims: merge([xcyl(0.03, 0.08, 0, 0.35, 0.53, 6), xcyl(0.03, 0.08, 0, 0.35, -0.53, 6)]), glass: null, front: null, rear: merge([box(0.06, 0.04, 0.02, 0, 0.6, -0.86)]) };
  }
  const W = T.wid, L = T.len / 2;
  const wheelsAt = (zf, zr, r = 0.34, w = 0.24) => [[-W / 2 + 0.1, zf], [W / 2 - 0.1, zf], [-W / 2 + 0.1, zr], [W / 2 - 0.1, zr]];
  let body, glass, trim = [], wl;
  if (type === 'sedan' || type === 'taxi') {
    body = [profile([[-L, 0.3], [L, 0.3], [L + 0.03, 0.62], [L - 0.15, 0.85], [0.95, 0.93], [-1.55, 0.96], [-L + 0.05, 0.92], [-L - 0.03, 0.62]], W)];
    glass = [profile([[0.95, 0.9], [0.32, 1.42], [-1.0, 1.44], [-1.68, 0.95]], W - 0.12, 0.04)];
    trim = [box(W * 0.9, 0.07, 0.08, 0, 1.45, -0.34), box(0.08, 0.5, 0.04, -W / 2 + 0.06, 1.17, -0.3), box(0.08, 0.5, 0.04, W / 2 - 0.06, 1.17, -0.3)];
    if (type === 'taxi') trim.push(box(0.55, 0.16, 0.22, 0, 1.55, -0.35));
    wl = wheelsAt(1.42, -1.38);
  } else if (type === 'hatch') {
    body = [profile([[-L, 0.32], [L, 0.32], [L + 0.02, 0.62], [L - 0.12, 0.86], [0.88, 0.93], [-L + 0.05, 0.96], [-L - 0.03, 0.62]], W)];
    glass = [profile([[0.88, 0.9], [0.22, 1.5], [-1.45, 1.52], [-L + 0.05, 0.95]], W - 0.12, 0.04)];
    trim = [box(W * 0.9, 0.06, 0.08, 0, 1.53, -0.6)];
    wl = wheelsAt(1.2, -1.2);
  } else if (type === 'van') {
    body = [profile([[-L, 0.35], [L, 0.35], [L + 0.02, 0.78], [L - 0.15, 1.08], [1.9, 1.2], [1.45, 2.28], [-L, 2.32]], W)];
    glass = [box(W + 0.02, 0.55, 3.6, 0, 1.75, -0.6), profile([[1.88, 1.25], [1.48, 2.1], [1.3, 2.1], [1.7, 1.25]], W - 0.14, 0.03)];
    trim = [box(W + 0.03, 0.12, T.len - 0.2, 0, 1.25, 0)];
    wl = wheelsAt(1.85, -1.75, 0.36);
  } else if (type === 'pickup') {
    body = [profile([[-L, 0.38], [L, 0.38], [L + 0.02, 0.72], [L - 0.15, 0.98], [1.35, 1.02], [-0.3, 1.02], [-0.3, 0.98], [-L, 0.98]], W)];
    glass = [profile([[1.35, 1.0], [0.85, 1.62], [-0.15, 1.64], [-0.25, 1.0]], W - 0.12, 0.04)];
    trim = [box(0.06, 0.4, 2.3, -W / 2 + 0.03, 1.18, -1.45), box(0.06, 0.4, 2.3, W / 2 - 0.03, 1.18, -1.45), box(W, 0.4, 0.06, 0, 1.18, -L + 0.03), box(W - 0.15, 0.05, 2.2, 0, 1.0, -1.45)];
    wl = wheelsAt(1.75, -1.65, 0.38);
  } else { // truck
    body = [box(W, 1.5, 1.9, 0, 1.25, L - 0.95), box(W + 0.1, 2.45, 4.9, 0, 1.95, -L + 2.45 + 0.05)];
    glass = [box(W - 0.2, 0.7, 0.05, 0, 1.9, L + 0.0), box(W + 0.02, 0.5, 0.9, 0, 1.75, L - 0.75)];
    trim = [box(W - 0.1, 0.35, 0.1, 0, 0.55, L), box(W, 0.18, T.len, 0, 0.42, 0)];
    wl = wheelsAt(2.4, -2.1, 0.45, 0.32);
  }
  const r = type === 'truck' ? 0.45 : type === 'pickup' ? 0.38 : type === 'van' ? 0.36 : 0.33, w = type === 'truck' ? 0.32 : 0.24;
  if (type !== 'truck') { body = body.map(g => sculpt(g, L)); glass = glass.map(g => g.type === 'BoxGeometry' ? g : sculpt(g, L)); }
  trim.push(box(W * 0.94, 0.16, 0.16, 0, 0.42, L), box(W * 0.94, 0.16, 0.16, 0, 0.42, -L)); // bumpers
  // details: side sills, door seams, mirrors, grille, wheel-arch shadows
  const mirY = type === 'van' ? 1.35 : type === 'pickup' ? 1.12 : 1.02, mirZ = type === 'van' ? 1.75 : type === 'pickup' ? 1.2 : type === 'hatch' ? 0.75 : 0.85;
  trim.push(box(0.03, 0.1, T.len * 0.55, -W / 2 + 0.01, 0.4, 0), box(0.03, 0.1, T.len * 0.55, W / 2 - 0.01, 0.4, 0));
  for (const sx of [-1, 1]) { trim.push(box(0.2, 0.12, 0.1, sx * (W / 2 + 0.07), mirY, mirZ), box(0.012, 0.5, 0.012, sx * (W / 2 - 0.005), 0.72, type === 'hatch' ? -0.15 : -0.05)); if (type !== 'truck') trim.push(box(0.04, 0.02, 0.14, sx * (W / 2 - 0.005), 0.78, 0.35), box(0.04, 0.02, 0.14, sx * (W / 2 - 0.005), 0.78, -0.75)); }
  trim.push(box(W * 0.5, 0.14, 0.03, 0, 0.62, L + 0.02));
  return {
    body: merge(body), glass: merge(glass), trim: merge(trim),
    wheels: merge(wl.map(([x, z]) => wheel(x, z, r, w))), rims: merge(wl.map(([x, z]) => rim(x, z, r, w))),
    front: merge([box(0.32, 0.12, 0.05, -W / 2 + 0.32, type === 'truck' ? 0.8 : 0.72, L + 0.02), box(0.32, 0.12, 0.05, W / 2 - 0.32, type === 'truck' ? 0.8 : 0.72, L + 0.02)]),
    plates: merge([box(0.52, 0.12, 0.02, 0, 0.42, L + 0.09), box(0.52, 0.12, 0.02, 0, 0.6, -L - 0.03)]),
    rear: merge([box(0.25, 0.14, 0.05, -W / 2 + 0.25, 0.82, -L - 0.02), box(0.25, 0.14, 0.05, W / 2 - 0.25, 0.82, -L - 0.02)]) };
}

const NB = ROADS.length;
const nodePos = (i, j) => ({ x: ROADS[i], z: ROADS[j] });
const _q = [];

export class Traffic {
  constructor(scene, city) {
    this.scene = scene; this.city = city; this.vehicles = []; this.rnd = mulberry32(31);
    this.geo = {}; for (const k of Object.keys(VTYPES)) this.geo[k] = vehicleGeometry(k);
    this.mat = {
      glass: new THREE.MeshPhysicalMaterial({ color: 0x0b1117, metalness: 0.1, roughness: 0.04, envMapIntensity: 2.2, clearcoat: 1 }),
      plate: new THREE.MeshStandardMaterial({ color: 0xf2c80f, roughness: 0.5 }),
      tire: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.85 }),
      rim: new THREE.MeshStandardMaterial({ color: 0xb8bcc0, metalness: 0.9, roughness: 0.3 }),
      trim: new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.55, metalness: 0.3 }),
      head: new THREE.MeshStandardMaterial({ color: 0xdddddd, emissive: 0xfff4d6, emissiveIntensity: 0.2 }),
      tail: new THREE.MeshStandardMaterial({ color: 0x661111, emissive: 0xff2010, emissiveIntensity: 0.3 }),
      barBlue: new THREE.MeshStandardMaterial({ color: 0x1030aa, emissive: 0x2050ff, emissiveIntensity: 0 }),
      barRed: new THREE.MeshStandardMaterial({ color: 0xaa1010, emissive: 0xff2020, emissiveIntensity: 0 }),
      taxiSign: new THREE.MeshStandardMaterial({ map: makeTextTexture('מונית', { w: 256, h: 64, bg: '#f2c400', fg: '#111', font: 'bold 40px' }), emissive: 0xffffff, emissiveIntensity: 0.15 }),
      truckSide: new THREE.MeshStandardMaterial({ map: makeTextTexture('הובלות וחלוקה · מאפיית השכונה', { w: 1024, h: 256, bg: '#eae6dc', fg: '#7a2a1a', font: 'bold 70px' }), roughness: 0.6 }),
    };
    const busTex = makeBusSide(Math.floor(this.rnd() * 90) + 1); const jeepTex = makeJeepSide();
    this.mat.bus = [new THREE.MeshStandardMaterial({ map: busTex, roughness: 0.4, metalness: 0.3 }), new THREE.MeshStandardMaterial({ color: 0xe9ece8, roughness: 0.4, metalness: 0.3 })];
    this.mat.jeepSide = new THREE.MeshStandardMaterial({ map: jeepTex, roughness: 0.6, metalness: 0.2 });
    this.mat.jeep = new THREE.MeshStandardMaterial({ color: 0x58603f, roughness: 0.6, metalness: 0.2 });
    this.paints = {};
    this.busDecal = new THREE.PlaneGeometry(11.2, 2.8); this.jeepDecal = new THREE.PlaneGeometry(4.4, 2.0); this.truckDecal = new THREE.PlaneGeometry(4.6, 1.6);
    this.signGeo = new THREE.PlaneGeometry(0.5, 0.14);
    this.onSpawnOpen = null; // (vehicle) => rider agent
  }

  paint(color) { return this.paints[color] || (this.paints[color] = new THREE.MeshPhysicalMaterial({ color, metalness: 0.45, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.1 })); }

  makeMesh(type, color) {
    const G = this.geo[type]; const g = new THREE.Group();
    const paint = type === 'jeep' ? this.mat.jeep : type === 'bus' ? this.mat.bus[1] : this.paint(color);
    const parts = [[G.body, paint], [G.glass, this.mat.glass], [G.trim, type === 'taxi' ? null : this.mat.trim], [G.wheels, this.mat.tire], [G.rims, this.mat.rim], [G.front, this.mat.head], [G.rear, this.mat.tail], [G.plates, this.mat.plate]];
    if (type === 'jeep') parts.push([G.bar, this.mat.barBlue], [G.bar2, this.mat.barRed]);
    for (const [geo, m] of parts) { if (!geo) continue; const mesh = new THREE.Mesh(geo, m || this.mat.trim); mesh.castShadow = type !== 'bicycle'; mesh.receiveShadow = true; g.add(mesh); }
    if (type === 'bus') for (const s of [-1, 1]) { const d = new THREE.Mesh(this.busDecal, this.mat.bus[0]); d.position.set(s * 1.26, 1.75, 0); d.rotation.y = s * Math.PI / 2; g.add(d); }
    if (type === 'jeep') for (const s of [-1, 1]) { const d = new THREE.Mesh(this.jeepDecal, this.mat.jeepSide); d.position.set(s * 0.985, 1.2, 0.2); d.rotation.y = s * Math.PI / 2; d.scale.y = 0.8; g.add(d); }
    if (type === 'truck') for (const s of [-1, 1]) { const d = new THREE.Mesh(this.truckDecal, this.mat.truckSide); d.position.set(s * 1.21, 2.1, -1.0); d.rotation.y = s * Math.PI / 2; g.add(d); }
    if (type === 'taxi') for (const s of [-1, 1]) { const d = new THREE.Mesh(this.signGeo, this.mat.taxiSign); d.position.set(0, 1.55, -0.35 + s * 0.112); d.rotation.y = s > 0 ? 0 : Math.PI; g.add(d); }
    this.scene.add(g); return g;
  }

  pickCiv() { let t = 0; for (const [, w] of CIV_WEIGHTS) t += w; let r = this.rnd() * t; for (const [k, w] of CIV_WEIGHTS) { r -= w; if (r <= 0) return k; } return 'sedan'; }

  spawn(type = 'car', opts = {}) {
    const r = this.rnd; if (type === 'car') type = opts.civType || this.pickCiv();
    const T = VTYPES[type];
    const cols = type === 'taxi' ? [0xf2f2ee] : type === 'truck' ? [0xeeeeea, 0xd8dde2] : [0xd8d8d8, 0x202020, 0x8a1c1c, 0x1c3a6a, 0xc0c0c0, 0x2f4f3f, 0xe8e2d0, 0x5a5a60, 0x9a7a40, 0x1d4f5a, 0x6a1a3a];
    const v = { type, T, name: T.name, mesh: this.makeMesh(type, opts.color ?? cols[Math.floor(r() * cols.length)]), speed: 0, maxSpeed: T.ai[0] + r() * (T.ai[1] - T.ai[0]),
      pts: [], pos: new THREE.Vector3(), yaw: 0, blockedT: 0, honkT: 0, from: null, to: null, len: T.len, wid: T.wid, chase: null, stopped: false, parked: !!opts.parked, sirens: false, stopFor: 0,
      vel: new THREE.Vector2(), steer: 0, rpm: 0, hasDriver: !opts.parked, wheelSpin: 0, damage: 0 };
    if (opts.parked) { v.pos.set(opts.x, 0, opts.z); v.yaw = opts.ry || 0; v.speed = 0; }
    else {
      const i = opts.i ?? Math.floor(r() * NB), j = opts.j ?? Math.floor(r() * NB);
      const nb = this.neighbors(i, j); const [ni2, nj2] = nb[Math.floor(r() * nb.length)];
      v.from = [i, j]; v.to = [ni2, nj2]; this.planSegment(v, true);
      v.pos.set(v.pts[0].x, 0, v.pts[0].z); v.yaw = Math.atan2(v.pts[1].x - v.pts[0].x, v.pts[1].z - v.pts[0].z);
    }
    v.mesh.position.copy(v.pos); v.mesh.rotation.y = v.yaw;
    this.vehicles.push(v);
    if (T.open && !opts.parked && this.onSpawnOpen) v.rider = this.onSpawnOpen(v);
    return v;
  }
  remove(v) { this.scene.remove(v.mesh); const i = this.vehicles.indexOf(v); if (i >= 0) this.vehicles.splice(i, 1); if (v.rider) this.onRemoveRider?.(v.rider); }

  // parked cars along curbs, away from intersections
  spawnParked(n) {
    const r = this.rnd; let made = 0;
    for (let k = 0; k < n * 6 && made < n; k++) {
      const horiz = r() < 0.5; const road = ROADS[1 + Math.floor(r() * (NB - 2))]; const along = -270 + r() * 540;
      const nearest = ROADS.reduce((b, x) => Math.abs(x - along) < Math.abs(b - along) ? x : b, ROADS[0]); if (Math.abs(nearest - along) < 16) continue;
      const side = r() < 0.5 ? 1 : -1; const off = side * (RH - 0.95);
      const x = horiz ? along : road + off, z = horiz ? road + off : along;
      const type = ['sedan', 'sedan', 'hatch', 'hatch', 'taxi', 'van', 'pickup', 'scooter', 'bicycle'][Math.floor(r() * 9)];
      // facing the traffic direction of that side (right-hand traffic)
      const ry = horiz ? (side > 0 ? -Math.PI / 2 : Math.PI / 2) : (side > 0 ? 0 : Math.PI);
      if (this.vehicles.some(v => Math.hypot(v.pos.x - x, v.pos.z - z) < 7)) continue;
      const v = this.spawn(type, { parked: true, x, z, ry }); v.curb = true; made++;
    }
  }

  neighbors(i, j) { const out = []; if (i > 0) out.push([i - 1, j]); if (i < NB - 1) out.push([i + 1, j]); if (j > 0) out.push([i, j - 1]); if (j < NB - 1) out.push([i, j + 1]); return out; }

  // append lane points from `from` to `to`, then a turn into next segment
  planSegment(v, first = false) {
    const A = nodePos(...v.from), B = nodePos(...v.to);
    const dx = Math.sign(B.x - A.x), dz = Math.sign(B.z - A.z); const rx = -dz, rz = dx; // right side
    const s = { x: A.x + dx * (RH + 1) + rx * LANE, z: A.z + dz * (RH + 1) + rz * LANE }, e = { x: B.x - dx * (RH + 1) + rx * LANE, z: B.z - dz * (RH + 1) + rz * LANE };
    if (first) v.pts.push(s);
    const L = Math.hypot(e.x - s.x, e.z - s.z); const n = Math.max(1, Math.floor(L / 20));
    for (let k = 1; k <= n; k++) v.pts.push({ x: s.x + (e.x - s.x) * k / n, z: s.z + (e.z - s.z) * k / n });
    let nb = this.neighbors(...v.to).filter(([a, b]) => !(a === v.from[0] && b === v.from[1]));
    if (!nb.length) nb = [v.from];
    let next;
    if (v.chase) next = nb.reduce((best, c) => { const p = nodePos(...c); const d = Math.hypot(p.x - v.chase.x, p.z - v.chase.z); return !best || d < best[1] ? [c, d] : best; }, null)[0];
    else next = nb[Math.floor(this.rnd() * nb.length)];
    const C = nodePos(...next); const ex = Math.sign(C.x - B.x), ez = Math.sign(C.z - B.z); const r2x = -ez, r2z = ex;
    const s2 = { x: B.x + ex * (RH + 1) + r2x * LANE, z: B.z + ez * (RH + 1) + r2z * LANE };
    const straight = ex === dx && ez === dz; const uturn = ex === -dx && ez === -dz;
    let ctrl;
    if (straight) ctrl = { x: (e.x + s2.x) / 2, z: (e.z + s2.z) / 2 };
    else if (uturn) ctrl = { x: B.x, z: B.z };
    else ctrl = dz === 0 ? { x: s2.x, z: e.z } : { x: e.x, z: s2.z };
    for (let k = 1; k <= 4; k++) { const t = k / 4, u = 1 - t; v.pts.push({ x: u * u * e.x + 2 * u * t * ctrl.x + t * t * s2.x, z: u * u * e.z + 2 * u * t * ctrl.z + t * t * s2.z, turn: !straight }); }
    v.from = v.to; v.to = next;
  }
  // re-join the road network from an arbitrary position (after the player leaves a car or a jeep stops pursuing)
  rejoin(v) {
    let best = null, bd = 1e9; for (let i = 0; i < NB; i++) for (let j = 0; j < NB; j++) { const d = Math.hypot(ROADS[i] - v.pos.x, ROADS[j] - v.pos.z); if (d < bd) { bd = d; best = [i, j]; } }
    const nb = this.neighbors(...best); v.from = best; v.to = nb[Math.floor(this.rnd() * nb.length)]; v.pts = []; this.planSegment(v, true);
  }

  // circles approximating the footprint
  circles(v, out) {
    out.length = 0; const n = Math.max(1, Math.round(v.len / Math.max(1.2, v.wid))); const r = Math.max(0.35, v.wid / 2); const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    for (let i = 0; i < n; i++) { const a = n === 1 ? 0 : -v.len / 2 + r + (v.len - 2 * r) * i / (n - 1); out.push({ x: v.pos.x + fx * a, z: v.pos.z + fz * a, r }); }
    return out;
  }
  // push vehicle out of static colliders; returns impact normal speed (0 if none)
  collideStatic(v) {
    const cs = this.circles(v, this._c || (this._c = [])); let impact = 0; let px = 0, pz = 0;
    for (const c of cs) {
      const list = this.city.query(c.x, c.z, c.r + 0.5, _q);
      for (const b of list) {
        if (b.maxY < 0.55 || b.minY > 1.4) continue;
        const cx = clamp(c.x, b.minX, b.maxX), cz = clamp(c.z, b.minZ, b.maxZ); let dx = c.x - cx, dz = c.z - cz; const d2 = dx * dx + dz * dz;
        if (d2 < c.r * c.r) {
          let d = Math.sqrt(d2);
          if (d < 1e-4) { const ox = Math.min(c.x - b.minX, b.maxX - c.x), oz = Math.min(c.z - b.minZ, b.maxZ - c.z); if (ox < oz) { dx = c.x - b.minX < b.maxX - c.x ? -1 : 1; dz = 0; d = ox + c.r; } else { dz = c.z - b.minZ < b.maxZ - c.z ? -1 : 1; dx = 0; d = oz + c.r; } const pen = d; px += dx * pen; pz += dz * pen; }
          else { const pen = c.r - d; px += dx / d * pen; pz += dz / d * pen; }
        }
      }
    }
    const pl = Math.hypot(px, pz);
    if (pl > 0) {
      v.pos.x += px; v.pos.z += pz; const nx = px / pl, nz = pz / pl;
      const vn = v.vel.x * nx + v.vel.y * nz; if (vn < 0) { v.vel.x -= vn * 1.25 * nx; v.vel.y -= vn * 1.25 * nz; impact = -vn; }
    }
    // keep inside the city
    v.pos.x = clamp(v.pos.x, -316, 316); v.pos.z = clamp(v.pos.z, -316, 316);
    return impact;
  }
  // vehicle vs vehicle (circle sets). Moves `v` (and lighter others a bit). returns [impact, other]
  collideVehicles(v) {
    const mine = this.circles(v, this._c1 || (this._c1 = [])); let impact = 0, hit = null;
    for (const o of this.vehicles) {
      if (o === v || Math.abs(o.pos.x - v.pos.x) > 14 || Math.abs(o.pos.z - v.pos.z) > 14) continue;
      const theirs = this.circles(o, this._c2 || (this._c2 = []));
      for (const a of mine) for (const b of theirs) {
        const dx = a.x - b.x, dz = a.z - b.z; const rr = a.r + b.r; const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && d2 > 1e-6) {
          const d = Math.sqrt(d2); const pen = rr - d; const nx = dx / d, nz = dz / d;
          const heavy = o.type === 'bus' || o.type === 'truck'; const share = o.parked || heavy ? 0.85 : 0.6;
          v.pos.x += nx * pen * share; v.pos.z += nz * pen * share; o.pos.x -= nx * pen * (1 - share); o.pos.z -= nz * pen * (1 - share);
          const vn = v.vel.x * nx + v.vel.y * nz; if (vn < 0) { v.vel.x -= vn * 1.2 * nx; v.vel.y -= vn * 1.2 * nz; impact = Math.max(impact, -vn); hit = o; }
          o.mesh.position.copy(o.pos);
        }
      }
    }
    return [impact, hit];
  }

  update(dt, ctx) {
    const { player, isBlockedAt, night } = ctx; const pv = player?.vehicle || null;
    for (const v of this.vehicles) {
      if (v === pv) continue;
      if (v.parked || v.scripted || v.abandoned || v.deployed) { v.mesh.position.copy(v.pos); v.mesh.rotation.y = v.yaw; this.placeRider(v); continue; }
      if (v.pursuit) { this.updatePursuit(v, dt, ctx); this.placeRider(v); continue; }
      if (v.halt > 0) { v.halt -= dt; v.speed = 0; v.vel.set(0, 0); v.stopFor = 1; v.mesh.position.copy(v.pos); v.mesh.rotation.y = v.yaw; if (v.halt <= 0) this.rejoin(v); continue; }
      if (v.pts.length < 6) this.planSegment(v);
      const tgt = v.pts[0]; const dx = tgt.x - v.pos.x, dz = tgt.z - v.pos.z; const d = Math.hypot(dx, dz);
      if (d < 1.2) { v.pts.shift(); continue; }
      if (d > 60) { this.rejoin(v); continue; }
      const desiredYaw = Math.atan2(dx, dz);
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); const look = 3 + v.speed * 0.9 + v.len / 2;
      let block = 0;
      const ahead = (x, z, w) => { const rx = x - v.pos.x, rz = z - v.pos.z; const along = rx * fx + rz * fz; const side = Math.abs(rx * fz - rz * fx); return along > 0 && along < look && side < v.wid / 2 + w; };
      if (player && !pv && player.pos.y < 1 && ahead(player.pos.x, player.pos.z, 0.6)) block = 2;
      for (const o of this.vehicles) { if (o === v) continue; if (Math.abs(o.pos.x - v.pos.x) > 30 || Math.abs(o.pos.z - v.pos.z) > 30) continue; if (ahead(o.pos.x, o.pos.z, Math.max(0.3, o.wid / 2 - 0.25))) { const rel = Math.cos(o.yaw - v.yaw); if (rel > -0.2 || Math.hypot(o.pos.x - v.pos.x, o.pos.z - v.pos.z) < 7) { block = Math.max(block, o === pv ? 2 : 1); } } }
      if (isBlockedAt && isBlockedAt(v, ahead)) block = 3;
      v.stopFor = block;
      const target = block ? 0 : (tgt.turn ? Math.min(v.maxSpeed, 5) : v.maxSpeed) * (v.chase ? 1.25 : 1);
      v.speed = damp(v.speed, target, block ? 6 : 1.2, dt);
      if (block >= 2) { v.blockedT += dt; if (v.blockedT > 1.6 && v.honkT <= 0) { v.honkT = 3 + Math.random() * 3; ctx.onHonk?.(v); } } else v.blockedT = 0;
      v.honkT -= dt;
      v.yaw = dampAngle(v.yaw, desiredYaw, 3 + v.speed * 0.3, dt);
      v.pos.x += Math.sin(v.yaw) * v.speed * dt; v.pos.z += Math.cos(v.yaw) * v.speed * dt;
      v.vel.set(Math.sin(v.yaw) * v.speed, Math.cos(v.yaw) * v.speed);
      v.mesh.position.copy(v.pos); v.mesh.rotation.y = v.yaw;
      this.placeRider(v);
    }
    this.mat.head.emissiveIntensity = 0.2 + night * 3; this.mat.tail.emissiveIntensity = 0.3 + night * 2; this.mat.taxiSign.emissiveIntensity = 0.15 + night * 1.2;
  }

  // jeeps chasing the player's vehicle directly (off the lane graph)
  updatePursuit(v, dt, ctx) {
    const t = v.ptarget || ctx.pursuitTarget; if (!t) { v.pursuit = false; this.rejoin(v); return; }
    const dx = t.x - v.pos.x, dz = t.z - v.pos.z; const d = Math.hypot(dx, dz);
    // aim slightly ahead of the target
    const lead = Math.min(1.2, d / 25); const ax = t.x + (t.vx || 0) * lead - v.pos.x, az = t.z + (t.vz || 0) * lead - v.pos.z;
    const want = Math.atan2(ax, az); const diff = Math.atan2(Math.sin(want - v.yaw), Math.cos(want - v.yaw));
    const blocked = isFinite(v.surroundedSlow) ? v.surroundedSlow : 1;
    const targetSpeed = (d < 5 ? Math.max(0, d - 2.5) * 2 : v.ptarget ? Math.min(v.T.max * 0.6, 3 + d * 0.5) : v.T.max * 0.86) * (Math.abs(diff) > 1.2 ? 0.45 : 1) * blocked;
    const fs = v.vel.x * Math.sin(v.yaw) + v.vel.y * Math.cos(v.yaw);
    const ns = damp(fs, targetSpeed, fs < targetSpeed ? 0.9 : 2.5, dt);
    v.yaw += clamp(diff, -1, 1) * Math.min(2.6, 0.5 + Math.abs(ns) * 0.22) * dt;
    v.vel.set(Math.sin(v.yaw) * ns, Math.cos(v.yaw) * ns);
    v.pos.x += v.vel.x * dt; v.pos.z += v.vel.y * dt; v.speed = Math.abs(ns);
    this.collideStatic(v); const [imp] = this.collideVehicles(v); if (imp > 4) ctx.onCrash?.(v, imp);
    v.mesh.position.copy(v.pos); v.mesh.rotation.y = v.yaw;
  }

  placeRider(v) {
    const a = v.rider; if (!a) return; const s = v.T.seat; const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    a.x = v.pos.x + fx * s.z; a.z = v.pos.z + fz * s.z; a.y = v.pos.y; a.yaw = v.yaw; a.anim.ride = 1; a.anim.seatY = s.y; a.anim.pedal = v.T.pedal ? 1 : 0; a.anim.phase += v.speed * 0.016 * 2.2;
  }

  // light bar flashing (jeeps)
  flash(time, on) {
    const a = on ? (Math.sin(time * 18) > 0 ? 6 : 0) : 0, b = on ? (Math.sin(time * 18) <= 0 ? 6 : 0) : 0;
    this.mat.barBlue.emissiveIntensity = a; this.mat.barRed.emissiveIntensity = b;
  }

  nearestEnterable(p, maxD = 3.2) {
    let best = null, bd = maxD;
    for (const v of this.vehicles) {
      if ((v.type === 'bus' && !v.parked) || v.noEnter || v.scripted) continue;
      const dx = p.x - v.pos.x, dz = p.z - v.pos.z; if (Math.abs(dx) > 9 || Math.abs(dz) > 9) continue;
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); const a = clamp(dx * fx + dz * fz, -v.len / 2, v.len / 2);
      const d = Math.hypot(dx - fx * a, dz - fz * a) - v.wid / 2; if (d < bd && v.speed < 6) { bd = d; best = v; }
    }
    return best;
  }

  // vehicle footprint for collisions with player/agents
  pushOut(p, r = 0.35) {
    for (const v of this.vehicles) {
      const dx = p.x - v.pos.x, dz = p.z - v.pos.z; if (dx * dx + dz * dz > 60) continue;
      if (v.T.open) continue;
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); let a = dx * fx + dz * fz, s = dx * fz - dz * fx;
      const hl = v.len / 2 + r, hw = v.wid / 2 + r; if (Math.abs(a) < hl && Math.abs(s) < hw && (p.y ?? 0) < 2.2) {
        const pa = hl - Math.abs(a), ps = hw - Math.abs(s);
        if (pa < ps) a = Math.sign(a) * hl; else s = Math.sign(s) * hw;
        p.x = v.pos.x + a * fx + s * fz; p.z = v.pos.z + a * fz - s * fx;
      }
    }
  }
}
