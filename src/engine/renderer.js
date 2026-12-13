// Renderer, post-processing and quality presets
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { setMaxAniso } from './textures.js';

export const QUALITY = {
  low: { name: 'נמוכה', shadow: 1024, shadowType: THREE.PCFShadowMap, shadowRange: 55, far: 200, fog: 0.0052, post: false, ao: false, pixelRatio: 1, detailDist: 70, lampLights: 4, crowdDetailDist: 40 },
  medium: { name: 'בינונית', shadow: 2048, shadowType: THREE.PCFShadowMap, shadowRange: 80, far: 320, fog: 0.0034, post: true, ao: false, pixelRatio: 1.25, detailDist: 120, lampLights: 6, crowdDetailDist: 70 },
  high: { name: 'גבוהה', shadow: 4096, shadowType: THREE.PCFShadowMap, shadowRange: 110, far: 480, fog: 0.0024, post: true, ao: true, pixelRatio: 2, detailDist: 180, lampLights: 9, crowdDetailDist: 100 },
};

const VignetteShader = {
  uniforms: { tDiffuse: { value: null }, uStrength: { value: 0.35 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uSat: { value: 1.05 }, uAlert: { value: 0 }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uStrength; uniform vec3 uTint; uniform float uSat; uniform float uAlert; uniform float uTime; varying vec2 vUv;
  void main(){ vec4 c=texture2D(tDiffuse,vUv); float l=dot(c.rgb,vec3(0.299,0.587,0.114)); c.rgb=mix(vec3(l),c.rgb,uSat)*uTint;
    vec2 d=vUv-0.5; float v=smoothstep(0.85,0.2,length(d)*(1.0+uStrength)); c.rgb*=mix(1.0,v,0.85);
    float edge=smoothstep(0.35,0.75,length(d)); float pulse=0.5+0.5*sin(uTime*6.0); c.rgb=mix(c.rgb, vec3(0.9,0.12,0.1), edge*uAlert*0.35*pulse);
    gl_FragColor=c; }`,
};

export class Renderer {
  constructor(container) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: false });
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(r.domElement);
    r.domElement.id = 'gl';
    setMaxAniso(Math.min(8, r.capabilities.getMaxAnisotropy()));
    this.quality = QUALITY.medium; this.qualityKey = 'medium';
    this.composer = null; this.scene = null; this.camera = null;
    window.addEventListener('resize', () => this.resize());
  }

  setup(scene, camera) {
    this.scene = scene; this.camera = camera; this.buildComposer(); this.resize();
  }

  buildComposer() {
    const q = this.quality; const r = this.renderer;
    if (this.composer) { this.composer.dispose?.(); this.composer = null; }
    if (!q.post) return;
    const size = r.getSize(new THREE.Vector2());
    const composer = new EffectComposer(r);
    composer.addPass(new RenderPass(this.scene, this.camera));
    if (q.ao) {
      const ao = new GTAOPass(this.scene, this.camera, size.x, size.y);
      ao.output = GTAOPass.OUTPUT.Default;
      ao.blendIntensity = 0.85;
      ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1.2, scale: 1.0, samples: 12 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      composer.addPass(ao); this.ao = ao;
    } else this.ao = null;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.28, 0.5, 0.88);
    composer.addPass(this.bloom);
    composer.addPass(new OutputPass());
    this.vignette = new ShaderPass(VignetteShader);
    composer.addPass(this.vignette);
    this.composer = composer;
  }

  setQuality(key) {
    this.qualityKey = key; this.quality = QUALITY[key] || QUALITY.medium;
    const r = this.renderer; const q = this.quality;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    r.shadowMap.type = q.shadowType; r.shadowMap.needsUpdate = true;
    if (this.scene) { this.scene.traverse(o => { if (o.material) { const m = Array.isArray(o.material) ? o.material : [o.material]; m.forEach(mm => (mm.needsUpdate = true)); } }); }
    if (this.scene) this.buildComposer();
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight; this.renderer.setSize(w, h);
    if (this.camera) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    if (this.composer) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(w, h); }
  }

  setFx({ night = 0, alert = 0, time = 0, bloom = null } = {}) {
    if (this.vignette) {
      const u = this.vignette.uniforms; u.uAlert.value = alert; u.uTime.value = time;
      u.uStrength.value = 0.15 + night * 0.25;
      u.uTint.value.set(1 - night * 0.05, 1 - night * 0.02, 1 + night * 0.06);
      u.uSat.value = 1.08 - night * 0.25;
    }
    if (this.bloom) { this.bloom.strength = bloom ?? (0.08 + night * 0.32); this.bloom.threshold = 3.2 - night * 2.2; }
  }

  render() {
    if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.camera);
  }
}
