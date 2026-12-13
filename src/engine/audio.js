// Procedural WebAudio: footsteps, siren, radio, ambience (city/birds/crickets), crowd, UI cues and adaptive music
export class Audio {
  constructor() { this.ctx = null; this.vol = { master: 0.8, music: 0.4, sfx: 0.9 }; this.started = false; this.stars = 0; this.night = 0; this.crowd = 0; this.siren = 0; this.musicOn = true; this.nextBeat = 0; this.step16 = 0; this.chord = 0; }

  start() {
    if (this.started) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC(); this.started = true;
    this.master = c.createGain(); this.master.gain.value = this.vol.master;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; this.master.connect(comp); comp.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = this.vol.sfx; this.sfx.connect(this.master);
    this.music = c.createGain(); this.music.gain.value = this.vol.music * 0.5; this.music.connect(this.master);
    this.amb = c.createGain(); this.amb.gain.value = 0.5; this.amb.connect(this.master);
    // reverb for music & ambience
    this.verb = c.createConvolver(); this.verb.buffer = this.impulse(2.4); const vg = c.createGain(); vg.gain.value = 0.35; this.verb.connect(vg); vg.connect(this.master);
    this.noiseBuf = this.makeNoise(2, 'white'); this.brownBuf = this.makeNoise(4, 'brown');
    this.setupAmbience(); this.setupSiren(); this.setupCrowd(); this.setupEngine(); this.initVoices();
    this.nextBeat = c.currentTime + 0.2;
  }
  impulse(sec) { const c = this.ctx; const n = c.sampleRate * sec; const b = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.5); } return b; }
  makeNoise(sec, kind) {
    const c = this.ctx; const n = c.sampleRate * sec; const b = c.createBuffer(1, n, c.sampleRate); const d = b.getChannelData(0); let last = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
    return b;
  }
  setVolumes(v) { Object.assign(this.vol, v); if (!this.ctx) return; this.master.gain.value = this.vol.master; this.music.gain.value = this.vol.music * 0.5; this.sfx.gain.value = this.vol.sfx; }
  noiseSrc(buf = this.noiseBuf, loop = false) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = loop; return s; }
  env(g, t, a, d, peak) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }

  // ---- one-shots ----
  footstep(surface, intensity = 0.5) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const s = this.noiseSrc(); const f = c.createBiquadFilter(); const g = c.createGain();
    const cfg = { asphalt: ['lowpass', 900, 0.05], stone: ['bandpass', 1700, 0.045], roof: ['bandpass', 600, 0.06], metal: ['bandpass', 2600, 0.08], grass: ['highpass', 2500, 0.07], dirt: ['lowpass', 1200, 0.07] }[surface] || ['lowpass', 1000, 0.05];
    f.type = cfg[0]; f.frequency.value = cfg[1] * (0.9 + Math.random() * 0.2); f.Q.value = surface === 'metal' ? 8 : 1.2;
    s.connect(f); f.connect(g); g.connect(this.sfx); this.env(g, t, 0.003, cfg[2], 0.55 * intensity + 0.12); s.start(t, Math.random() * 1.5); s.stop(t + 0.15);
    // heel thump
    const o2 = c.createOscillator(); const g2 = c.createGain(); o2.frequency.setValueAtTime(surface === 'roof' ? 130 : 95 + Math.random() * 20, t); o2.frequency.exponentialRampToValueAtTime(45, t + 0.07); o2.connect(g2); g2.connect(this.sfx); this.env(g2, t, 0.002, 0.07, 0.35 * intensity + 0.06); o2.start(t); o2.stop(t + 0.1);
    if (intensity > 0.8 && Math.random() < 0.5) this.rustle(0.08);
    if (surface === 'metal') { const o = c.createOscillator(); const og = c.createGain(); o.frequency.value = 340 + Math.random() * 60; o.connect(og); og.connect(this.sfx); this.env(og, t, 0.002, 0.12, 0.05); o.start(t); o.stop(t + 0.15); }
  }
  rustle(v = 0.06) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const s = this.noiseSrc(); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3200 + Math.random() * 1500; f.Q.value = 0.8; const g = c.createGain(); s.connect(f); f.connect(g); g.connect(this.sfx); this.env(g, t + 0.05, 0.04, 0.12, v); s.start(t, Math.random()); s.stop(t + 0.3); }
  // positional helper: volume by distance
  dv(dist, range = 60) { return Math.max(0, 1 - dist / range); }
  whistle(dist = 10) { if (!this.ctx) return; const v = this.dv(dist, 90); if (v <= 0) return; const c = this.ctx, t = c.currentTime; const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 2900; const lfo = c.createOscillator(); lfo.frequency.value = 28; const lg = c.createGain(); lg.gain.value = 180; lfo.connect(lg); lg.connect(o.frequency); const g = c.createGain(); o.connect(g); g.connect(this.sfx);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.22 * v, t + 0.03); g.gain.setValueAtTime(0.22 * v, t + 0.35); g.gain.linearRampToValueAtTime(0, t + 0.4); g.gain.linearRampToValueAtTime(0.22 * v, t + 0.47); g.gain.setValueAtTime(0.22 * v, t + 0.9); g.gain.linearRampToValueAtTime(0, t + 1.0);
    o.start(t); lfo.start(t); o.stop(t + 1.05); lfo.stop(t + 1.05); }
  // "voice": formant-filtered noise syllables (used when no speech voice is available)
  voice(dist = 8, pitch = 1, syl = 6, loud = 0.5) { if (!this.ctx) return; const v = this.dv(dist, 45) * loud; if (v <= 0.01) return; const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 120 * pitch; const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.Q.value = 6; const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.Q.value = 8; const g = c.createGain(); g.gain.value = 0;
    o.connect(f1); o.connect(f2); f1.connect(g); f2.connect(g); g.connect(this.sfx); let tt = t;
    const F = [[730, 1090], [270, 2290], [530, 1840], [570, 840], [300, 870], [660, 1700]];
    for (let i = 0; i < syl; i++) { const [a, b] = F[Math.floor(Math.random() * F.length)]; const d = 0.07 + Math.random() * 0.1; f1.frequency.setValueAtTime(a * pitch, tt); f2.frequency.setValueAtTime(b * pitch, tt); o.frequency.setValueAtTime(120 * pitch * (1 + (Math.random() - 0.4) * 0.25), tt); g.gain.setValueAtTime(0.0, tt); g.gain.linearRampToValueAtTime(0.5 * v, tt + 0.02); g.gain.linearRampToValueAtTime(0.0, tt + d); tt += d + 0.02; }
    o.start(t); o.stop(tt + 0.05); }
  // spoken lines through the system's Hebrew voice, if the computer has one
  speak(text, { dist = 5, pitch = 1, rate = 1.1 } = {}) {
    if (!this.voices || dist > 30 || !window.speechSynthesis) return false;
    const vo = this.heVoice; if (!vo) return false; if (speechSynthesis.speaking && this._speakT > performance.now()) return true;
    const u = new SpeechSynthesisUtterance(text.replace(/["']/g, '')); u.voice = vo; u.lang = vo.lang; u.pitch = pitch; u.rate = rate; u.volume = Math.max(0.15, (1 - dist / 30)) * this.vol.sfx * this.vol.master;
    speechSynthesis.cancel(); speechSynthesis.speak(u); this._speakT = performance.now() + 1500; return true;
  }
  initVoices() { if (!window.speechSynthesis) return; const pick = () => { const vs = speechSynthesis.getVoices(); this.heVoice = vs.find(v => /^he|^iw/i.test(v.lang)) || null; }; pick(); speechSynthesis.onvoiceschanged = pick; }
  heartbeat(v = 0.3) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime; for (const [d, a] of [[0, 1], [0.22, 0.7]]) { const o = c.createOscillator(); const g = c.createGain(); o.frequency.setValueAtTime(70, t + d); o.frequency.exponentialRampToValueAtTime(38, t + d + 0.12); o.connect(g); g.connect(this.sfx); this.env(g, t + d, 0.005, 0.14, v * a); o.start(t + d); o.stop(t + d + 0.2); } }
  breath(v = 0.08, inhale = true) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const s = this.noiseSrc(); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = inhale ? 1500 : 900; f.Q.value = 0.7; const g = c.createGain(); s.connect(f); f.connect(g); g.connect(this.sfx); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.12); g.gain.linearRampToValueAtTime(0, t + 0.35); s.start(t, Math.random()); s.stop(t + 0.4); }
  door(kind = 'car', dist = 0) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const vol = 1 / (1 + dist / 7); const s = this.noiseSrc(); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = kind === 'car' ? 700 : 2400; const g = c.createGain(); s.connect(f); f.connect(g); g.connect(this.sfx); this.env(g, t, 0.003, 0.12, 0.5 * vol); s.start(t, Math.random()); s.stop(t + 0.2); this.thud(0.5 * vol);
    if (kind === 'metal') { for (const fr of [180, 263, 397]) { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = fr; const og = c.createGain(); const ff = c.createBiquadFilter(); ff.type = 'lowpass'; ff.frequency.value = 1500; o.connect(ff); ff.connect(og); og.connect(this.sfx); og.connect(this.verb); this.env(og, t, 0.002, 0.9, 0.06); o.start(t); o.stop(t + 1); } } }
  keys() { if (!this.ctx) return; const c = this.ctx, t = c.currentTime; for (let i = 0; i < 6; i++) { const o = c.createOscillator(); o.frequency.value = 3000 + Math.random() * 3000; const g = c.createGain(); o.connect(g); g.connect(this.sfx); const tt = t + i * 0.04 + Math.random() * 0.03; this.env(g, tt, 0.001, 0.08, 0.05); o.start(tt); o.stop(tt + 0.1); } }
  pick() { if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const s = this.noiseSrc(); const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 4000; const g = c.createGain(); s.connect(f); f.connect(g); g.connect(this.sfx); this.env(g, t, 0.001, 0.02, 0.25); s.start(t, Math.random()); s.stop(t + 0.04); }
  buzzer(v = 0.15) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const o = c.createOscillator(); o.type = 'square'; o.frequency.value = 220; const g = c.createGain(); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; o.connect(f); f.connect(g); g.connect(this.sfx); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.02); g.gain.setValueAtTime(v, t + 0.8); g.gain.linearRampToValueAtTime(0, t + 0.85); o.start(t); o.stop(t + 0.9); }
  crash(power = 6, dist = 0) {
    if (!this.ctx) return; const v = Math.min(1, power / 14) * this.dv(dist, 80); if (v <= 0.02) return; const c = this.ctx, t = c.currentTime;
    const s = this.noiseSrc(); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(3000, t); f.frequency.exponentialRampToValueAtTime(300, t + 0.4); const g = c.createGain(); s.connect(f); f.connect(g); g.connect(this.sfx); this.env(g, t, 0.002, 0.45, 0.9 * v); s.start(t, Math.random()); s.stop(t + 0.5);
    const o = c.createOscillator(); const og = c.createGain(); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.3); o.connect(og); og.connect(this.sfx); this.env(og, t, 0.002, 0.35, 0.9 * v); o.start(t); o.stop(t + 0.4);
    if (power > 9) for (let i = 0; i < 8; i++) { const oo = c.createOscillator(); oo.frequency.value = 2500 + Math.random() * 5000; const gg = c.createGain(); oo.connect(gg); gg.connect(this.sfx); const tt = t + 0.05 + Math.random() * 0.4; this.env(gg, tt, 0.001, 0.12, 0.06 * v); oo.start(tt); oo.stop(tt + 0.15); }
  }
  bell(dist = 0) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const v = this.dv(dist, 40); for (const d of [0, 0.16]) for (const fr of [2100, 3300]) { const o = c.createOscillator(); o.frequency.value = fr; const g = c.createGain(); o.connect(g); g.connect(this.sfx); this.env(g, t + d, 0.002, 0.5, 0.12 * v); o.start(t + d); o.stop(t + d + 0.55); } }
  thud(v = 0.4) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const o = c.createOscillator(); const g = c.createGain(); o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.2); o.connect(g); g.connect(this.sfx); this.env(g, t, 0.005, 0.25, v); o.start(t); o.stop(t + 0.3); }
  stone(dist = 10) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const v = Math.max(0.05, 1 - dist / 40);
    for (let i = 0; i < 3; i++) { const s = this.noiseSrc(); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2500 + Math.random() * 1500; f.Q.value = 6; const g = c.createGain(); s.connect(f); f.connect(g); g.connect(this.sfx); const tt = t + i * (0.09 + Math.random() * 0.05); this.env(g, tt, 0.002, 0.05, 0.3 * v / (i + 1)); s.start(tt, Math.random()); s.stop(tt + 0.1); } }
  whoosh() { if (!this.ctx) return; const c = this.ctx, t = c.currentTime; const s = this.noiseSrc(); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 2; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(2000, t + 0.25); const g = c.createGain(); s.connect(f); f.connect(g); g.connect(this.sfx); this.env(g, t, 0.05, 0.25, 0.15); s.start(t); s.stop(t + 0.4); }
  horn(dist = 20, kind = 'car', len = 0.35) { if (!this.ctx) return; if (kind === 'bicycle') return this.bell(dist); const c = this.ctx, t = c.currentTime; const v = Math.max(0.03, 0.55 * (1 - dist / 90)); const frs = kind === 'bus' || kind === 'truck' ? [220, 277] : kind === 'scooter' ? [620, 740] : kind === 'jeep' ? [330, 392] : [415, 520]; for (const fr of frs) { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = fr; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800; const g = c.createGain(); o.connect(f); f.connect(g); g.connect(this.sfx); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * 0.3, t + 0.02); g.gain.setValueAtTime(v * 0.3, t + len); g.gain.linearRampToValueAtTime(0, t + len + 0.05); o.start(t); o.stop(t + len + 0.1); } }
  radio() {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime;
    const s = this.noiseSrc(); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1600; f.Q.value = 1.5; const g = c.createGain(); s.connect(f); f.connect(g); g.connect(this.sfx);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.02); g.gain.setValueAtTime(0.12, t + 0.08); g.gain.linearRampToValueAtTime(0.0, t + 0.1);
    // "voice" = modulated band noise
    const s2 = this.noiseSrc(); const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 900; f2.Q.value = 4; const g2 = c.createGain(); g2.gain.value = 0; s2.connect(f2); f2.connect(g2); g2.connect(this.sfx);
    let tt = t + 0.12; for (let i = 0; i < 10; i++) { const d = 0.05 + Math.random() * 0.12; g2.gain.setValueAtTime(0.08 + Math.random() * 0.08, tt); f2.frequency.setValueAtTime(600 + Math.random() * 900, tt); tt += d; g2.gain.setValueAtTime(0.0, tt); tt += Math.random() * 0.05; }
    s.start(t); s.stop(t + 0.12); s2.start(t + 0.1, Math.random()); s2.stop(tt + 0.05);
    const o = c.createOscillator(); o.frequency.value = 1400; const og = c.createGain(); o.connect(og); og.connect(this.sfx); og.gain.setValueAtTime(0.05, tt); og.gain.setValueAtTime(0, tt + 0.06); o.start(tt); o.stop(tt + 0.08);
  }
  ui(kind) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime;
    const tone = (fr, st, dur, type = 'sine', vol = 0.15, dst = this.sfx) => { const o = c.createOscillator(); o.type = type; o.frequency.value = fr; const g = c.createGain(); o.connect(g); g.connect(dst); this.env(g, t + st, 0.01, dur, vol); o.start(t + st); o.stop(t + st + dur + 0.05); };
    if (kind === 'click') tone(880, 0, 0.05, 'triangle', 0.08);
    if (kind === 'phone') { tone(1318, 0, 0.12); tone(1760, 0.14, 0.2); tone(1318, 0.5, 0.12); tone(1760, 0.64, 0.2); }
    if (kind === 'objective') { tone(587, 0, 0.15, 'triangle', 0.12); tone(880, 0.12, 0.3, 'triangle', 0.12); }
    if (kind === 'complete') { [587, 740, 880, 1175].forEach((f, i) => tone(f, i * 0.12, 0.35, 'triangle', 0.13)); }
    if (kind === 'arrest') { [440, 415, 392, 294].forEach((f, i) => tone(f, i * 0.22, 0.4, 'sawtooth', 0.06)); }
    if (kind === 'alert') { tone(660, 0, 0.08, 'square', 0.06); tone(990, 0.09, 0.12, 'square', 0.06); }
    if (kind === 'suspicious') tone(520, 0, 0.18, 'sine', 0.07);
    if (kind === 'pickup') { tone(988, 0, 0.08, 'sine', 0.1); tone(1319, 0.07, 0.15, 'sine', 0.1); }
    if (kind === 'star') { tone(330, 0, 0.25, 'sawtooth', 0.05); tone(311, 0.2, 0.3, 'sawtooth', 0.05); }
  }

  // ---- loops ----
  setupAmbience() {
    const c = this.ctx; const s = this.noiseSrc(this.brownBuf, true); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380; this.cityG = c.createGain(); this.cityG.gain.value = 0.18; s.connect(f); f.connect(this.cityG); this.cityG.connect(this.amb); s.start();
    this.birdT = 0; this.cricketT = 0; this.hornT = 5;
  }
  bird() { const c = this.ctx, t = c.currentTime; const o = c.createOscillator(); const g = c.createGain(); o.connect(g); g.connect(this.amb); g.connect(this.verb); const base = 2500 + Math.random() * 2500; let tt = t; const n = 2 + Math.floor(Math.random() * 5);
    g.gain.value = 0; for (let i = 0; i < n; i++) { o.frequency.setValueAtTime(base, tt); o.frequency.exponentialRampToValueAtTime(base * (0.7 + Math.random() * 0.8), tt + 0.07); g.gain.setValueAtTime(0.025, tt); g.gain.setValueAtTime(0, tt + 0.07); tt += 0.09 + Math.random() * 0.06; }
    o.start(t); o.stop(tt + 0.05); }
  cricket() { const c = this.ctx, t = c.currentTime; const o = c.createOscillator(); o.frequency.value = 4300 + Math.random() * 600; const g = c.createGain(); g.gain.value = 0; o.connect(g); g.connect(this.amb);
    let tt = t; for (let i = 0; i < 3; i++) { for (let k = 0; k < 4; k++) { g.gain.setValueAtTime(0.012, tt); g.gain.setValueAtTime(0, tt + 0.012); tt += 0.025; } tt += 0.12; } o.start(t); o.stop(tt); }
  setupEngine() {
    const c = this.ctx; this.engG = c.createGain(); this.engG.gain.value = 0; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; f.Q.value = 2; this.engF = f;
    this.engO1 = c.createOscillator(); this.engO1.type = 'sawtooth'; this.engO2 = c.createOscillator(); this.engO2.type = 'square'; const g2 = c.createGain(); g2.gain.value = 0.5;
    this.engO1.connect(f); this.engO2.connect(g2); g2.connect(f); f.connect(this.engG); this.engG.connect(this.sfx);
    const ns = this.noiseSrc(this.brownBuf, true); const nf = c.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 500; this.engN = c.createGain(); this.engN.gain.value = 0; ns.connect(nf); nf.connect(this.engN); this.engN.connect(this.sfx); ns.start();
    this.engO1.frequency.value = 40; this.engO2.frequency.value = 20; this.engO1.start(); this.engO2.start();
    // tyre screech
    const ss = this.noiseSrc(this.noiseBuf, true); const sf = c.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 1900; sf.Q.value = 9; this.scrG = c.createGain(); this.scrG.gain.value = 0; ss.connect(sf); sf.connect(this.scrG); this.scrG.connect(this.sfx); ss.start();
    // nearby traffic hum
    const hs = this.noiseSrc(this.brownBuf, true); const hf = c.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 260; this.humG = c.createGain(); this.humG.gain.value = 0; hs.connect(hf); hf.connect(this.humG); this.humG.connect(this.sfx); hs.start(0, 1.3);
    this.wind = c.createGain(); this.wind.gain.value = 0; const ws = this.noiseSrc(this.brownBuf, true); const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 700; wf.Q.value = 0.6; ws.connect(wf); wf.connect(this.wind); this.wind.connect(this.amb); ws.start(0, 2.1);
    this.rain = c.createGain(); this.rain.gain.value = 0; const rs = this.noiseSrc(undefined, true); const rf = c.createBiquadFilter(); rf.type = 'highpass'; rf.frequency.value = 1800; const rf2 = c.createBiquadFilter(); rf2.type = 'lowpass'; rf2.frequency.value = 9000; rs.connect(rf); rf.connect(rf2); rf2.connect(this.rain); this.rain.connect(this.amb); rs.start(0, 0.7);
  }
  // per-frame vehicle sound state: {type, rpm 0..1, throttle, speed, slip} or null
  setEngine(e, dt) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    if (!e || e.type === 'bicycle') { this.engG.gain.setTargetAtTime(0, t, 0.15); this.engN.gain.setTargetAtTime(0, t, 0.15); this.scrG.gain.setTargetAtTime(e && e.slip > 4 && e.speed > 4 ? 0.06 : 0, t, 0.08); return; }
    const big = e.type === 'bus' || e.type === 'truck'; const small = e.type === 'scooter';
    const base = big ? 28 : small ? 70 : e.type === 'jeep' ? 34 : 40; const span = big ? 55 : small ? 160 : 110;
    const f = base + e.rpm * span; this.engO1.frequency.setTargetAtTime(f, t, 0.05); this.engO2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    this.engF.frequency.setTargetAtTime(400 + e.rpm * 1400 + e.throttle * 600, t, 0.08);
    this.engG.gain.setTargetAtTime((0.06 + e.throttle * 0.08 + e.rpm * 0.05) * (small ? 0.8 : 1), t, 0.08);
    this.engN.gain.setTargetAtTime(Math.min(0.25, e.speed / 120 + 0.02), t, 0.2);
    this.scrG.gain.setTargetAtTime(e.slip > 3.5 && e.speed > 5 ? Math.min(0.22, (e.slip - 3.5) * 0.05) : 0, t, 0.05);
  }
  setTrafficHum(v) { if (this.humG) this.humG.gain.setTargetAtTime(Math.min(0.35, v), this.ctx.currentTime, 0.3); }
  setRain(v) { if (this.rain) this.rain.gain.setTargetAtTime(v, this.ctx.currentTime, 1.2); if (v > 0.05 && Math.random() < 0.0015 * v) this.thunder(); }
  thunder() { const c = this.ctx, t = c.currentTime + 0.5 + Math.random() * 2; const s = this.noiseSrc(this.brownBuf); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220; const g = c.createGain(); s.connect(f); f.connect(g); g.connect(this.amb); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.15); g.gain.exponentialRampToValueAtTime(0.001, t + 3.5); s.start(t, Math.random()); s.stop(t + 3.6); }
  setWind(v) { if (this.wind) this.wind.gain.setTargetAtTime(v, this.ctx.currentTime, 0.5); }
  pigeon() { const c = this.ctx, t = c.currentTime; const o = c.createOscillator(); o.type = 'sine'; const g = c.createGain(); o.connect(g); g.connect(this.amb); let tt = t; for (let i = 0; i < 3; i++) { o.frequency.setValueAtTime(380, tt); o.frequency.linearRampToValueAtTime(300, tt + 0.25); g.gain.setValueAtTime(0, tt); g.gain.linearRampToValueAtTime(0.035, tt + 0.05); g.gain.linearRampToValueAtTime(0, tt + 0.28); tt += 0.4; } o.start(t); o.stop(tt); }
  dog() { const c = this.ctx, t = c.currentTime; for (let i = 0; i < 2; i++) { const tt = t + i * 0.35; const s = this.noiseSrc(); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 3; const g = c.createGain(); s.connect(f); f.connect(g); g.connect(this.amb); g.connect(this.verb); this.env(g, tt, 0.01, 0.16, 0.05); s.start(tt, Math.random()); s.stop(tt + 0.2); } }
  setupSiren() {
    const c = this.ctx; this.sirenO = c.createOscillator(); this.sirenO.type = 'sawtooth'; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400;
    this.sirenG = c.createGain(); this.sirenG.gain.value = 0; this.sirenO.connect(f); f.connect(this.sirenG); this.sirenG.connect(this.sfx);
    const lfo = c.createOscillator(); lfo.type = 'triangle'; lfo.frequency.value = 0.35; const lg = c.createGain(); lg.gain.value = 380; lfo.connect(lg); lg.connect(this.sirenO.frequency); this.sirenO.frequency.value = 950;
    this.sirenO.start(); lfo.start();
  }
  setupCrowd() {
    const c = this.ctx; this.crowdG = c.createGain(); this.crowdG.gain.value = 0; this.crowdG.connect(this.sfx); this.crowdG.connect(this.verb);
    this.crowdLayers = [];
    for (const fr of [350, 620, 950, 1500]) { const s = this.noiseSrc(this.noiseBuf, true); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = fr; f.Q.value = 2.5; const g = c.createGain(); g.gain.value = 0.5; s.connect(f); f.connect(g); g.connect(this.crowdG); s.start(0, Math.random()); this.crowdLayers.push({ g, f, fr }); }
    // chant voice: formant filters on noise + pulse
    this.chantG = c.createGain(); this.chantG.gain.value = 0; this.chantG.connect(this.crowdG);
    const s = this.noiseSrc(this.noiseBuf, true); const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 700; f1.Q.value = 5; const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1150; f2.Q.value = 6;
    s.connect(f1); s.connect(f2); f1.connect(this.chantG); f2.connect(this.chantG); s.start(); this.chantF = [f1, f2];
    this.chantT = 0;
  }

  // ---- music ----
  note(fr, t, dur, { type = 'sawtooth', vol = 0.08, cut = 1200, q = 1, attack = 0.01, rel = 0.2, dst = null } = {}) {
    const c = this.ctx; const o = c.createOscillator(); o.type = type; o.frequency.value = fr; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; f.Q.value = q; const g = c.createGain();
    o.connect(f); f.connect(g); g.connect(dst || this.music); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.setValueAtTime(vol, t + Math.max(attack, dur - rel)); g.gain.linearRampToValueAtTime(0, t + dur); o.start(t); o.stop(t + dur + 0.05); return o;
  }
  kick(t, v = 0.5) { const c = this.ctx; const o = c.createOscillator(); const g = c.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.15); o.connect(g); g.connect(this.music); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3); o.start(t); o.stop(t + 0.32); }
  hat(t, v = 0.06) { const c = this.ctx; const s = this.noiseSrc(); const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000; const g = c.createGain(); s.connect(f); f.connect(g); g.connect(this.music); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05); s.start(t, Math.random()); s.stop(t + 0.06); }
  snare(t, v = 0.12) { const c = this.ctx; const s = this.noiseSrc(); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; const g = c.createGain(); s.connect(f); f.connect(g); g.connect(this.music); g.connect(this.verb); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15); s.start(t, Math.random()); s.stop(t + 0.16); }

  scheduleMusic() {
    const c = this.ctx; const st = this.stars; const bpm = st === 0 ? 76 : 96 + st * 8; const s16 = 60 / bpm / 4;
    // D Phrygian-dominant flavoured minor progression (original)
    const D = 73.42; const ratio = n => Math.pow(2, n / 12);
    const prog = [[0, 3, 7], [-2, 1, 5], [-4, 0, 3], [-5, -1, 2]]; // Dm, Bb(ish), Gm, A-ish
    const scale = [0, 1, 4, 5, 7, 8, 10, 12];
    while (this.nextBeat < c.currentTime + 0.15) {
      const t = this.nextBeat; const i = this.step16 % 16; const bar = Math.floor(this.step16 / 16);
      const ch = prog[bar % 4];
      if (i === 0 && this.musicOn) { // pad
        for (const n of ch) this.note(D * 2 * ratio(n), t, s16 * 16, { type: 'triangle', vol: 0.025 + st * 0.004, cut: 900 + st * 200, attack: 0.6, rel: 0.8, dst: this.verb });
        for (const n of ch) this.note(D * 2 * ratio(n) * 1.004, t, s16 * 16, { type: 'sawtooth', vol: 0.008, cut: 700, attack: 0.8, rel: 0.8 });
      }
      if (this.musicOn) {
        // bass ostinato
        const bassPat = st === 0 ? [0, -1, -1, -1, -1, -1, -1, -1, 0, -1, -1, -1, -1, -1, -1, -1] : [0, -1, 0, -1, 12, -1, 0, -1, 0, -1, 0, 7, -1, 0, 10, -1];
        const bn = bassPat[i]; if (bn >= 0) this.note(D * ratio(ch[0] + bn), t, s16 * (st ? 1.6 : 6), { type: 'sawtooth', vol: st ? 0.07 : 0.05, cut: 300 + st * 120, q: 4, attack: 0.005, rel: 0.1 });
        // melody (sparse, calm) / arpeggio (tense)
        if (st === 0 && (i === 6 || i === 12) && Math.random() < 0.5) { const n = scale[Math.floor(Math.random() * scale.length)]; this.note(D * 4 * ratio(n + ch[0] % 12), t, s16 * 6, { type: 'triangle', vol: 0.035, cut: 2500, attack: 0.01, rel: 0.5, dst: this.verb }); }
        if (st >= 2 && i % 2 === 0) { const n = ch[(i / 2) % 3]; this.note(D * 4 * ratio(n), t, s16 * 1.5, { type: 'square', vol: 0.018, cut: 1800, attack: 0.002, rel: 0.05 }); }
        // drums
        if (st >= 1) { if (i % 4 === 0) this.kick(t, 0.35 + st * 0.04); if (i % 2 === 1 || st >= 3) this.hat(t, 0.03 + st * 0.008); if (st >= 2 && (i === 4 || i === 12)) this.snare(t); }
        // tension strings
        if (st >= 3 && i === 0) { this.note(D * 8 * ratio(ch[2]), t, s16 * 16, { type: 'sawtooth', vol: 0.012, cut: 3000, attack: 1.5, rel: 0.5 }); }
      }
      this.nextBeat += s16; this.step16++;
    }
  }

  update(dt, state) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx; Object.assign(this, state);
    const t = c.currentTime;
    // ambience
    this.cityG.gain.setTargetAtTime(0.14 + (1 - this.night) * 0.08, t, 0.5);
    this.birdT -= dt; if (this.birdT <= 0) { this.birdT = 1.5 + Math.random() * 5; if (this.night < 0.4) this.bird(); }
    this.cricketT -= dt; if (this.cricketT <= 0) { this.cricketT = 0.4 + Math.random() * 1.2; if (this.night > 0.6) this.cricket(); }
    this.hornT -= dt; if (this.hornT <= 0) { this.hornT = 8 + Math.random() * 20; this.horn(50 + Math.random() * 30); }
    this.pigT = (this.pigT ?? 6) - dt; if (this.pigT <= 0) { this.pigT = 7 + Math.random() * 14; if (this.night < 0.4) this.pigeon(); else if (Math.random() < 0.35) this.dog(); }
    // body: heartbeat when hunted, breathing when exhausted
    this.hbT = (this.hbT ?? 0) - dt; const tension = Math.max(this.detect || 0, this.stars > 0 && !this.lost ? 0.7 : 0);
    if (tension > 0.45 && this.hbT <= 0) { this.hbT = 1.05 - tension * 0.45; this.heartbeat(0.12 + tension * 0.18); }
    this.brT = (this.brT ?? 0) - dt; if (this.tired && this.brT <= 0) { this.brT = 0.55; this._inh = !this._inh; this.breath(0.07, this._inh); }
    // siren
    this.sirenG.gain.setTargetAtTime(this.siren * 0.07, t, 0.3);
    // crowd
    const cr = Math.min(1, this.crowd);
    this.crowdG.gain.setTargetAtTime(cr * 0.7, t, 0.6);
    for (const L of this.crowdLayers) L.g.gain.setTargetAtTime(0.35 + Math.random() * 0.5, t, 0.15);
    this.chantT += dt; const beat = (this.chantT % 2.6) / 2.6; const syl = Math.floor(beat * 8);
    const on = this.chanting && [0, 1, 2, 4, 5].includes(syl); this.chantG.gain.setTargetAtTime(on ? 0.9 : 0.1, t, 0.03);
    if (on) { this.chantF[0].frequency.setTargetAtTime([700, 500, 800, 0, 650, 450, 0, 0][syl] || 600, t, 0.02); this.chantF[1].frequency.setTargetAtTime([1150, 1700, 1200, 0, 1000, 1900, 0, 0][syl] || 1100, t, 0.02); }
    this.scheduleMusic();
  }
}
