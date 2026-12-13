// Dynamic sky, sun/moon lighting, fog and day/night cycle
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { clamp, smoothstep, lerp } from './util.js';
import { makeStarsTexture } from './textures.js';

const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion();

export class Environment {
  constructor(scene) {
    this.scene = scene;
    this.sky = new Sky(); this.sky.scale.setScalar(1000); this.sky.frustumCulled = false;
    const u = this.sky.material.uniforms;
    u.turbidity.value = 6; u.rayleigh.value = 1.6; u.mieCoefficient.value = 0.0028; u.mieDirectionalG.value = 0.78;
    scene.add(this.sky);

    // night sky dome with stars
    const st = makeStarsTexture();
    this.stars = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: st, side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    this.stars.frustumCulled = false; this.stars.renderOrder = -1; scene.add(this.stars);
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(14, 24, 12), new THREE.MeshBasicMaterial({ color: 0xf4f1e0, fog: false, transparent: true }));
    this.moon.frustumCulled = false; scene.add(this.moon);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun); scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbcd4ff, 0x8a7a62, 0.9); scene.add(this.hemi);
    this.fog = new THREE.FogExp2(0xc8d4e0, 0.006); scene.fog = this.fog;
    this.time = 9; // hours
    this.night = 0; this.sunDir = new THREE.Vector3(0, 1, 0);
    this.shadowRange = 80; this.shadowRes = 2048;
    this._fogColor = new THREE.Color(); this._dayFog = new THREE.Color(0xb3c3d6); this._duskFog = new THREE.Color(0xd59a72); this._nightFog = new THREE.Color(0x0b1220);
    this.fogDensity = 0.006;
  }

  configure(q) {
    this.shadowRange = q.shadowRange; this.shadowRes = q.shadow; this.fogDensity = q.fog;
    const s = this.sun.shadow; s.mapSize.set(q.shadow, q.shadow);
    if (s.map) { s.map.dispose(); s.map = null; }
    const cam = s.camera; const R = q.shadowRange; cam.left = -R; cam.right = R; cam.top = R; cam.bottom = -R; cam.near = 1; cam.far = 600; cam.updateProjectionMatrix();
    s.radius = q.shadow >= 2048 ? 3 : 1; s.blurSamples = 8;
  }

  // image-based lighting: re-bake a PMREM environment from a copy of the sky whenever the sun has moved
  initIBL(renderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer); this.envScene = new THREE.Scene();
    this.envSky = new Sky(); this.envSky.scale.setScalar(100); this.envScene.add(this.envSky);
    // a hint of city: warm ground and a darker horizon band so reflections are not pure sky
    const ground = new THREE.Mesh(new THREE.CircleGeometry(90, 24), new THREE.MeshBasicMaterial({ color: 0x6b6152 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -6; this.envScene.add(ground); this.envGround = ground;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(80, 80, 22, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xc9bca2, side: THREE.BackSide })); band.position.y = 4; this.envScene.add(band); this.envBand = band;
    this.lastBake = -99; this.envRT = null;
  }
  bakeIBL() {
    if (!this.pmrem) return; const u = this.envSky.material.uniforms, s = this.sky.material.uniforms;
    for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) u[k].value = s[k].value; u.sunPosition.value.copy(this.sunDir);
    const n = this.night; this.envGround.material.color.setRGB(lerp(0.42, 0.03, n), lerp(0.38, 0.03, n), lerp(0.32, 0.05, n));
    this.envBand.material.color.setRGB(lerp(0.78, 0.05, n), lerp(0.73, 0.06, n), lerp(0.64, 0.1, n)); this.envSky.visible = n < 0.97;
    const rt = this.pmrem.fromScene(this.envScene, 0.02); if (this.envRT) this.envRT.dispose(); this.envRT = rt; this.scene.environment = rt.texture;
  }

  // hours: 0..24
  update(hours, focus, dt) {
    this.time = hours;
    // sun path: rises 5.5, sets 19
    const dayT = (hours - 5.5) / 13.5; // 0..1 across day
    const elev = Math.sin(clamp(dayT, -0.25, 1.25) * Math.PI) * 68; // degrees
    const azim = 100 - dayT * 200; // east -> west (via south)
    const phi = THREE.MathUtils.degToRad(90 - elev), theta = THREE.MathUtils.degToRad(azim);
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    const sunUp = smoothstep(-6, 8, elev);
    this.night = 1 - smoothstep(-8, 4, elev);
    const dusk = clamp(1 - Math.abs(elev - 3) / 14, 0, 1) * (1 - this.night * 0.6);

    this.sky.material.uniforms.sunPosition.value.copy(this.sunDir);
    this.sky.material.uniforms.rayleigh.value = lerp(1.2, 3.2, dusk);
    this.sky.material.uniforms.turbidity.value = lerp(3.2, 8, dusk);
    this.sky.visible = this.night < 0.995;

    // moon opposite to sun
    const moonDir = _v.copy(this.sunDir).multiplyScalar(-1); moonDir.y = Math.abs(moonDir.y) * 0.8 + 0.25; moonDir.normalize();
    this.moon.position.copy(focus).addScaledVector(moonDir, 700); this.moon.material.opacity = this.night;
    this.moon.visible = this.night > 0.02;
    this.stars.position.copy(focus); this.stars.position.y = 0; this.stars.material.opacity = this.night * 0.95; this.stars.visible = this.night > 0.02;
    this.stars.rotation.y = hours * 0.05;

    // Light: sun by day, moonlight by night
    const lightDir = this.night > 0.5 ? moonDir : this.sunDir;
    const sunColor = new THREE.Color().setRGB(1, lerp(0.95, 0.62, dusk), lerp(0.9, 0.42, dusk));
    const moonColor = new THREE.Color(0x8fa6d8);
    if (this.night > 0.5) { this.sun.color.copy(moonColor); this.sun.intensity = 0.32 * smoothstep(0.5, 1, this.night); }
    else { this.sun.color.copy(sunColor); this.sun.intensity = 3.1 * sunUp * (1 - (this.cloud || 0) * 0.72); }
    this.hemi.intensity = this.pmrem ? lerp(0.8, 0.18, this.night) : lerp(1.05, 0.2, this.night);
    if (this.pmrem) { this.scene.environmentIntensity = lerp(0.32, 0.12, this.night); if (Math.abs(hours - this.lastBake) > 0.2 || Math.abs((this.cloud || 0) - (this.lastCloud || 0)) > 0.08) { this.lastBake = hours; this.lastCloud = this.cloud || 0; this.bakeIBL(); } }
    this.hemi.color.setRGB(lerp(0.74, 0.25, this.night), lerp(0.83, 0.33, this.night), lerp(1.0, 0.55, this.night));
    this.hemi.groundColor.setRGB(lerp(0.5, 0.06, this.night), lerp(0.47, 0.06, this.night), lerp(0.42, 0.09, this.night));

    // Fog color
    const fc = this._fogColor.copy(this._dayFog).lerp(this._duskFog, dusk * 0.7).lerp(this._nightFog, this.night);
    const cl = this.cloud || 0; fc.lerp(this._cloudFog || (this._cloudFog = new THREE.Color(0x9aa2ab)), cl * 0.7 * (1 - this.night)); this.fog.color.copy(fc); this.fog.density = this.fogDensity * lerp(1, 1.5, this.night) * (1 + cl * 0.9);
    this.sky.material.uniforms.turbidity.value += cl * 10; this.sky.material.uniforms.rayleigh.value *= 1 - cl * 0.6; this.sky.material.uniforms.mieCoefficient.value = 0.0028 + cl * 0.02;

    // Shadow camera follows focus, snapped to texels to avoid shimmering
    const R = this.shadowRange; const texel = (2 * R) / this.shadowRes;
    _m.lookAt(_v.set(0, 0, 0), lightDir.clone().negate(), new THREE.Vector3(0, 1, 0));
    _q.setFromRotationMatrix(_m);
    const ls = focus.clone().applyQuaternion(_q.clone().invert());
    ls.x = Math.round(ls.x / texel) * texel; ls.y = Math.round(ls.y / texel) * texel;
    const snapped = ls.applyQuaternion(_q);
    this.sun.target.position.copy(snapped);
    this.sun.position.copy(snapped).addScaledVector(lightDir, 250);
    this.sun.castShadow = this.sun.intensity > 0.05;
  }

  exposure() { return lerp(0.88, 1.2, this.night); }
}
