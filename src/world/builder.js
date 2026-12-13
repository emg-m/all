// Geometry batching helpers: merged static geometry buckets + instanced buckets
import * as THREE from 'three';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();

export class GeoBucket {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.idx = []; this.n = 0; }
  // p: array of 4 [x,y,z], n: [x,y,z], uvs: array of 4 [u,v]
  quad(p, n, uvs) {
    _a.set(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]);
    _b.set(p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]);
    _c.crossVectors(_a, _b);
    const flip = _c.x * n[0] + _c.y * n[1] + _c.z * n[2] < 0;
    const o = this.n;
    for (let i = 0; i < 4; i++) { this.pos.push(p[i][0], p[i][1], p[i][2]); this.nor.push(n[0], n[1], n[2]); this.uv.push(uvs[i][0], uvs[i][1]); }
    if (flip) this.idx.push(o, o + 2, o + 1, o, o + 3, o + 2); else this.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    this.n += 4;
  }
  // vertical wall from (ax,az) to (bx,bz); normal (nx,nz); u measured along wall
  wall(ax, az, bx, bz, y0, y1, nx, nz, { uOff = 0, tileW = 24, vBase = 0, tileH = 12, uLen = null } = {}) {
    const len = uLen ?? Math.hypot(bx - ax, bz - az);
    const u0 = uOff / tileW, u1 = (uOff + len) / tileW; const v0 = (y0 - vBase) / tileH, v1 = (y1 - vBase) / tileH;
    // make u increase left->right when looking at the face from outside
    const rightX = -nz, rightZ = nx; const dot = (bx - ax) * rightX + (bz - az) * rightZ;
    let A = [ax, az], B = [bx, bz]; if (dot < 0) { A = [bx, bz]; B = [ax, az]; }
    this.quad([[A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]]], [nx, 0, nz], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  }
  hquad(x0, x1, z0, z1, y, up = true, tile = 8, uOff = 0, vOff = 0) {
    const n = up ? [0, 1, 0] : [0, -1, 0];
    this.quad([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], n,
      [[x0 / tile + uOff, -z0 / tile + vOff], [x1 / tile + uOff, -z0 / tile + vOff], [x1 / tile + uOff, -z1 / tile + vOff], [x0 / tile + uOff, -z1 / tile + vOff]]);
  }
  // generic box; opts.top/opts.sides buckets (default this)
  box(x0, x1, y0, y1, z0, z1, { top = this, sides = this, bottom = null, tileW = 4, tileH = 4, topTile = 4, skip = {} } = {}) {
    if (!skip.s) sides.wall(x0, z1, x1, z1, y0, y1, 0, 1, { tileW, tileH, uOff: x0 });
    if (!skip.n) sides.wall(x0, z0, x1, z0, y0, y1, 0, -1, { tileW, tileH, uOff: x0 });
    if (!skip.e) sides.wall(x1, z0, x1, z1, y0, y1, 1, 0, { tileW, tileH, uOff: z0 });
    if (!skip.w) sides.wall(x0, z0, x0, z1, y0, y1, -1, 0, { tileW, tileH, uOff: z0 });
    if (top) top.hquad(x0, x1, z0, z1, y1, true, topTile);
    if (bottom) bottom.hquad(x0, x1, z0, z1, y0, false, topTile);
  }
  toGeometry() {
    if (!this.n) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
export class InstBucket {
  constructor() { this.mats = []; this.cols = []; this.cells = []; }
  add(x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, color = null, cell = null, rx = 0, rz = 0) {
    _p.set(x, y, z); _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _s.set(sx, sy, sz);
    _m.compose(_p, _q, _s); this.mats.push(_m.clone());
    if (color !== null) this.cols.push(color); if (cell !== null) this.cells.push(cell);
  }
  addMatrix(m, color = null) { this.mats.push(m.clone()); if (color !== null) this.cols.push(color); }
  build(geo, mat, { shadow = true, receive = true } = {}) {
    if (!this.mats.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, this.mats.length);
    this.mats.forEach((m, i) => im.setMatrixAt(i, m));
    if (this.cols.length === this.mats.length) { const c = new THREE.Color(); this.cols.forEach((h, i) => { c.set(h); im.setColorAt(i, c); }); }
    if (this.cells.length === this.mats.length) {
      im.geometry = geo.clone();
      im.geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(this.cells), 1));
    }
    im.castShadow = shadow; im.receiveShadow = receive;
    im.computeBoundingSphere(); im.instanceMatrix.needsUpdate = true;
    return im;
  }
}

// Patch a material so that instanced 'aCell' attribute picks a cell from a 4x4 atlas
export function atlasMaterial(mat, grid = 4) {
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aCell;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv = (vMapUv + vec2(mod(aCell, ${grid}.0), ${grid - 1}.0 - floor(aCell / ${grid}.0))) / ${grid}.0;\n#endif`);
  };
  mat.customProgramCacheKey = () => 'atlas' + grid;
  return mat;
}
