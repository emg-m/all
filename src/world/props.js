// Prop geometries (merged primitives) and their materials
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvas, toTex, makeRust, makeGlow, makePosterAtlas, makeWall } from '../engine/textures.js';
import { atlasMaterial } from './builder.js';
import { mulberry32 } from '../engine/util.js';

const B = (w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))); g.translate(x, y, z); return g; };
const C = (rt, rb, h, x = 0, y = 0, z = 0, seg = 10, rx = 0, rz = 0) => { const g = new THREE.CylinderGeometry(rt, rb, h, seg); if (rx || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz))); g.translate(x, y, z); return g; };
const merge = arr => { const g = mergeGeometries(arr.map(a => a.index ? a.toNonIndexed() : a)); g.computeBoundingSphere(); return g; };

let _leaf = {};
function leafTex(dense = false) {
  if (_leaf[dense]) return _leaf[dense];
  const S = 256, c = canvas(S, S), x = c.getContext('2d'); const r = mulberry32(dense ? 9 : 7);
  if (dense) { x.fillStyle = '#5b6f4e'; x.fillRect(0, 0, S, S); }
  // bark stripe at (0,0) used by branches
  x.fillStyle = '#4a3a2a'; x.fillRect(0, 0, 12, 12);
  const n = dense ? 2600 : 1500;
  for (let i = 0; i < n; i++) {
    let px, py; if (dense) { px = r() * S; py = r() * S; } else { const a = r() * 6.28, d = Math.sqrt(r()) * S * 0.47; px = S / 2 + Math.cos(a) * d; py = S / 2 + Math.sin(a) * d; }
    if (!dense && px < 16 && py < 16) continue;
    const l = 55 + r() * 70; x.fillStyle = `rgb(${l * 0.82 | 0},${l * 1.15 | 0},${l * 0.62 | 0})`;
    x.save(); x.translate(px, py); x.rotate(r() * 6.28); x.beginPath(); x.ellipse(0, 0, 2 + r() * 3.5, 1.1 + r() * 1.6, 0, 0, 6.28); x.fill(); x.restore();
  }
  const t = toTex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; if (dense) t.wrapS = t.wrapT = THREE.RepeatWrapping; return (_leaf[dense] = t);
}

export function buildPropLibrary() {
  const L = {};
  // --- geometries ---
  L.lampPole = merge([C(0.07, 0.11, 6, 0, 3, 0, 8), C(0.05, 0.05, 1.6, 0.0, 5.95, 0.75, 6, Math.PI / 2), B(0.5, 0.12, 0.28, 0, 5.9, 1.5)]);
  L.lampHead = B(0.42, 0.04, 0.22, 0, 5.83, 1.5);
  L.trunk = merge([C(0.14, 0.22, 3.2, 0, 1.6, 0, 7)]);
  // realistic canopy: inner shaded core + many alpha-tested leaf cards with normals bent outward (soft foliage lighting)
  L.canopy = (() => {
    const rnd = mulberry32(3); const parts = [];
    const core = new THREE.IcosahedronGeometry(1.55, 1); const ca = core.attributes.position;
    for (let i = 0; i < ca.count; i++) { const k = 0.85 + rnd() * 0.25; ca.setXYZ(i, ca.getX(i) * k, ca.getY(i) * k * 0.8, ca.getZ(i) * k); }
    core.computeVertexNormals(); core.translate(0, 4.2, 0);
    // map the core onto the dense centre of the leaf texture
    const cuv = new Float32Array(ca.count * 2); for (let i = 0; i < ca.count; i++) { cuv[i * 2] = 0.45 + rnd() * 0.1; cuv[i * 2 + 1] = 0.45 + rnd() * 0.1; } core.setAttribute('uv', new THREE.BufferAttribute(cuv, 2));
    parts.push(core);
    const N = 46;
    for (let i = 0; i < N; i++) {
      const y = 1 - (i + 0.5) / N * 1.7; const rr = Math.sqrt(Math.max(0, 1 - y * y)); const th = i * 2.39996;
      const dir = new THREE.Vector3(Math.cos(th) * rr, y * 0.8, Math.sin(th) * rr).normalize();
      const sz = 1.5 + rnd() * 0.9; const q = new THREE.PlaneGeometry(sz, sz);
      const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), dir.clone().add(new THREE.Vector3((rnd() - 0.5) * 0.8, (rnd() - 0.2) * 0.8, (rnd() - 0.5) * 0.8)), new THREE.Vector3(0, 1, 0));
      q.applyMatrix4(new THREE.Matrix4().makeRotationZ(rnd() * 6.28)); q.applyMatrix4(m);
      const c = dir.clone().multiplyScalar(1.75 + rnd() * 0.45); q.translate(c.x, 4.2 + c.y * 0.85, c.z);
      // outward normals from canopy centre
      const pa = q.attributes.position, na = q.attributes.normal; for (let k = 0; k < pa.count; k++) { const v = new THREE.Vector3(pa.getX(k), pa.getY(k) - 4.2, pa.getZ(k)).normalize(); na.setXYZ(k, v.x, v.y, v.z); }
      parts.push(q);
    }
    // a few branches reaching into the crown
    for (let b = 0; b < 4; b++) { const a = b * 1.6 + 0.4; const g = new THREE.CylinderGeometry(0.04, 0.09, 1.9, 5); g.translate(0, 0.95, 0); g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.cos(a) * 0.75, 0, Math.sin(a) * 0.75))); g.translate(0, 2.7, 0);
      const ua = new Float32Array(g.attributes.position.count * 2).fill(0.02); g.setAttribute('uv', new THREE.BufferAttribute(ua, 2)); parts.push(g); }
    return merge(parts);
  })();
  L.cypress = (() => { const g = new THREE.ConeGeometry(1.0, 7, 14, 10); const pa = g.attributes.position, uv = g.attributes.uv; const rn = mulberry32(5);
    for (let i = 0; i < pa.count; i++) { const y = pa.getY(i); const bulge = 1 + Math.sin((y + 3.5) / 7 * Math.PI) * 0.35; const k = (0.85 + rn() * 0.3) * bulge; pa.setX(i, pa.getX(i) * k); pa.setZ(i, pa.getZ(i) * k); uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 5); }
    g.computeVertexNormals(); g.translate(0, 4.5, 0); return g; })();
  L.carBody = merge([B(1.8, 0.62, 4.2, 0, 0.55, 0), B(1.7, 0.18, 1.0, 0, 0.95, 1.55), B(1.7, 0.18, 0.8, 0, 0.95, -1.65)]);
  L.carCabin = merge([B(1.6, 0.55, 2.1, 0, 1.13, -0.15)]);
  L.wheels = merge([[-0.82, 1.35], [0.82, 1.35], [-0.82, -1.35], [0.82, -1.35]].map(([x, z]) => C(0.33, 0.33, 0.24, x, 0.33, z, 12, 0, Math.PI / 2)));
  L.dumpster = merge([B(1.9, 1.15, 1.15, 0, 0.75, 0), B(2.0, 0.08, 1.25, 0, 1.36, 0, -0.12, 0, 0), ...[[-0.8, -0.45], [0.8, -0.45], [-0.8, 0.45], [0.8, 0.45]].map(([x, z]) => C(0.08, 0.08, 0.18, x, 0.09, z, 6))]);
  L.bench = merge([B(1.8, 0.06, 0.45, 0, 0.45, 0), B(1.8, 0.4, 0.05, 0, 0.7, -0.22, 0.15), B(0.06, 0.45, 0.4, -0.8, 0.22, 0), B(0.06, 0.45, 0.4, 0.8, 0.22, 0)]);
  L.stallTable = merge([B(2.6, 0.08, 1.3, 0, 0.9, 0), ...[[-1.2, -0.55], [1.2, -0.55], [-1.2, 0.55], [1.2, 0.55]].map(([x, z]) => B(0.06, 0.9, 0.06, x, 0.45, z)), ...[[-1.25, -0.6], [1.25, -0.6], [-1.25, 0.6], [1.25, 0.6]].map(([x, z]) => B(0.05, 2.4, 0.05, x, 1.2, z))]);
  L.stallCanopy = (() => { const g = new THREE.PlaneGeometry(2.9, 1.8, 1, 1); g.rotateX(-Math.PI / 2 + 0.18); g.translate(0, 2.45, 0); return g; })();
  L.produce = merge([B(0.5, 0.18, 0.38, -0.8, 1.03, -0.2), B(0.5, 0.18, 0.38, -0.2, 1.03, -0.2), B(0.5, 0.18, 0.38, 0.4, 1.03, -0.2), B(0.5, 0.18, 0.38, 1.0, 1.03, -0.2), B(0.5, 0.2, 0.38, -0.5, 1.04, 0.25), B(0.5, 0.2, 0.38, 0.6, 1.04, 0.25)]);
  L.balconySlab = merge([B(2.8, 0.16, 1.3, 0, 0, 0.65)]);
  L.railing = merge([B(2.8, 1.0, 0.03, 0, 0.58, 1.28), B(0.03, 1.0, 1.25, -1.39, 0.58, 0.65), B(0.03, 1.0, 1.25, 1.39, 0.58, 0.65)]);
  L.laundry = (() => { const g = new THREE.PlaneGeometry(2.6, 0.7); g.translate(0, -0.35, 0); return g; })();
  L.heaterTank = C(0.3, 0.3, 1.5, 0, 1.0, 0, 10, 0, Math.PI / 2);
  L.heaterPanel = merge([B(1.0, 0.05, 1.8, 0, 0.75, 0.9, 0.6), B(0.04, 0.8, 0.04, -0.45, 0.4, 1.5), B(0.04, 0.8, 0.04, 0.45, 0.4, 1.5)]);
  L.ac = merge([B(0.8, 0.55, 0.3, 0, 0, 0.15)]);
  // one metre of ladder (stacked per instance)
  L.ladder = merge([B(0.06, 1, 0.06, -0.25, 0.5, 0), B(0.06, 1, 0.06, 0.25, 0.5, 0), B(0.5, 0.035, 0.035, 0, 0.17, 0), B(0.5, 0.035, 0.035, 0, 0.5, 0), B(0.5, 0.035, 0.035, 0, 0.83, 0)]);
  L.awning = (() => { const g = new THREE.PlaneGeometry(1, 1.4); g.rotateX(-Math.PI / 2 + 0.35); g.translate(0, 0, 0.65); return g; })();
  L.roofHut = B(2.6, 2.6, 2.6, 0, 1.3, 0);
  L.antenna = merge([C(0.03, 0.03, 2.5, 0, 1.25, 0, 5), B(1.2, 0.03, 0.03, 0, 2.2, 0), B(0.8, 0.03, 0.03, 0, 1.8, 0)]);
  L.door = merge([B(1.4, 2.4, 0.12, 0, 1.2, 0.02), B(1.7, 0.15, 0.25, 0, 2.5, 0.08)]);
  L.poster = (() => { const g = new THREE.PlaneGeometry(0.9, 0.9); g.translate(0, 0, 0.02); return g; })();
  L.jersey = merge([B(0.6, 0.35, 3, 0, 0.175, 0), B(0.3, 0.55, 3, 0, 0.62, 0)]);
  L.fence = (() => { const g = new THREE.PlaneGeometry(1, 1); g.translate(0, 0.5, 0); return g; })();
  L.fencePost = C(0.05, 0.05, 1, 0, 0.5, 0, 6);
  L.lightPool = (() => { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); return g; })();
  L.planter = merge([B(1.2, 0.5, 1.2, 0, 0.25, 0)]);
  L.bollard = C(0.12, 0.14, 0.9, 0, 0.45, 0, 8);
  L.pipe = C(0.05, 0.05, 1, 0, 0.5, 0, 6);
  L.crate = B(0.6, 0.4, 0.4, 0, 0.2, 0);
  L.bulb = new THREE.SphereGeometry(0.07, 6, 4);
  L.slide = merge([B(0.5, 0.05, 3, 0, 1, 0, -0.55), B(0.6, 2, 0.6, 0, 1, -1.6), B(1.2, 1.4, 0.06, 1.5, 1.1, 0), B(0.04, 2.2, 0.04, 1, 1.1, 0), B(0.04, 2.2, 0.04, 2, 1.1, 0)]);

  // --- materials ---
  const rust = makeRust(12);
  L.mat = {
    metalDark: new THREE.MeshStandardMaterial({ color: 0x3a3d40, metalness: 0.7, roughness: 0.45 }),
    metalLight: new THREE.MeshStandardMaterial({ color: 0xb8bcbf, metalness: 0.8, roughness: 0.35 }),
    lampHead: new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffd08a, emissiveIntensity: 0 }),
    trunk: new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.95 }),
    canopy: new THREE.MeshStandardMaterial({ color: 0x4f7a3a, roughness: 0.85, map: leafTex(), alphaTest: 0.45, side: THREE.DoubleSide, envMapIntensity: 0.4 }),
    cypress: new THREE.MeshStandardMaterial({ color: 0x9aae8c, roughness: 0.95, map: leafTex(true), envMapIntensity: 0.15 }),
    carPaint: new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.55, roughness: 0.32 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x1b2229, metalness: 0.9, roughness: 0.08 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 }),
    dumpster: new THREE.MeshStandardMaterial({ map: rust.map, normalMap: rust.normalMap, color: 0x8fa58f, roughness: 0.75, metalness: 0.35 }),
    rust: new THREE.MeshStandardMaterial({ map: rust.map, normalMap: rust.normalMap, roughness: 0.8, metalness: 0.4 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x7a5a3c, roughness: 0.85 }),
    canvas: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide }),
    produce: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }),
    concrete: new THREE.MeshStandardMaterial({ color: 0xb9b4aa, roughness: 0.9 }),
    railing: new THREE.MeshStandardMaterial({ color: 0x2d2f31, metalness: 0.6, roughness: 0.5, transparent: false, alphaTest: 0.5, side: THREE.DoubleSide }),
    laundry: new THREE.MeshStandardMaterial({ roughness: 0.95, alphaTest: 0.5, side: THREE.DoubleSide }),
    white: new THREE.MeshStandardMaterial({ color: 0xe8e8e4, roughness: 0.4, metalness: 0.2 }),
    panel: new THREE.MeshStandardMaterial({ color: 0x1a2a4a, roughness: 0.15, metalness: 0.8 }),
    door: new THREE.MeshStandardMaterial({ color: 0x5a3e2b, roughness: 0.7 }),
    poster: atlasMaterial(new THREE.MeshStandardMaterial({ map: makePosterAtlas(), roughness: 0.95 })),
    jersey: new THREE.MeshStandardMaterial({ color: 0xd0cbc0, roughness: 0.95 }),
    fence: new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.6, alphaTest: 0.45, side: THREE.DoubleSide }),
    lightPool: new THREE.MeshBasicMaterial({ map: makeGlow('rgba(255,200,130,1)'), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, fog: true }),
    bulb: new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xffe2a0, emissiveIntensity: 0 }),
    plastic: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }),
    stoneWall: new THREE.MeshStandardMaterial({ ...makeWall('stone', 91), roughness: 0.9 }),
  };
  L.mat.railing.map = railingTex(); L.mat.laundry.map = laundryTex(); L.mat.fence.map = fenceTex();
  return L;
}

function railingTex() {
  const c = canvas(128, 64); const x = c.getContext('2d'); x.clearRect(0, 0, 128, 64);
  x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 5); x.fillRect(0, 58, 128, 6);
  for (let i = 0; i < 128; i += 10) x.fillRect(i, 0, 3, 64);
  const t = toTex(c); t.repeat.set(3, 1); return t;
}
function laundryTex() {
  const c = canvas(512, 128); const x = c.getContext('2d'); x.clearRect(0, 0, 512, 128); const r = mulberry32(8);
  x.fillStyle = '#ddd'; x.fillRect(0, 2, 512, 2);
  let px = 6;
  while (px < 500) {
    const w = 30 + r() * 50; const h = 40 + r() * 70; const kind = r();
    const cols = ['#f4f4f4', '#f4f4f4', '#1c1c1c', '#2a2f45', '#e8e2d0', '#9ab', '#c33', '#3a6'];
    x.fillStyle = cols[Math.floor(r() * cols.length)];
    if (kind < 0.4) { x.fillRect(px, 4, w, h * 0.8); x.fillRect(px - 8, 4, 10, h * 0.35); x.fillRect(px + w - 2, 4, 10, h * 0.35); } // shirt
    else if (kind < 0.6) { x.fillRect(px, 4, w * 0.35, h); x.fillRect(px + w * 0.45, 4, w * 0.35, h); x.fillRect(px, 4, w * 0.8, 14); } // trousers
    else if (kind < 0.8) { x.fillRect(px, 4, 12, 26); px -= w * 0.5; } // sock
    else { x.fillRect(px, 4, w * 1.4, h * 0.5); } // towel
    x.fillStyle = '#888'; x.fillRect(px + 2, 0, 3, 8);
    px += w + 8 + r() * 20;
  }
  return toTex(c, { repeat: false });
}
function fenceTex() {
  const c = canvas(64, 64); const x = c.getContext('2d'); x.clearRect(0, 0, 64, 64); x.strokeStyle = '#ccc'; x.lineWidth = 2;
  for (let i = -64; i < 128; i += 12) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 64, 64); x.stroke(); x.beginPath(); x.moveTo(i + 64, 0); x.lineTo(i, 64); x.stroke(); }
  return toTex(c);
}
