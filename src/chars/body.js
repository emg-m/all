// Procedural humanoid: shared part geometry, pose computation, single-character rig and instanced crowd renderer
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeArmband, makeFabric, makeFace } from '../engine/textures.js';

export const HIP_Y = 0.92, THIGH = 0.45, SHIN = 0.44, UARM = 0.3, FARM = 0.27;

const ni = g => (g.index ? g.toNonIndexed() : g);
const merge = a => { const g = mergeGeometries(a.map(ni)); g.computeBoundingSphere(); return g; };
// tapered limb (lathe) hanging down from the joint: radius r0 at the joint, r1 at the far end, rounded caps, slight muscle bulge
function limb(r0, r1, len, seg = 8, bulge = 0.12, over = 0) {
  const pts = []; const top = r0 * 0.95 + over, n = 7;
  pts.push(new THREE.Vector2(0.0001, top)); pts.push(new THREE.Vector2(r0 * 0.62, top - r0 * 0.25)); pts.push(new THREE.Vector2(r0 * 0.92, top - r0 * 0.65));
  for (let i = 0; i <= n; i++) { const t = i / n; const r = r0 + (r1 - r0) * t + Math.sin(t * Math.PI) * bulge * r0 * (1 - t * 0.6); pts.push(new THREE.Vector2(r, -len * t)); }
  pts.push(new THREE.Vector2(r1 * 0.8, -len - r1 * 0.45)); pts.push(new THREE.Vector2(0.0001, -len - r1 * 0.8));
  pts.reverse(); return new THREE.LatheGeometry(pts, seg);
}
function capsule(r, len, seg = 8, cap = 3) { const g = new THREE.CapsuleGeometry(r, Math.max(0.01, len - 2 * r), cap, seg); g.translate(0, -len / 2, 0); return g; }

// ---- geometries (hi = more segments for the player) ----
export function makePartGeometries(hi = false) {
  const s = hi ? 2 : 1; const G = {};
  // long frock-like jacket torso, from y=-0.3 to 0.56 (relative to pelvis)
  const prof = [[0.0, -0.33], [0.205, -0.33], [0.19, -0.12], [0.172, 0.04], [0.178, 0.2], [0.2, 0.36], [0.208, 0.45], [0.19, 0.515], [0.12, 0.56], [0.07, 0.585], [0.0, 0.59]].map(([r, y]) => new THREE.Vector2(r, y));
  const torsoL = new THREE.LatheGeometry(prof, hi ? 24 : 14); torsoL.scale(1.04, 1, 0.64);
  const shoulders = [-1, 1].map(k => { const g = new THREE.SphereGeometry(0.072, hi ? 12 : 8, hi ? 8 : 6); g.scale(1.15, 0.85, 1.05); g.translate(k * 0.178, 0.468, -0.004); return g; });
  const lapel = k => { const g = new THREE.BoxGeometry(0.055, 0.26, 0.018); g.rotateZ(k * 0.32); g.translate(k * 0.06, 0.41, 0.142); return g; };
  const buttons = [0.22, 0.12, 0.02].map(y => { const b = new THREE.SphereGeometry(0.011, 5, 4); b.translate(0.012, y, 0.128); return b; });
  const pocket = k => { const g = new THREE.BoxGeometry(0.09, 0.012, 0.02); g.translate(k * 0.11, 0.0, 0.122); return g; };
  const torso = merge([torsoL, ...shoulders, lapel(-1), lapel(1), ...buttons, pocket(-1), pocket(1)]); G.torso = torso;
  // long coat skirt (civilians): hangs from the pelvis to just above the knee, flaring, with a back vent
  const cprof = [[0.0001, -0.02], [0.195, -0.02], [0.205, -0.15], [0.225, -0.32], [0.245, -0.46], [0.25, -0.5], [0.0001, -0.5]].map(([r, y]) => new THREE.Vector2(r, y));
  const coat = new THREE.LatheGeometry(cprof, hi ? 24 : 14); coat.scale(1.02, 1, 0.66); G.coat = coat;
  // shirt V + collar
  const shirt = new THREE.CylinderGeometry(0.0, 0.085, 0.24, 3 * s + 1, 1); shirt.rotateZ(Math.PI); shirt.scale(1, 1, 0.35); shirt.translate(0, 0.42, 0.125);
  const collar = new THREE.CylinderGeometry(0.062, 0.07, 0.05, 8 * s); collar.translate(0, 0.575, 0.0);
  G.shirt = merge([shirt, collar]);
  const head = new THREE.SphereGeometry(0.105, hi ? 28 : 14, hi ? 20 : 10); head.scale(0.92, 1.12, 1.0); head.translate(0, 0.12, 0.005);
  const nose = new THREE.ConeGeometry(0.019, 0.055, hi ? 8 : 5); nose.rotateX(Math.PI / 2 + 0.25); nose.translate(0, 0.108, 0.106);
  const ears = [-1, 1].map(k => { const e = new THREE.SphereGeometry(0.026, 6, 5); e.scale(0.45, 1, 0.8); e.translate(k * 0.097, 0.115, -0.005); return e; });
  const neck = new THREE.CylinderGeometry(0.047, 0.052, 0.1, 8); neck.translate(0, 0.0, 0);
  const jaw = new THREE.SphereGeometry(0.072, hi ? 18 : 10, hi ? 10 : 6, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55); jaw.scale(1.0, 0.9, 1.0); jaw.translate(0, 0.085, 0.022);
  for (const g of [nose, ...ears, neck, jaw]) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.75, 0.5); }
  G.head = merge([head, nose, ...ears, neck, jaw]);
  const beard = new THREE.SphereGeometry(0.085, hi ? 16 : 10, hi ? 10 : 6, 0, Math.PI * 2, Math.PI * 0.47, Math.PI * 0.53); beard.scale(1.06, 1.3, 0.86); beard.translate(0, 0.088, 0.03);
  const mus = new THREE.CapsuleGeometry(0.009, 0.05, 2, 6); mus.rotateZ(Math.PI / 2); mus.translate(0, 0.073, 0.103);
  const peyL = new THREE.CylinderGeometry(0.012, 0.008, 0.13, 5); peyL.translate(-0.093, 0.04, 0.025);
  const peyR = peyL.clone(); peyR.translate(0.186, 0, 0);
  const hair = new THREE.SphereGeometry(0.108, hi ? 18 : 12, hi ? 8 : 5, 0, Math.PI * 2, 0, Math.PI * 0.42); hair.scale(0.95, 1.1, 1.03); hair.translate(0, 0.13, -0.005);
  G.beard = merge([beard, mus, peyL, peyR]);
  G.hair = hair;
  const crown = new THREE.CylinderGeometry(0.098, 0.106, 0.15, hi ? 28 : 14); crown.scale(1, 1, 1.1); crown.translate(0, 0.27, -0.005);
  const dent = new THREE.BoxGeometry(0.03, 0.02, 0.17); dent.translate(0, 0.35, -0.005);
  G.hatCrown = merge([crown, dent]);
  const brim = new THREE.CylinderGeometry(0.185, 0.19, 0.014, hi ? 32 : 16); brim.scale(1, 1, 1.08); brim.translate(0, 0.198, 0);
  const band = new THREE.CylinderGeometry(0.108, 0.108, 0.03, hi ? 20 : 9); band.scale(1, 1, 1.1); band.translate(0, 0.214, -0.005);
  G.hatBrim = merge([brim, band]);
  const beret = new THREE.SphereGeometry(0.125, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5); beret.scale(1.05, 0.42, 1.05); beret.rotateZ(-0.25); beret.translate(-0.025, 0.2, 0);
  G.beret = beret;
  const kip = new THREE.SphereGeometry(0.078, 10, 4, 0, Math.PI * 2, 0, Math.PI * 0.32); kip.scale(1, 0.6, 1); kip.translate(0, 0.17, -0.025); G.kippa = kip;
  const vprof = [[0.0, 0.02], [0.215, 0.02], [0.205, 0.2], [0.225, 0.46], [0.12, 0.53], [0.0, 0.53]].map(([r, y]) => new THREE.Vector2(r, y));
  const vest = new THREE.LatheGeometry(vprof, hi ? 14 : 8); vest.scale(1, 1, 0.74);
  const pouches = [-1, 0, 1].map(k => { const b = new THREE.BoxGeometry(0.08, 0.09, 0.05); b.translate(k * 0.1, 0.12, 0.155); return b; });
  const radio = new THREE.BoxGeometry(0.05, 0.11, 0.035); radio.translate(0.14, 0.38, 0.15);
  G.vest = merge([vest, ...pouches, radio]);
  const lens = k => { const t = new THREE.TorusGeometry(0.027, 0.0032, 5, 14); t.translate(k * 0.04, 0.13, 0.104); return t; };
  const bridge = new THREE.BoxGeometry(0.025, 0.005, 0.005); bridge.translate(0, 0.135, 0.104);
  const arms = [-1, 1].map(k => { const b = new THREE.BoxGeometry(0.005, 0.005, 0.1); b.translate(k * 0.072, 0.135, 0.055); return b; });
  G.glasses = merge([lens(-1), lens(1), bridge, ...arms]);
  G.upperArm = limb(0.062, 0.05, UARM, hi ? 14 : 8, 0.1, 0.01);
  G.forearm = limb(0.051, 0.043, FARM, hi ? 14 : 8, 0.08);
  const cuff = new THREE.CylinderGeometry(0.041, 0.043, 0.035, hi ? 12 : 8, 1, true); cuff.translate(0, 0.005, 0); G.cuff = cuff;
  const palm = new THREE.SphereGeometry(0.042, hi ? 12 : 8, hi ? 8 : 6); palm.scale(0.78, 1.05, 0.5); palm.translate(0, -0.035, 0);
  const fingers = new THREE.CapsuleGeometry(0.03, 0.035, 2, hi ? 8 : 6); fingers.scale(1.05, 1, 0.55); fingers.translate(0, -0.085, 0.004);
  const thumb = new THREE.CapsuleGeometry(0.012, 0.035, 2, 5); thumb.rotateZ(0.55); thumb.rotateY(-0.5); thumb.translate(0.028, -0.04, 0.018);
  G.hand = merge([palm, fingers, thumb]);
  G.thigh = limb(0.088, 0.066, THIGH, hi ? 14 : 8, 0.08, 0.02);
  G.shin = limb(0.066, 0.056, SHIN, hi ? 14 : 8, 0.06, 0.02);
  const sole = new THREE.BoxGeometry(0.1, 0.025, 0.26); sole.translate(0, -0.06, 0.045);
  const upper = new THREE.SphereGeometry(0.06, hi ? 12 : 7, hi ? 8 : 5, 0, Math.PI * 2, 0, Math.PI / 2); upper.scale(0.85, 0.85, 2.1); upper.translate(0, -0.05, 0.05);
  G.shoe = merge([sole, upper]);
  const armband = new THREE.CylinderGeometry(0.062, 0.062, 0.08, 10, 1, true); armband.translate(0, -0.1, 0); G.armband = armband;
  const belt = new THREE.CylinderGeometry(0.19, 0.19, 0.05, 12); belt.scale(1, 1, 0.7); belt.translate(0, 0.02, 0); G.belt = belt;
  const tz = []; for (const k of [-1, 1]) for (const d of [-0.012, 0.012]) { const c = new THREE.CylinderGeometry(0.004, 0.004, 0.32, 3); c.translate(k * 0.17 + d, -0.32, 0.02); tz.push(c); }
  G.tzitzit = merge(tz);
  return G;
}

let _fabric = null;
export function partMaterials() {
  _fabric = _fabric || makeFabric(17);
  const cloth = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, bumpMap: _fabric, bumpScale: 0.6 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
  const face = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, map: makeFace() });
  const felt = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0.0 });
  const shirt = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.6 });
  const glasses = new THREE.MeshStandardMaterial({ color: 0x0c0c0c, metalness: 0.2, roughness: 0.35, envMapIntensity: 0.15 });
  const band = new THREE.MeshStandardMaterial({ map: makeArmband(), roughness: 0.7 });
  const leather = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.1 });
  for (const m of [cloth, felt, skin, face]) m.envMapIntensity = 0.25; shirt.envMapIntensity = 0.5;
  return { cloth, skin, face, felt, shirt, glasses, band, leather };
}

// part list: name, geometry key, parent joint, material key, color key
export const PARTS = [
  ['torso', 'torso', 'torso', 'cloth', 'jacket'], ['shirt', 'shirt', 'torso', 'shirt', null], ['belt', 'belt', 'torso', 'leather', 'belt'],
  ['head', 'head', 'head', 'face', 'skin'], ['hair', 'hair', 'head', 'cloth', 'hair'], ['beard', 'beard', 'head', 'cloth', 'hair'],
  ['hatCrown', 'hatCrown', 'head', 'felt', 'hat'], ['hatBrim', 'hatBrim', 'head', 'felt', 'hat'], ['beret', 'beret', 'head', 'felt', 'beret'], ['glasses', 'glasses', 'head', 'glasses', null],
  ['uArmL', 'upperArm', 'shL', 'cloth', 'jacket'], ['uArmR', 'upperArm', 'shR', 'cloth', 'jacket'], ['armband', 'armband', 'shL', 'band', null],
  ['fArmL', 'forearm', 'elL', 'cloth', 'jacket'], ['fArmR', 'forearm', 'elR', 'cloth', 'jacket'],
  ['handL', 'hand', 'wrL', 'skin', 'skin'], ['handR', 'hand', 'wrR', 'skin', 'skin'],
  ['thighL', 'thigh', 'hipL', 'cloth', 'trousers'], ['thighR', 'thigh', 'hipR', 'cloth', 'trousers'],
  ['shinL', 'shin', 'knL', 'cloth', 'trousers'], ['shinR', 'shin', 'knR', 'cloth', 'trousers'],
  ['shoeL', 'shoe', 'anL', 'leather', 'shoes'], ['shoeR', 'shoe', 'anR', 'leather', 'shoes'],
  ['tzitzit', 'tzitzit', 'pelvis', 'shirt', null], ['kippa', 'kippa', 'head', 'felt', 'hat'], ['vest', 'vest', 'torso', 'cloth', 'vest'],
  ['coat', 'coat', 'pelvis', 'cloth', 'jacket'], ['cuffL', 'cuff', 'wrL', 'shirt', null], ['cuffR', 'cuff', 'wrR', 'shirt', null],
];

// ---- outfits ----
export function outfit(kind, rnd = Math.random) {
  const skinTones = [0xd9ae8c, 0xcda27f, 0xe2b896, 0xb98a68, 0xd4a783];
  const skin = skinTones[Math.floor(rnd() * skinTones.length)];
  if (kind === 'police') {
    const o = 0x58603f + Math.floor(rnd() * 3) * 0x020201;
    return { jacket: o, trousers: o - 0x040404, skin, hair: [0x2a1d14, 0x3b2a1e, 0x151210][Math.floor(rnd() * 3)], beret: 0x2a3550, shoes: 0x141414, belt: 0x1a1a1a, hat: 0, vest: 0x3d4430, show: { beret: true, armband: true, belt: true, hair: true, beard: rnd() < 0.15, glasses: rnd() < 0.12, vest: rnd() < 0.55 } };
  }
  const blacks = [0x1c1c21, 0x202026, 0x18181c, 0x24242a, 0x2a2a31];
  const jacket = rnd() < 0.85 ? blacks[Math.floor(rnd() * blacks.length)] : [0x2b2e38, 0x30302c][Math.floor(rnd() * 2)];
  const roll = rnd();
  if (roll < 0.12) { // boy (kippa, no jacket colour variety)
    return { jacket: [0x1d2230, 0x24242a, 0x111114][Math.floor(rnd() * 3)], trousers: 0x111114, skin, hair: [0x3b2a1e, 0x5a4030, 0x8a6a40][Math.floor(rnd() * 3)], hat: 0x101014, shoes: 0x151515, belt: 0x111114, beret: 0, boy: true,
      show: { hat: false, kippa: true, beard: false, glasses: rnd() < 0.2, hair: true, tzitzit: rnd() < 0.8, cuffL: true, cuffR: true } };
  }
  const young = rnd() < 0.45;
  const hair = [0x2a1d14, 0x3b2a1e, 0x151210, 0x5a4030, 0x8a8a8a, 0xb8b8b8][Math.floor(rnd() * (young ? 4 : 6))];
  return { jacket, trousers: 0x17171b, skin, hair, hat: 0x0c0c0e + Math.floor(rnd() * 3) * 0x020202, shoes: 0x0a0a0a, belt: jacket, beret: 0,
    show: { hat: true, beard: !young || rnd() < 0.3, glasses: rnd() < 0.35, hair: true, tzitzit: rnd() < 0.6, coat: rnd() < 0.7, cuffL: true, cuffR: true } };
}

// ---- pose ----
export function makePose() { return { hipL: 0, hipR: 0, knL: 0, knR: 0, shL: 0, shR: 0, elL: 0.15, elR: 0.15, spreadL: 0.06, spreadR: 0.06, lean: 0, bob: 0, pelvisY: HIP_Y, head: 0, twist: 0, sideL: 0 }; }

// st: {phase, speed, crouch, sit, cheer, climb, t}
export function computePose(st, P) {
  const sp = st.speed || 0; const ph = st.phase || 0; const t = st.t || 0;
  const run = Math.min(1, Math.max(0, (sp - 2.2) / 2.5));
  const A = Math.min(0.62, sp * 0.22) * (1 - (st.crouch || 0) * 0.35);
  const s = Math.sin(ph), c = Math.cos(ph);
  // gait: hip swing, knee flexes in early swing (just after toe-off), slight stance flex; pelvis highest at mid-stance when walking
  P.hipL = s * A * (1 + run * 0.25) + run * 0.12; P.hipR = -s * A * (1 + run * 0.25) + run * 0.12;
  const kAmp = A * (1.25 + run * 1.6); const kf = x => Math.pow(Math.max(0, x), 1.3);
  P.knL = kf(-Math.sin(ph - 0.6)) * kAmp + 0.05 + Math.max(0, Math.cos(ph)) * 0.08 * A; P.knR = kf(Math.sin(ph - 0.6)) * kAmp + 0.05 + Math.max(0, -Math.cos(ph)) * 0.08 * A;
  P.shL = -s * A * (0.75 + run * 0.5); P.shR = s * A * (0.75 + run * 0.5);
  P.elL = 0.2 + run * 1.15 + Math.max(0, -P.shL) * 0.45; P.elR = 0.2 + run * 1.15 + Math.max(0, -P.shR) * 0.45;
  P.spreadL = P.spreadR = 0.06 + run * 0.06; P.sideL = 0;
  P.lean = run * 0.24 + sp * 0.012;
  const walkBob = Math.abs(c) * 0.028, runBob = Math.abs(s) * 0.06; P.bob = (walkBob * (1 - run) + runBob * run) * Math.min(1, sp) - 0.012 * Math.min(1, sp);
  P.pelvisY = HIP_Y; P.head = -run * 0.08; P.twist = -s * (0.07 + run * 0.06) * Math.min(1, sp); P.roll = s * 0.035 * Math.min(1, sp) * (1 - run * 0.5);
  // idle breathing / sway
  if (sp < 0.1) { const b = Math.sin(t * 1.6) * 0.012; P.shL = P.shR = 0.02 + b; P.bob = b * 0.3; P.head = Math.sin(t * 0.37) * 0.05; P.roll = Math.sin(t * 0.23 + (st.seed || 0)) * 0.012; P.twist = Math.sin(t * 0.19 + (st.seed || 0)) * 0.05; }
  const cr = st.crouch || 0;
  if (cr > 0) {
    P.pelvisY -= 0.36 * cr; P.hipL += 0.95 * cr; P.hipR += 0.95 * cr; P.knL += 1.55 * cr; P.knR += 1.55 * cr;
    P.lean += 0.45 * cr; P.shL += 0.4 * cr; P.shR += 0.4 * cr; P.elL += 0.5 * cr; P.elR += 0.5 * cr; P.head -= 0.3 * cr;
  }
  const si = st.sit || 0;
  if (si > 0) { // sitting on the ground, knees up
    const k = si; P.pelvisY = P.pelvisY * (1 - k) + 0.17 * k; P.hipL = P.hipL * (1 - k) + 1.25 * k; P.hipR = P.hipR * (1 - k) + 1.35 * k;
    P.knL = P.knL * (1 - k) + 1.9 * k; P.knR = P.knR * (1 - k) + 1.75 * k; P.lean = P.lean * (1 - k) - 0.05 * k;
    P.shL = P.shL * (1 - k) + 0.55 * k; P.shR = P.shR * (1 - k) + 0.6 * k; P.elL = P.elL * (1 - k) + 1.0 * k; P.elR = P.elR * (1 - k) + 1.05 * k; P.bob = 0;
  }
  const ch = st.cheer || 0;
  if (ch > 0) { // chanting: arms raised, pumping
    const pump = Math.sin(t * 5.5 + (st.seed || 0)) * 0.35;
    P.shL = P.shL * (1 - ch) + (-2.5 + pump) * ch; P.shR = P.shR * (1 - ch) + (-2.4 - pump) * ch;
    P.elL = P.elL * (1 - ch) + 0.4 * ch; P.elR = P.elR * (1 - ch) + 0.4 * ch; P.spreadL = P.spreadR = 0.07 + 0.3 * ch; P.head += -0.25 * ch;
  }
  const cl = st.climb || 0;
  if (cl > 0) {
    const w = Math.sin(ph * 0.5);
    P.shL = -2.6 + w * 0.35; P.shR = -2.6 - w * 0.35; P.elL = 0.5 - w * 0.3; P.elR = 0.5 + w * 0.3;
    P.hipL = 0.5 + w * 0.4; P.hipR = 0.5 - w * 0.4; P.knL = 0.9 - w * 0.4; P.knR = 0.9 + w * 0.4; P.lean = 0.05; P.bob = 0; P.roll = 0; P.twist = 0;
  }
  const ph2 = st.phone || 0;
  if (ph2 > 0) { P.shR = P.shR * (1 - ph2) + 0.9 * ph2; P.elR = P.elR * (1 - ph2) + 1.9 * ph2; P.head = P.head * (1 - ph2) - 0.35 * ph2; }
  const rd = st.ride || 0;
  if (rd > 0) { // seated on a scooter / bicycle (pedalling if st.pedal)
    const pd = st.pedal ? Math.sin(ph) : 0;
    P.pelvisY = st.seatY ?? 0.62; P.bob = 0; P.lean = st.pedal ? 0.32 : 0.12; P.twist = 0; P.roll = 0; P.head = -P.lean * 0.4;
    P.hipL = 1.25 + pd * 0.45; P.hipR = 1.25 - pd * 0.45; P.knL = 1.35 - pd * 0.5; P.knR = 1.35 + pd * 0.5;
    if (!st.pedal) { P.hipL = P.hipR = 1.05; P.knL = P.knR = 1.15; }
    P.shL = P.shR = -0.95 - P.lean; P.elL = P.elR = 0.35; P.spreadL = P.spreadR = 0.22;
  }
  const th = st.throwT || 0;
  if (th > 0) { P.shR = -2.2 + (1 - th) * 2.8; P.elR = 0.4; }
  return P;
}

const OPTIONAL = new Set(['beret', 'armband', 'glasses', 'beard', 'tzitzit', 'belt', 'hair', 'kippa', 'vest', 'coat', 'cuffL', 'cuffR']);
export function partVisible(name, show) {
  if (name === 'hatCrown' || name === 'hatBrim') return !!show.hat;
  if (OPTIONAL.has(name)) return !!show[name];
  return true;
}

// ---- single character (Object3D hierarchy) ----
export class Character {
  constructor(geos, mats, colors) {
    this.root = new THREE.Group();
    const J = this.j = {};
    const mk = (name, parent, x = 0, y = 0, z = 0) => { const o = new THREE.Group(); o.position.set(x, y, z); (parent ? J[parent] : this.root).add(o); J[name] = o; return o; };
    mk('pelvis', null, 0, HIP_Y, 0); mk('torso', 'pelvis'); mk('head', 'torso', 0, 0.6, 0);
    mk('shL', 'torso', -0.2, 0.47, 0); mk('shR', 'torso', 0.2, 0.47, 0); mk('elL', 'shL', 0, -UARM, 0); mk('elR', 'shR', 0, -UARM, 0); mk('wrL', 'elL', 0, -FARM, 0); mk('wrR', 'elR', 0, -FARM, 0);
    mk('hipL', 'pelvis', -0.095, 0, 0); mk('hipR', 'pelvis', 0.095, 0, 0); mk('knL', 'hipL', 0, -THIGH, 0); mk('knR', 'hipR', 0, -THIGH, 0); mk('anL', 'knL', 0, -SHIN, 0); mk('anR', 'knR', 0, -SHIN, 0);
    this.meshes = {};
    for (const [name, gk, joint, mk2, ck] of PARTS) {
      if (!partVisible(name, colors.show)) continue;
      let mat = mats[mk2]; if (ck) { mat = mat.clone(); mat.color.setHex(colors[ck] ?? 0xffffff); }
      const m = new THREE.Mesh(geos[gk], mat); m.castShadow = true; m.receiveShadow = true; J[joint].add(m); this.meshes[name] = m;
    }
    this.pose = makePose();
  }
  apply(P) {
    const J = this.j;
    J.pelvis.position.y = P.pelvisY + P.bob; J.torso.rotation.set(P.lean, P.twist, P.roll || 0); J.head.rotation.set(P.head - P.lean * 0.5, 0, 0);
    J.shL.rotation.set(-P.shL, 0, -P.spreadL); J.shR.rotation.set(-P.shR, 0, P.spreadR); J.elL.rotation.set(-P.elL, 0, 0); J.elR.rotation.set(-P.elR, 0, 0);
    J.hipL.rotation.set(-P.hipL, 0, 0); J.hipR.rotation.set(-P.hipR, 0, 0); J.knL.rotation.set(P.knL, 0, 0); J.knR.rotation.set(P.knR, 0, 0);
    J.anL.rotation.set(-Math.max(0, P.knL - P.hipL) * 0.3, 0, 0); J.anR.rotation.set(-Math.max(0, P.knR - P.hipR) * 0.3, 0, 0);
  }
  setHeadVisible(v) { for (const k of ['head', 'hair', 'beard', 'hatCrown', 'hatBrim', 'glasses']) if (this.meshes[k]) this.meshes[k].visible = v; }
}

// ---- instanced crowd ----
const _B = new THREE.Matrix4(), _Pl = new THREE.Matrix4(), _To = new THREE.Matrix4(), _H = new THREE.Matrix4(), _T = new THREE.Matrix4(), _R = new THREE.Matrix4(), _R2 = new THREE.Matrix4();
const J_ = {}; for (const k of ['pelvis', 'torso', 'head', 'shL', 'shR', 'elL', 'elR', 'wrL', 'wrR', 'hipL', 'hipR', 'knL', 'knR', 'anL', 'anR']) J_[k] = new THREE.Matrix4();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
function rx(m, a) { return m.makeRotationX(a); }
function chain(out, parent, tx, ty, tz, ax, ay = 0, az = 0) {
  _T.makeTranslation(tx, ty, tz); out.multiplyMatrices(parent, _T);
  if (ax || ay || az) { _R.makeRotationFromEuler(_eul.set(ax, ay, az, 'XYZ')); out.multiply(_R); }
  return out;
}
const _eul = new THREE.Euler();

const SMALL = new Set(['glasses', 'shirt', 'tzitzit', 'handL', 'handR', 'armband', 'belt', 'beard', 'hair', 'shoeL', 'shoeR', 'cuffL', 'cuffR']);
export class Crowd {
  constructor(scene, capacity, kind = 'civ', geos, mats) {
    this.capacity = capacity; this.kind = kind; this.agents = []; this.pose = makePose(); this.frame = 0;
    this.meshes = {};
    const want = kind === 'police' ? ['torso', 'shirt', 'belt', 'head', 'hair', 'beard', 'beret', 'glasses', 'uArmL', 'uArmR', 'armband', 'fArmL', 'fArmR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'shoeL', 'shoeR', 'vest']
      : ['kippa', 'torso', 'shirt', 'head', 'hair', 'beard', 'hatCrown', 'hatBrim', 'glasses', 'uArmL', 'uArmR', 'fArmL', 'fArmR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'shoeL', 'shoeR', 'tzitzit', 'coat', 'cuffL', 'cuffR'];
    this.parts = PARTS.filter(p => want.includes(p[0]));
    this.partIndex = {}; this.parts.forEach((p, i) => (this.partIndex[p[0]] = i));
    for (const [name, gk, , mk, ck] of this.parts) {
      const im = new THREE.InstancedMesh(geos[gk], mats[mk], capacity); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.castShadow = ['torso', 'head', 'thighL', 'thighR', 'shinL', 'shinR', 'hatBrim', 'hatCrown', 'beret', 'uArmL', 'uArmR'].includes(name); im.receiveShadow = true; im.frustumCulled = false; im.count = 0;
      if (ck) { im.setColorAt(0, new THREE.Color(1, 1, 1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); }
      scene.add(im); this.meshes[name] = im;
    }
    this.meshList = this.parts.map(p => this.meshes[p[0]]);
  }
  add(agent) {
    if (this.agents.length >= this.capacity) return -1;
    agent.slot = this.agents.length; this.agents.push(agent);
    agent.anim = agent.anim || { phase: Math.random() * 6, speed: 0, crouch: 0, sit: 0, cheer: 0, t: 0, seed: Math.random() * 6 };
    this.setColors(agent); agent.cache = new Float32Array(this.parts.length * 16); agent.cacheMask = 0; agent.cacheValid = false;
    return agent.slot;
  }
  setColors(agent) { const o = agent.outfit; agent.cols = this.parts.map(p => (p[4] ? new THREE.Color(o[p[4]] ?? 0xffffff) : null)); }
  remove(agent) { const i = this.agents.indexOf(agent); if (i < 0) return; this.agents.splice(i, 1); agent.slot = -1; }
  count() { return this.agents.length; }

  update(cam, dt, detailDist = 80, maxDist = 170) {
    this.frame++;
    const P = this.pose; const md2 = maxDist * maxDist, dd2 = detailDist * detailDist; const sd2 = Math.min(dd2, 45 * 45);
    const meshes = this.meshList; const counts = this._counts || (this._counts = new Int32Array(meshes.length)); counts.fill(0);
    const nP = this.parts.length;
    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      const d2 = (a.x - cam.x) ** 2 + (a.z - cam.z) ** 2;
      if (d2 > md2 || a.hidden) { a.cacheValid = false; continue; }
      if (!a.cacheValid || d2 < dd2 || ((this.frame + i) % 3) === 0) { a.anim.t += dt; computePose(a.anim, P); this.computeMatrices(a, P); }
      const far = d2 > sd2; const sh = a.outfit.show;
      for (let k = 0; k < nP; k++) {
        const name = this.parts[k][0]; if (far && SMALL.has(name)) continue; if (!partVisible(name, sh)) continue;
        const m = meshes[k]; const c = counts[k]++;
        m.instanceMatrix.array.set(a.cache.subarray(k * 16, k * 16 + 16), c * 16);
        const col = a.cols[k]; if (col) { const arr = m.instanceColor.array; arr[c * 3] = col.r; arr[c * 3 + 1] = col.g; arr[c * 3 + 2] = col.b; }
      }
    }
    for (let k = 0; k < meshes.length; k++) { const m = meshes[k]; m.count = counts[k]; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }

  computeMatrices(a, P) {
    const s = a.scale || 1;
    _B.makeRotationY(a.yaw); _B.setPosition(a.x, a.y, a.z); if (s !== 1) { _T.makeScale(s, s, s); _B.multiply(_T); }
    chain(J_.pelvis, _B, 0, P.pelvisY + P.bob, 0, 0);
    chain(J_.torso, J_.pelvis, 0, 0, 0, P.lean, P.twist, P.roll || 0);
    chain(J_.head, J_.torso, 0, 0.6, 0, P.head - P.lean * 0.5);
    chain(J_.shL, J_.torso, -0.2, 0.47, 0, -P.shL, 0, -P.spreadL); chain(J_.shR, J_.torso, 0.2, 0.47, 0, -P.shR, 0, P.spreadR);
    chain(J_.elL, J_.shL, 0, -UARM, 0, -P.elL); chain(J_.elR, J_.shR, 0, -UARM, 0, -P.elR);
    chain(J_.wrL, J_.elL, 0, -FARM, 0, 0); chain(J_.wrR, J_.elR, 0, -FARM, 0, 0);
    chain(J_.hipL, J_.pelvis, -0.095, 0, 0, -P.hipL); chain(J_.hipR, J_.pelvis, 0.095, 0, 0, -P.hipR);
    chain(J_.knL, J_.hipL, 0, -THIGH, 0, P.knL); chain(J_.knR, J_.hipR, 0, -THIGH, 0, P.knR);
    chain(J_.anL, J_.knL, 0, -SHIN, 0, -Math.max(0, P.knL - P.hipL) * 0.3); chain(J_.anR, J_.knR, 0, -SHIN, 0, -Math.max(0, P.knR - P.hipR) * 0.3);
    const c = a.cache;
    for (let k = 0; k < this.parts.length; k++) c.set(J_[this.parts[k][2]].elements, k * 16);
    a.cacheValid = true;
  }
}
