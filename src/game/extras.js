// World extras for "הרשת": planks between rooftops, basement passages (מעברי מרתפים)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function installExtras(G) {
  // ---------- roof bridges ----------
  G.buildRoofBridges = function () {
    const B = this.city.buildings; const geos = []; this.roofPlanks = [];
    const ladderTops = this.city.ladders.map(l => ({ x: l.tx, z: l.tz, h: l.top }));
    const reachable = b => ladderTops.some(t => t.x > b.x0 - 1 && t.x < b.x1 + 1 && t.z > b.z0 - 1 && t.z < b.z1 + 1);
    const cands = [];
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const a = B[i], b = B[j]; if (Math.abs(a.h - b.h) > 1.3 || Math.min(a.h, b.h) < 5) continue;
      // gap along x
      for (const [lo, hi, axis] of [[a, b, 'x'], [b, a, 'x'], [a, b, 'z'], [b, a, 'z']]) {
        const gap = axis === 'x' ? hi.x0 - lo.x1 : hi.z0 - lo.z1; if (gap < 1.2 || gap > 5.5) continue;
        const o0 = axis === 'x' ? Math.max(lo.z0, hi.z0) : Math.max(lo.x0, hi.x0), o1 = axis === 'x' ? Math.min(lo.z1, hi.z1) : Math.min(lo.x1, hi.x1); if (o1 - o0 < 4) continue;
        const score = (reachable(lo) ? 1 : 0) + (reachable(hi) ? 1 : 0) + (Math.abs(lo.h - hi.h) < 0.4 ? 0.5 : 0);
        cands.push({ lo, hi, axis, gap, mid: (o0 + o1) / 2, y: Math.max(lo.h, hi.h), y0: Math.min(lo.h, hi.h), score });
      }
    }
    cands.sort((p, q) => q.score - p.score);
    const used = new Set();
    for (const c of cands) {
      if (this.roofPlanks.length >= 70) break; const key = c.lo.x0 + ',' + c.lo.z0; if (used.has(key + c.axis)) continue; used.add(key + c.axis);
      const w = 0.7, ext = 0.7; let x0, x1, z0, z1;
      if (c.axis === 'x') { x0 = c.lo.x1 - ext; x1 = c.hi.x0 + ext; z0 = c.mid - w / 2; z1 = c.mid + w / 2; } else { z0 = c.lo.z1 - ext; z1 = c.hi.z0 + ext; x0 = c.mid - w / 2; x1 = c.mid + w / 2; }
      const g = new THREE.BoxGeometry(x1 - x0, 0.07, z1 - z0); g.translate((x0 + x1) / 2, c.y + 0.4, (z0 + z1) / 2); geos.push(g);
      // a plank laid over the parapets (0.55 high) – walk up onto the parapet, over the gap
      this.city.addCollider(x0, x1, c.y0, c.y + 0.43, z0, z1, { nav: false, opaque: false });
      this.roofPlanks.push({ x0, x1, z0, z1, y: c.y + 0.43 });
    }
    if (geos.length) { const m = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.9 })); m.castShadow = true; m.receiveShadow = true; this.scene.add(m); }
  };
  G.checkRoof = function () {
    const p = this.player.pos; if (p.y < 4 || !this.roofPlanks) return;
    for (const r of this.roofPlanks) if (p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1 && Math.abs(p.y - r.y) < 0.3) { this.season.unlock('roof'); if (!this._roofTip) { this._roofTip = 1; this.ui.toast('🪵 על הקרש בין הגגות… לא להסתכל למטה'); } }
  };

  // ---------- basement passages ----------
  G.buildTunnels = function () {
    const spots = this.city.hideSpots.filter(h => h.type === 'stair'); const picked = [];
    // spread: one per 120m cell
    const seen = new Set();
    for (const h of spots) { const k = Math.floor((h.x + 320) / 160) + ',' + Math.floor((h.z + 320) / 160); if (seen.has(k)) continue;
      const ox = Math.cos(h.ry) * 2.2, oz = -Math.sin(h.ry) * 2.2; const x = h.x + ox, z = h.z + oz; if (!this.city.navFree(x, z)) continue; seen.add(k); picked.push({ id: 't' + picked.length, x, z, ry: h.ry }); }
    this.tunnels = picked;
    for (const t of picked) t.links = picked.filter(q => q !== t).sort((a, b) => Math.hypot(a.x - t.x, a.z - t.z) - Math.hypot(b.x - t.x, b.z - t.z)).slice(0, 3).map(q => q.id);
    for (const t of picked) for (const id of t.links) { const q = picked.find(p => p.id === id); if (!q.links.includes(t.id)) q.links.push(t.id); }
    // cellar door meshes
    const geos = []; for (const t of picked) { const g = new THREE.BoxGeometry(1.1, 0.12, 0.9); g.rotateX(-0.35); g.rotateY(t.ry); g.translate(t.x, 0.35, t.z); geos.push(g); const fr = new THREE.BoxGeometry(1.3, 0.3, 1.1); fr.rotateY(t.ry); fr.translate(t.x, 0.15, t.z); geos.push(fr); }
    if (geos.length) { const m = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ color: 0x3a4a3a, roughness: 0.7, metalness: 0.3 })); m.castShadow = true; this.scene.add(m); }
  };
  G.useTunnel = function (t) {
    const S = this.season; const first = !S.tunnelsFound[t.id]; S.tunnelsFound[t.id] = 1;
    const apps = t.links.map(id => this.tunnels.find(q => q.id === id)).map(q => ({ icon: S.tunnelsFound[q.id] ? '🚪' : '❔', label: S.tunnelsFound[q.id] ? `יציאה ב${S.streetAt(q.x, q.z)}` : `מעבר לא מוכר – כיוון ${S.streetAt(q.x, q.z)}`, sub: `${Math.round(Math.hypot(q.x - t.x, q.z - t.z))} מ' מתחת לבניינים`, fn: () => this.travelTunnel(t, q) }));
    if (first) this.ui.toast('🔦 גילית מרתף עם מעברים לבניינים אחרים!');
    this._apps = apps; this.ui.showPhone(true, apps, 'מרתפים'); this.player.anim.phone = 1;
  };
  G.travelTunnel = function (a, b) {
    this.togglePhone(false); const S = this.season; this.ui.fade(1); this.audio.door('metal', 2);
    setTimeout(() => {
      S.tunnelsFound[b.id] = 1; S.record.tunnels++; S.unlock('tunnel');
      this.player.teleport(b.x + Math.sin(b.ry) * 1.2, b.z + Math.cos(b.ry) * 1.2, b.ry); this.rig.yaw = b.ry + Math.PI;
      this.setTime(this.state.hours + 0.05);
      if (this.wanted.stars > 0) { this.wanted.lost = true; this.wanted.unseen = Math.max(this.wanted.unseen, 8 + this.wanted.stars * 2); this.police.loseTrack(); for (const o of this.police.officers) o.sawHide = false; }
      this.ui.fade(0); this.ui.toast(`יצאת מהמרתף ב${S.streetAt(b.x, b.z)}. מ"צ מחפשים אותך במקום אחר.`);
    }, 900);
  };
}
