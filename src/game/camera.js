// Camera modes: third-person over-the-shoulder, first-person, tactical top-down, free cinematic. Smooth blending + wall collision.
import * as THREE from 'three';
import { clamp, damp, dampAngle } from '../engine/util.js';

export const CAM_MODES = ['third', 'first', 'top', 'cine'];
export const CAM_NAMES = { third: 'גוף שלישי', first: 'גוף ראשון', top: 'מבט טקטי', cine: 'מצלמה קולנועית חופשית' };

const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _up = new THREE.Vector3(0, 1, 0);

export class CameraRig {
  constructor(camera, city) {
    this.cam = camera; this.city = city; this.mode = 'third';
    this.yaw = 0; this.pitch = -0.15; this.dist = 4.3; this.curDist = 4.3;
    this.blend = 1; this.fromPos = new THREE.Vector3(); this.fromQuat = new THREE.Quaternion();
    this.cinePos = new THREE.Vector3(); this.cineYaw = 0; this.cinePitch = 0;
    this.shake = 0; this.fov = 62; this.targetFov = 62;
  }
  setMode(mode) {
    if (mode === this.mode) return;
    this.fromPos.copy(this.cam.position); this.fromQuat.copy(this.cam.quaternion); this.blend = 0;
    if (mode === 'cine') { this.cinePos.copy(this.cam.position); this.cineYaw = this.yaw; this.cinePitch = this.pitch; }
    if (mode === 'top') this.pitch = -1.15;
    if (this.mode === 'top' && mode !== 'top') this.pitch = -0.15;
    this.mode = mode;
  }
  next() { const i = CAM_MODES.indexOf(this.mode); this.setMode(CAM_MODES[(i + 1) % CAM_MODES.length]); return this.mode; }

  // forward vector on ground plane for movement (based on yaw)
  get moveYaw() { return this.mode === 'cine' ? this.cineYaw : this.yaw; }

  update(dt, input, player, opts = {}) {
    const look = input.lookDelta(dt);
    const p = player.pos; const head = player.anim.crouch > 0.5 ? 1.05 : 1.6;
    if (this.mode === 'cine') { this.cineYaw -= look.dx; this.cinePitch = clamp(this.cinePitch - look.dy, -1.45, 1.45); }
    else { this.yaw -= look.dx; this.pitch = clamp(this.pitch - look.dy, this.mode === 'top' ? -1.5 : -1.35, this.mode === 'top' ? -0.7 : 1.1); }
    if (input.wheel) this.dist = clamp(this.dist + input.wheel * 0.5, 1.8, 7);

    let pos = _o, quat = _q; const veh = player.vehicle;
    if (Math.abs(look.dx) + Math.abs(look.dy) > 0.0005) this.lookIdle = 0; else this.lookIdle = (this.lookIdle || 0) + dt;
    if (veh && (this.mode === 'third' || this.mode === 'top')) {
      // chase camera: recentres behind the vehicle when the mouse is idle
      const vs = Math.hypot(veh.vel.x, veh.vel.y); const fwdS = veh.vel.x * Math.sin(veh.yaw) + veh.vel.y * Math.cos(veh.yaw);
      if (this.lookIdle > 1.0 && vs > 2) { this.yaw = dampAngle(this.yaw, veh.yaw + (fwdS < -1 ? 0 : Math.PI), 2.2, dt); if (this.mode === 'third') this.pitch = damp(this.pitch, -0.2, 1.5, dt); }
      const h = veh.T.h; const pivot = _t.set(veh.pos.x, veh.pos.y + h * 0.75 + 0.7, veh.pos.z);
      if (this.mode === 'top') { const back = 14; pos.set(veh.pos.x + Math.sin(this.yaw) * back, veh.pos.y + 40 + vs * 0.6, veh.pos.z + Math.cos(this.yaw) * back); _m.lookAt(pos, _t.set(veh.pos.x, veh.pos.y, veh.pos.z), _up); quat.setFromRotationMatrix(_m); }
      else {
        const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch); _d.set(Math.sin(this.yaw) * cp, -sp, Math.cos(this.yaw) * cp);
        const want = (veh.T.len * 0.75 + 3.8 + vs * 0.06) * (this.dist / 3.8);
        const hit = this.city.raycast(pivot, _d, want + 0.3); const d = Math.max(1.2, hit - 0.3);
        this.curDist = d < this.curDist ? d : damp(this.curDist, d, 3, dt);
        pos.copy(pivot).addScaledVector(_d, this.curDist); if (pos.y < 0.4) pos.y = 0.4;
        _m.lookAt(pos, pivot.clone().addScaledVector(_d, -10), _up); quat.setFromRotationMatrix(_m);
      }
      player.char.setHeadVisible(true);
    } else if (veh && this.mode === 'first') {
      const s = veh.T.seat; const fx = Math.sin(veh.yaw), fz = Math.cos(veh.yaw);
      pos.set(veh.pos.x + fx * (s.z + 0.05) - fz * s.x, veh.pos.y + s.y + 0.75, veh.pos.z + fz * (s.z + 0.05) + fx * s.x);
      if (this.lookIdle > 1.0) { this.yaw = dampAngle(this.yaw, veh.yaw + Math.PI, 3, dt); this.pitch = damp(this.pitch, -0.05, 2, dt); }
      const e = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'); quat.setFromEuler(e); player.char.setHeadVisible(false);
    } else if (this.mode === 'third') {
      // on-foot comfort: gently swing behind the player while running and the mouse is idle; speed FOV kick
      const sp2 = player.speed || 0;
      if (this.lookIdle > 1.2 && sp2 > 2.5 && !player.mantle && !player.ladder) {
        const behind = player.yaw + Math.PI; let dy = ((behind - this.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        if (Math.abs(dy) < 2.4) { this.yaw = dampAngle(this.yaw, behind, 0.9 + sp2 * 0.12, dt); this.pitch = damp(this.pitch, -0.12, 0.8, dt); }
      }
      // smoothed pivot removes jitter from steps/vaults
      if (!this.pv) this.pv = new THREE.Vector3(p.x, p.y + head, p.z);
      this.pv.x = p.x; this.pv.z = p.z; this.pv.y = damp(this.pv.y, p.y + head, 12, dt); if (Math.abs(this.pv.y - (p.y + head)) > 2) this.pv.y = p.y + head;
      const pivot = _t.copy(this.pv);
      const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      _d.set(Math.sin(this.yaw) * cp, -sp, Math.cos(this.yaw) * cp); // from pivot backwards (camera looks along -_d)
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const shoulder = 0.45 * Math.min(1, this.curDist / 3.8);
      const desired = pivot.clone().addScaledVector(right, shoulder);
      // collision: from pivot (shifted) backwards
      const want = this.dist * (opts.zoomOut || 1);
      const hit = this.city.raycast(desired, _d, want + 0.3);
      const d = Math.max(0.6, hit - 0.35);
      this.curDist = d < this.curDist ? damp(this.curDist, d, 25, dt) : damp(this.curDist, d, 3, dt);
      pos.copy(desired).addScaledVector(_d, this.curDist);
      // squeezed against a wall: rise over the shoulder instead of sinking into the body
      const squeeze = clamp(1 - this.curDist / Math.max(1, want), 0, 1); pos.y += squeeze * 0.55;
      if (pos.y < 0.3) pos.y = 0.3;
      _m.lookAt(pos, desired.clone().addScaledVector(_d, -10), _up); quat.setFromRotationMatrix(_m);
      player.char.setHeadVisible(this.curDist > 0.9);
      if (!player.hidden && !player.boarded) { const vis = this.curDist > 0.62; if (!vis) this._hidBody = true; if (vis && this._hidBody) this._hidBody = false; player.char.root.visible = vis; }
    } else if (this.mode === 'first') {
      const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      pos.set(p.x, p.y + head + 0.08, p.z).addScaledVector(fwd, -0.12);
      const e = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'); quat.setFromEuler(e);
      player.char.setHeadVisible(false);
    } else if (this.mode === 'top') {
      const h = 34; const back = 10 * Math.cos(-this.pitch);
      pos.set(p.x + Math.sin(this.yaw) * back, p.y + h, p.z + Math.cos(this.yaw) * back);
      _m.lookAt(pos, _t.set(p.x, p.y, p.z), _up); quat.setFromRotationMatrix(_m);
      player.char.setHeadVisible(true);
    } else { // cine: free fly
      const e = new THREE.Euler(this.cinePitch, this.cineYaw, 0, 'YXZ'); quat.setFromEuler(e);
      const ax = input.moveAxis(); const sp = input.down('sprint') ? 22 : 8;
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(quat); const right = new THREE.Vector3(1, 0, 0).applyQuaternion(quat);
      this.cinePos.addScaledVector(fwd, ax.y * sp * dt).addScaledVector(right, ax.x * sp * dt);
      if (input.down('jump')) this.cinePos.y += sp * dt; if (input.down('crouch')) this.cinePos.y -= sp * dt;
      this.cinePos.y = clamp(this.cinePos.y, 0.5, 160);
      pos.copy(this.cinePos); player.char.setHeadVisible(true);
    }
    if ((this.mode !== 'third' || veh) && this._hidBody) { this._hidBody = false; if (!player.hidden && !player.boarded && !veh) player.char.root.visible = true; }
    // shake
    if (this.shake > 0) { pos.x += (Math.random() - 0.5) * this.shake * 0.1; pos.y += (Math.random() - 0.5) * this.shake * 0.1; this.shake = Math.max(0, this.shake - dt * 3); }
    // blend between modes
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / 0.6); const t = this.blend * this.blend * (3 - 2 * this.blend);
      this.cam.position.lerpVectors(this.fromPos, pos, t); this.cam.quaternion.slerpQuaternions(this.fromQuat, quat, t);
    } else { this.cam.position.copy(pos); this.cam.quaternion.copy(quat); }
    this.targetFov = this.mode === 'first' ? 72 : this.mode === 'top' ? 50 : 62 + (player.sprinting ? 6 : 0) + (veh ? Math.min(16, (veh.speed || 0) * 0.55) : 0);
    this.fov = damp(this.fov, this.targetFov, 5, dt); if (Math.abs(this.cam.fov - this.fov) > 0.01) { this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); }
  }

  // world-space aim direction (for throwing)
  aimDir() { return new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion); }
}
