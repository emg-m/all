// Temporary bootstrap for stage 1 (engine + city)
import * as THREE from 'three';
import { Renderer } from './engine/renderer.js';
import { Environment } from './engine/sky.js';
import { City } from './world/city.js';

const tick = () => new Promise(r => setTimeout(r, 0));
async function boot() {
  const R = new Renderer(document.getElementById('app'));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 500);
  const env = new Environment(scene);
  await tick();
  const city = new City(scene); city.build();
  R.setup(scene, camera); R.setQuality(new URLSearchParams(location.search).get('q') || 'medium'); env.configure(R.quality);
  camera.far = R.quality.far; camera.updateProjectionMatrix();
  document.getElementById('loading').style.opacity = 0; setTimeout(() => document.getElementById('loading').remove(), 600);
  const hours = parseFloat(new URLSearchParams(location.search).get('t') || '10');
  let t = 0; const clock = new THREE.Clock();
  window.__stats = { colliders: city.colliders.length, buildings: city.buildings.length, lamps: city.lamps.length };
  function loop() {
    const dt = Math.min(0.05, clock.getDelta()); t += dt;
    const a = t * 0.05; const focus = new THREE.Vector3(Math.cos(a) * 60, 0, Math.sin(a) * 60);
    camera.position.set(focus.x + 40, 35, focus.z + 40); camera.lookAt(focus);
    env.update(hours, focus, dt); city.setNight(env.night, focus, R.quality.lampLights); city.updateLOD(camera.position, R.quality.detailDist);
    R.renderer.toneMappingExposure = env.exposure(); R.setFx({ night: env.night, time: t });
    R.render(); requestAnimationFrame(loop);
  }
  loop();
}
boot().catch(e => { console.error(e); document.getElementById('load-text').textContent = 'שגיאה: ' + e.message; });
