// Weather: clear / cloudy / rain. Rain streaks follow the camera, roads turn dark and glossy, fog thickens, sound of rain + distant thunder.
import * as THREE from 'three';
import { damp, lerp } from './util.js';

const N = 5000, BOX = 46, HGT = 26;
export class Weather {
  constructor(scene, city, env) {
    this.scene = scene; this.city = city; this.env = env;
    this.state = 'clear'; this.rain = 0; this.cloud = 0; this.wet = 0; this.timer = 600; this.forced = null;
    const pos = new Float32Array(N * 6); this.seed = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { this.seed[i * 3] = Math.random() * BOX * 2 - BOX; this.seed[i * 3 + 1] = Math.random() * HGT; this.seed[i * 3 + 2] = Math.random() * BOX * 2 - BOX; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xaab4c4, transparent: true, opacity: 0, depthWrite: false }));
    this.lines.frustumCulled = false; this.lines.visible = false; scene.add(this.lines);
    // remember dry road look
    this.mats = ['road', 'asphalt', 'paving', 'plaza', 'curb'].map(k => city.M[k]).filter(Boolean).map(m => ({ m, r: m.roughness, c: m.color.clone() }));
  }
  set(state) { this.forced = state; this.state = state; }
  // called with game-time delta (seconds of real time) and the camera
  update(dt, cam, hours) {
    // change weather every few minutes of play
    this.timer -= dt;
    if (this.timer <= 0 && !this.forced) { this.timer = 240 + Math.random() * 360; const r = Math.random(); this.state = r < 0.5 ? 'clear' : r < 0.75 ? 'cloudy' : 'rain'; }
    const wantRain = this.state === 'rain' ? 1 : 0, wantCloud = this.state === 'clear' ? 0 : this.state === 'cloudy' ? 0.6 : 1;
    this.rain = damp(this.rain, wantRain, 0.25, dt); this.cloud = damp(this.cloud, wantCloud, 0.2, dt);
    this.wet = damp(this.wet, wantRain, this.rain > this.wet ? 0.15 : 0.03, dt);
    // rain streaks
    const on = this.rain > 0.02; this.lines.visible = on;
    if (on) {
      const p = this.lines.geometry.attributes.position.array; const fall = 22 * dt; const wind = 2.5;
      const cx = Math.floor(cam.position.x), cz = Math.floor(cam.position.z), cy = cam.position.y;
      const count = Math.floor(N * Math.min(1, this.rain));
      for (let i = 0; i < N; i++) {
        let y = this.seed[i * 3 + 1] - fall; if (y < 0) y += HGT; this.seed[i * 3 + 1] = y;
        if (i >= count) { p[i * 6 + 1] = p[i * 6 + 4] = -100; continue; }
        let x = this.seed[i * 3] + wind * 0.05, z = this.seed[i * 3 + 2]; if (x > BOX) x -= BOX * 2; this.seed[i * 3] = x;
        const wx = cx + x, wz = cz + z, wy = cy - 8 + y;
        p[i * 6] = wx; p[i * 6 + 1] = wy; p[i * 6 + 2] = wz; p[i * 6 + 3] = wx - 0.06; p[i * 6 + 4] = wy - 0.8; p[i * 6 + 5] = wz;
      }
      this.lines.geometry.attributes.position.needsUpdate = true; this.lines.material.opacity = 0.55 * this.rain * (1 - this.env.night * 0.4);
    }
    // wet ground: darker and glossy (picks up reflections of the sky and lights)
    for (const o of this.mats) { o.m.roughness = lerp(o.r, o.m === this.city.M.curb ? 0.4 : 0.18, this.wet * 0.9); o.m.color.copy(o.c).multiplyScalar(1 - this.wet * 0.35); }
  }
  // how much the weather cuts police vision (1 = no effect)
  visionFactor() { return 1 - this.rain * 0.3; }
}
