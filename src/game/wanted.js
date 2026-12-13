// Wanted level (1-5 stars), escalation and cool-down
export class Wanted {
  constructor(police) { this.police = police; this.stars = 0; this.chaseTime = 0; this.unseen = 0; this.lost = false; this.spawned = { responders: 0, jeeps: 0, roadblocks: 0 }; this.onChange = null; }
  reset() { this.stars = 0; this.chaseTime = 0; this.unseen = 0; this.lost = false; this.spawned = { responders: 0, jeeps: 0, roadblocks: 0 }; }
  set(n) { const old = this.stars; this.stars = Math.max(0, Math.min(5, n)); if (old !== this.stars) this.onChange?.(this.stars, old); }
  reduce(n) { this.set(this.stars - n); this.chaseTime = [0, 0, 15, 35, 60, 90][this.stars] || 0; if (this.stars === 0) this.calm(); }
  calm() { this.police.calmDown(); this.police.clearRoadblocks(); this.lost = false; this.unseen = 0; this.chaseTime = 0; this.spawned = { responders: 0, jeeps: 0, roadblocks: 0 }; }
  update(dt, ctx) {
    const P = this.police; const p = ctx.player.pos;
    if (P.chasing && this.stars === 0) this.set(1);
    if (this.stars === 0) { P.dismissResponders(p); return; }
    if (P.anySees) {
      this.unseen = 0; this.lost = false; this.chaseTime += dt * (ctx.minStars ? 1.5 : 1);
      const t = this.chaseTime; const s = t > 90 ? 5 : t > 60 ? 4 : t > 35 ? 3 : t > 15 ? 2 : 1;
      if (s > this.stars) this.set(s);
    } else {
      const k = ctx.player.hidden ? (ctx.player.hidden.full ? 1.7 : 1.3) : ctx.crowdDensity >= 4 ? 1.5 : 1;
      this.unseen += dt * k;
      const loseAt = 6 + this.stars * 2, dropAt = 16 + this.stars * 4;
      if (!this.lost && this.unseen > loseAt) { this.lost = true; P.loseTrack(); }
      if (this.unseen > dropAt) { this.unseen = loseAt; this.reduce(1); }
    }
    // escalation
    const sp = this.spawned;
    if (this.stars >= 2 && sp.responders < 4) { P.spawnResponders(4 - sp.responders, P.lastSeen || p); sp.responders = 4; }
    if (this.stars >= 2 && sp.jeeps < 1) { const j = P.addJeep(true, p); j.extra = true; sp.jeeps = 1; }
    if (this.stars >= 3 && sp.jeeps < 2) { const j = P.addJeep(true, p); j.extra = true; sp.jeeps = 2; }
    if (this.stars >= 4 && sp.roadblocks < 2) { P.addRoadblock(p); P.addRoadblock(p); sp.roadblocks = 2; }
    if (this.stars >= 4 && sp.responders < 8) { P.spawnResponders(8 - sp.responders, P.lastSeen || p); sp.responders = 8; }
    if (this.stars >= 5 && sp.jeeps < 3) { const j = P.addJeep(true, p); j.extra = true; sp.jeeps = 3; P.spawnResponders(4, p); }
  }
}
