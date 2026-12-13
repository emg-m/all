// "החוטפים הגיעו" – summoning a non-violent protest crowd that blocks MP officers and jeeps
import { FlowField } from '../world/nav.js';
import { mulberry32 } from '../engine/util.js';

export const CHANTS = ['אנחנו לא מתגייסים!', 'תורתו אומנותו!', 'לא נזוז מכאן!', 'עזבו את הבחורים!', 'שחררו אותו!', 'לא נוותר!', 'אנחנו לומדים!', 'החוטפים הגיעו!', 'צבע שחור!', 'כולנו יחד!'];

export class Protest {
  constructor(people, police, city, nav) {
    this.people = people; this.police = police; this.city = city; this.nav = nav; this.rnd = mulberry32(1948);
    this.state = 'ready'; this.cooldown = 0; this.timer = 0; this.toSpawn = 0; this.spawned = 0; this.spawnRate = 20;
    this.flow = new FlowField(nav, 360); this.flowT = 0; this.cap = 350; this.reputation = 0; this.bubbleT = 0; this.focus = null;
    this.onPhone = null; this.onBubble = null; this.onStart = null; this.onEnd = null; this.duration = 45; this.extraTarget = null;
  }
  get cooldownMax() { return Math.max(40, 75 - this.reputation * 2); }
  get size() { return Math.min(this.cap, 30 + this.reputation * 10); }
  ready() { return this.state === 'ready'; }

  trigger(player, { forced = false, size = null, target = null } = {}) {
    if (this.state !== 'ready' && !forced) return false;
    this.state = 'phone'; this.timer = 3; this.focus = player; this.toSpawn = size ?? this.size; this.spawned = 0;
    this.spawnRate = 18 + this.reputation * 3; this.extraTarget = target; this.forcedTarget = !!(target && forced); this.onPhone?.(this.toSpawn);
    return true;
  }

  activeCount() { let n = 0; for (const a of this.people.agents) if (a.kind === 'protester' && a.state !== 'leave') n++; return n; }

  update(dt, ctx) {
    const P = ctx.player;
    if (this.state === 'cooldown') { this.cooldown -= dt; if (this.cooldown <= 0) this.state = 'ready'; }
    if (this.state === 'phone') { this.timer -= dt; if (this.timer <= 0) { this.state = 'active'; this.timer = this.duration; this.convertPedestrians(P.pos); this.onStart?.(); } }
    if (this.state === 'active') {
      this.timer -= dt;
      // spawn waves
      let n = Math.min(this.toSpawn - this.spawned, Math.ceil(this.spawnRate * dt + this.rnd()));
      while (n-- > 0) { if (!this.spawnOne(P.pos)) break; this.spawned++; }
      if (this.timer <= 0) this.disperse();
    }
    const any = this.people.agents.some(a => a.kind === 'protester');
    if (any) {
      this.flowT -= dt; if (this.flowT <= 0) { this.flow.compute(P.pos.x, P.pos.z); this.flowT = 0.6; }
      // chant rhythm & bubbles
      const beat = Math.floor(ctx.time / 2.6) % 2 === 0;
      for (const a of this.people.agents) if (a.kind === 'protester') a.chant = beat;
      this.bubbleT -= dt;
      if (this.bubbleT <= 0) { this.bubbleT = 0.5 + this.rnd() * 0.6; this.pickBubble(ctx); }
    } else if (this.state === 'dispersing') { this.state = 'cooldown'; this.onEnd?.(); }
  }

  spawnOne(p) {
    const sp = this.city.spawnPoints; const r = this.rnd;
    for (let k = 0; k < 14; k++) {
      const s = sp[Math.floor(r() * sp.length)]; const d = Math.hypot(s.x - p.x, s.z - p.z);
      if (d < 22 || d > 95) continue;
      if (!this.city.navFree(s.x, s.z)) continue;
      const a = this.people.spawnProtester(s.x + (r() - 0.5) * 1.5, s.z + (r() - 0.5) * 1.5, this.pickTarget(p), {});
      return !!a;
    }
    // fallback: around the player at distance
    for (let k = 0; k < 10; k++) { const ang = r() * Math.PI * 2, d = 30 + r() * 30; const x = p.x + Math.cos(ang) * d, z = p.z + Math.sin(ang) * d; if (this.city.navFree(x, z)) return !!this.people.spawnProtester(x, z, this.pickTarget(p), {}); }
    return false;
  }

  pickTarget(p) {
    const r = this.rnd(); const pl = this.focus;
    if (this.extraTarget && r < (this.forcedTarget ? 0.8 : 0.45)) { const t = this.extraTarget; return { kind: 'extra', get: () => t, sit: true }; }
    const chasers = this.police.officers.filter(o => (o.state === 'chase' || o.state === 'search' || o.state === 'suspicious') && Math.hypot(o.x - p.x, o.z - p.z) < 70);
    const jeeps = this.police.jeeps.filter(j => Math.hypot(j.pos.x - p.x, j.pos.z - p.z) < 90);
    if (chasers.length && r < 0.55) { const o = chasers[Math.floor(this.rnd() * chasers.length)]; return { kind: 'officer', get: () => (this.police.officers.includes(o) ? o : pl.pos) }; }
    if (jeeps.length && r < 0.72) { const j = jeeps[Math.floor(this.rnd() * jeeps.length)]; return { kind: 'jeep', get: () => j.pos, sit: true }; }
    return { kind: 'player', get: () => pl.pos };
  }

  convertPedestrians(p) {
    for (const a of this.people.agents) {
      if ((a.kind === 'ped' || a.kind === 'idle' || a.kind === 'shopper') && Math.hypot(a.x - p.x, a.z - p.z) < 45 && this.rnd() < 0.7) {
        a.prevKind = a.kind; a.kind = 'protester'; a.state = 'arrive'; a.target = this.pickTarget(p); a.ring = 2 + this.rnd() * 5; a.ang = this.rnd() * Math.PI * 2; a.speed = 3 + this.rnd(); a.converted = true; a.timer = 0; this.people.ringFor(a);
      }
    }
  }

  disperse() {
    this.state = 'dispersing'; this.cooldown = this.cooldownMax;
    const sp = this.city.spawnPoints;
    for (const a of this.people.agents) if (a.kind === 'protester') {
      if (a.converted) { a.kind = a.prevKind; a.state = null; a.anim.cheer = 0; a.sitWant = false; continue; }
      a.state = 'leave'; a.sitWant = false; let best = sp[0], bd = 1e9;
      for (let k = 0; k < 8; k++) { const s = sp[Math.floor(this.rnd() * sp.length)]; const d = Math.hypot(s.x - a.x, s.z - a.z); if (d > 15 && d < bd) { bd = d; best = s; } }
      a.leaveTo = best; a.timer = 0;
    }
  }

  pickBubble(ctx) {
    const cam = ctx.camPos; let cands = [];
    for (const a of this.people.agents) if (a.kind === 'protester' && a.state === 'mill' && (a.x - cam.x) ** 2 + (a.z - cam.z) ** 2 < 900) cands.push(a);
    if (!cands.length) return;
    const a = cands[Math.floor(this.rnd() * cands.length)];
    this.onBubble?.(a, CHANTS[Math.floor(this.rnd() * CHANTS.length)]);
  }

  // how many protesters surround a point
  around(x, z, r = 4) { return this.people.near(x, z, r, this._t || (this._t = []), a => a.kind === 'protester' && a.state !== 'leave').length; }
}
