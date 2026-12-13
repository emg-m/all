// Story missions (8 main) + side missions. Data-driven steps with enter/update/marker hooks.
import * as THREE from 'three';
import { mulberry32 } from '../engine/util.js';

const H = 'יוסי';
const d = (who, text) => ({ who, text });

// ---------- helpers ----------
function dist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
function goto(text, target, radius = 4, extra = {}) {
  return { text, marker: g => (typeof target === 'function' ? target(g) : target), update: (g) => { const t = typeof target === 'function' ? target(g) : target; return t && dist(g.player.pos, t) < radius && (!extra.noStars || g.wanted.stars === 0) && (!extra.ground || g.player.pos.y < 1.2); }, ...extra };
}
function talk(text, where, label, lines, extra = {}) {
  return { text, marker: g => (typeof where === 'function' ? where(g) : where), interact: g => { const w = typeof where === 'function' ? where(g) : where; return { x: w.x, z: w.z, label, radius: 2.4 }; }, onInteract: (g, s) => { g.ui.dialog(typeof lines === 'function' ? lines(g) : lines, () => { s.done = true; extra.after?.(g); }); }, update: (g, dt, s) => !!s.done, ...extra };
}

// world beacons for items
export function makeBeacon(scene, color = 0xffd36a) {
  const g = new THREE.Group();
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 40, 16, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  col.position.y = 20; g.add(col);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 2 }));
  gem.position.y = 2.2; g.add(gem); g.userData.gem = gem; scene.add(g); return g;
}

function pagesSpots(g) {
  const rnd = mulberry32(613); const out = []; const c = g.city;
  while (out.length < 10) { const x = -280 + rnd() * 560, z = -280 + rnd() * 560; const k = c.cellIndex(x, z); if (k < 0 || c.nav[k] || c.ground[k] === 0 || c.ground[k] === 4) continue; if (Math.hypot(x - 240, z + 240) < 50) continue; out.push({ x, z }); }
  return out;
}

// find buildings in the same row (shared front & band), ordered along the row
function rowOf(city, B) {
  const same = city.buildings.filter(o => o.front === B.front && (B.front === 'n' || B.front === 's' ? Math.abs(o.z0 - B.z0) < 0.01 && Math.abs(o.z1 - B.z1) < 0.01 : Math.abs(o.x0 - B.x0) < 0.01 && Math.abs(o.x1 - B.x1) < 0.01));
  const horiz = B.front === 'n' || B.front === 's';
  same.sort((a, b) => (horiz ? a.x0 - b.x0 : a.z0 - b.z0));
  // keep contiguous run containing B
  const i = same.indexOf(B); let lo = i, hi = i;
  while (lo > 0 && Math.abs((horiz ? same[lo - 1].x1 : same[lo - 1].z1) - (horiz ? same[lo].x0 : same[lo].z0)) < 0.05) lo--;
  while (hi < same.length - 1 && Math.abs((horiz ? same[hi].x1 : same[hi].z1) - (horiz ? same[hi + 1].x0 : same[hi + 1].z0)) < 0.05) hi++;
  return { row: same.slice(lo, hi + 1), idx: i - lo, horiz };
}

// ---------- main story ----------
export const MAIN = [
  { id: 'm1', title: 'צו ראשון', rep: 2, time: 8.3,
    intro: [d('אבא', 'יוסי, הגיע מכתב בשבילך. מעטפה חומה, עם חותמת רשמית…'), d(H, 'צו ראשון? שוב? אבא, הסדר בישיבה מתחיל בעוד חצי שעה.'),
      d('אבא', 'שמעתי שיש סיורים של מ"צ ברחובות. תלך בשקט, תתכופף ליד הפינות, ואל תרוץ סתם. ריצה רק מושכת תשומת לב.'), d(H, 'אל תדאג, אבא. אני מכיר כל סמטה בשכונה.')],
    setup: g => { const h = g.city.landmarks.home; g.player.teleport(h.x, h.z, h.ry ?? 0); },
    steps: g => [
      { ...goto('צא מהבית והתקדם לעבר הרחוב', g2 => { const h = g2.city.landmarks.home; return { x: h.x + (h.x < -160 ? 12 : -12), z: h.z }; }, 5), enter: g2 => g2.ui.tip('תנועה: W A S D · מבט: עכבר · ריצה: Shift (מתישה) · התכופפות: C') },
      { ...goto('עבור ליד הסיור בלי שיבחינו בך. התכופף (C) כדי להיות שקט', g2 => ({ x: -120 + 8, z: 40 - 8 }), 6),
        enter: g2 => { g2.ui.tip('סימן שאלה מעל שוטר = חשד. סימן קריאה = מרדף. המד בראש המסך מראה כמה קרוב אתה להתגלות.'); g2.mission.spawned.push(g2.police.spawnOfficer({ x: -120 + 9, z: 80, role: 'patrol', loop: [{ x: -120 + 6.5, z: 60 }, { x: -120 + 6.5, z: 100 }] })); } },
      { ...goto('הגע לישיבה הגדולה', g2 => g2.city.landmarks.yeshiva.door, 3), enter: g2 => g2.ui.tip('M = מפה מלאה · E = הסתתרות בכניסות לבניינים, מאחורי פחים ובבתי כנסת · V = החלפת מצלמה') },
    ],
    outro: [d('ר\' אליעזר המשגיח', 'יוסי! טוב שהגעת בשלום. ראיתי מהחלון את הג\'יפים מסתובבים.'), d(H, 'קיבלתי צו. אבל אני לא עוזב את הלימוד.'), d('ר\' אליעזר המשגיח', 'שב ללמוד. ותזכור: בעיר הזאת יש לך הרבה חברים. כשצריך, הם יבואו.')] },

  { id: 'm2', title: 'החברותא', rep: 2, time: 11,
    intro: [d('מנחם', 'יוסי, יש לי בקשה. שכחתי את הספר שלי אצל דוד פרידמן, החברותא שלי.'), d(H, 'פרידמן? הבית שלו ממש ליד המחסום בכניסה לעיר!'),
      d('מנחם', 'אני יודע… אני לא יכול לצאת עכשיו. אם תצטרך להסיח את דעתם, זרוק אבן קטנה למקום אחר (G או לחיצה על העכבר). הם ילכו לבדוק את הרעש.')],
    setup: g => { const y = g.city.landmarks.yeshiva; g.player.teleport(y.x, y.z + 2, 0); },
    steps: g => [
      { ...talk('הגע לבית החברותא ודפוק בדלת', g2 => g2.city.landmarks.chavruta.door, 'לדפוק בדלת', [d('דוד פרידמן', 'יוסי? מה אתה עושה פה? המ"צ עומדים ממש מעבר לפינה!'), d(H, 'מנחם שלח אותי לקחת את הספר שלו.'), d('דוד פרידמן', 'הנה הוא. תיזהר בדרך חזרה, הם מסתובבים פה כל היום.')]),
        enter: g2 => { const c = g2.city.landmarks.chavruta; g2.ui.tip('זריקת אבן: G. כשהאבן נוחתת היא יוצרת רעש, והשוטרים הקרובים הולכים לבדוק אותו.'); for (const k of [-1, 1]) g2.mission.spawned.push(g2.police.spawnOfficer({ x: c.x + k * 8, z: c.z + 6, role: 'guard', guardYaw: k * 1.2 })); } },
      { ...goto('החזר את הספר למנחם בישיבה', g2 => g2.city.landmarks.yeshiva.door, 3), enter: g2 => g2.ui.item('📖 הספר של מנחם') },
    ],
    outro: [d('מנחם', 'הספר שלי! יוסי, אתה גיבור.'), d(H, 'גיבור? רק הלכתי בשקט ונעלמתי בזמן.'), d('מנחם', 'אגב… נכנסת לקבוצת "צבע שחור". אם המ"צ יתפסו אותך בפינה, תלחץ Q, וכל השכונה תגיע.')],
    after: g => { g.unlockProtest(); g.ui.toast('נפתח: "החוטפים הגיעו" (Q) · משימות צד זמינות בתפריט Tab'); } },

  { id: 'm3', title: 'השוק', rep: 3, time: 10.5,
    intro: [d('אבא', 'יוסי, ערב שבת היום. צריך חלות, יין, דגים ופירות מהשוק.'), d(H, 'שמעתי שיש סיור של מ"צ בשוק…'), d('אבא', 'אז תתערבב בין הקונים. בשוק יש כל כך הרבה אנשים, אף אחד לא ישים לב לעוד בחור אחד.')],
    setup: g => { const h = g.city.landmarks.home; g.player.teleport(h.x, h.z, 0); const m = g.city.landmarks.market; for (let i = 0; i < 3; i++) g.mission.spawned.push(g.police.spawnOfficer({ x: m.x0 + 4 + i * 10, z: m.z0 + 6, role: 'patrol', loop: g.city.patrolLoops.find(L => L.length === 4 && L[0].x === m.x0 + 1) || null })); },
    steps: g => {
      const m = g.city.landmarks.market; const items = [['חלות', -12, -8], ['יין', 10, -14], ['דגים', -14, 12], ['פירות', 12, 10]];
      return [{ text: 'אסוף מצרכים לשבת בדוכנים בשוק',
        enter: (g2, s) => { s.items = items.map(([n, dx, dz]) => ({ name: n, x: m.x + dx, z: m.z + dz, got: false })); s.beacons = s.items.map(it => { const b = makeBeacon(g2.scene, 0x7ad3ff); b.position.set(it.x, 0.2, it.z); return b; }); g2.ui.tip('בתוך המון של אנשים קשה מאוד לראות אותך. בשוק יש הרבה קונים.'); },
        progress: s => `${s.items.filter(i => i.got).length}/${s.items.length}`,
        markers: s => s.items.filter(i => !i.got),
        interacts: s => s.items.filter(i => !i.got).map(i => ({ x: i.x, z: i.z, label: 'לקנות ' + i.name, radius: 2.4, item: i })),
        onInteract: (g2, s, it) => { it.item.got = true; g2.audio.ui('pickup'); g2.ui.toast('✔ ' + it.item.name); const b = s.beacons[s.items.indexOf(it.item)]; g2.scene.remove(b); },
        update: (g2, dt, s) => s.items.every(i => i.got), exit: (g2, s) => s.beacons?.forEach(b => g2.scene.remove(b)) },
        { ...goto('חזור הביתה בלי שיעקבו אחריך (0 כוכבים)', g2 => g2.city.landmarks.home.door, 3, { noStars: true }) }];
    },
    outro: [d('אבא', 'כל הכבוד, יוסי! הכול פה. ועוד בלי שאף אחד הלך אחריך.'), d(H, 'למדתי משהו היום: בשוק אתה פשוט עוד אחד מאלף.')] },

  { id: 'm4', title: 'בלילה', rep: 3, time: 20.5,
    intro: [d('שמוליק (הודעה)', 'יוסי! החתונה שלי הערב באולמי שמחה. אתה חייב לבוא!'), d(H, 'בלילה… והאולם בקצה המזרחי של העיר. יש שם ג\'יפים כל הלילה.'),
      d('ברוך (הודעה)', 'תעבור קודם אצלי. יש לי מעיל וכובע אחרים בשבילך. עם בגדים אחרים, אף אחד לא יזהה אותך.')],
    setup: g => { const h = g.city.landmarks.home; g.player.teleport(h.x, h.z, 0); g.police.addJeep(); },
    steps: g => [
      { ...talk('הגע לברוך כדי להחליף בגדים', g2 => g2.city.landmarks.friend1.door, 'להחליף בגדים אצל ברוך', [d('ברוך', 'הנה מעיל אפור וכובע חום. אפילו אבא שלך לא יזהה אותך!'), d(H, 'תודה, ברוך. נתראה בחתונה.')], { after: g2 => g2.applyDisguise('disguise1') }),
        enter: g2 => g2.ui.tip('בלילה קל יותר להתחבא, אבל ליד פנסי רחוב רואים אותך היטב. תחפושת מקטינה את החשד ומורידה כוכבים.') },
      { ...goto('הגע לאולמי שמחה', g2 => g2.city.landmarks.hall.door, 3.5) },
    ],
    outro: [d('שמוליק', 'יוסי! הגעת! לא האמנתי שתצליח.'), d(H, 'לא הייתי מפספס את החתונה שלך בשום מצב. מזל טוב!'), d('שמוליק', 'עכשיו תיכנס לרקוד, ותשכח מהג\'יפים לכמה שעות.')] },

  { id: 'm5', title: 'הגגות', rep: 4, time: 16,
    intro: [d('אבא', 'יוסי! תסתכל מהחלון… המ"צ מקיפים את הבניין!'), d(H, 'מישהו הלשין. אני לא יכול לצאת מהדלת.'), d('אבא', 'עלה לגג. הגגות פה צמודים, ובקצה הרחוב יש סולם לחצר האחורית.'), d(H, 'נתראה בשטיבלך, אבא.')],
    setup: g => {
      const c = g.city; const h = c.landmarks.home;
      const home = c.buildings.reduce((b, B) => (!b || Math.hypot(B.cx - h.x, B.cz - h.z) < Math.hypot(b.cx - h.x, b.cz - h.z) ? B : b), null);
      const { row, idx, horiz } = rowOf(c, home);
      // pick exit building 2-3 along the row (direction with more room)
      const dir = idx < row.length / 2 ? 1 : -1; let j = idx; for (let k = 0; k < 3 && row[j + dir]; k++) j += dir;
      // place rooftop ladders where the next roof is higher
      for (let k = idx; k !== j; k += dir) {
        const A = row[k], B = row[k + dir]; if (B.h - A.h > 1.6) g.addRoofLadder(A, B, horiz, dir);
      }
      const E = row[j]; g.mission.exitB = E;
      const back = { n: 's', s: 'n', e: 'w', w: 'e' }[E.front];
      g.mission.exitLadder = g.addTempLadder(E, back);
      g.player.teleport(home.cx, home.cz, 0, home.h);
      // siege: officers in front of home + jeeps
      const F = c.frame(home, home.front);
      for (let k = 0; k < 5; k++) { const [x, z] = F.at(2 + k * (F.len - 4) / 4, 4 + (k % 2) * 2); g.mission.spawned.push(g.police.spawnOfficer({ x, z, role: 'guard', guardYaw: Math.atan2(home.cx - x, home.cz - z) })); }
      const [bx, bz] = c.frame(home, back).at(c.frame(home, back).len / 2, 3); g.mission.spawned.push(g.police.spawnOfficer({ x: bx, z: bz, role: 'guard', guardYaw: Math.atan2(home.cx - bx, home.cz - bz) }));
      g.wanted.set(1);
    },
    steps: g => [
      { ...goto('עבור על הגגות עד לסולם בקצה הרחוב', g2 => g2.mission.exitLadder ? { x: g2.mission.exitLadder.tx, z: g2.mission.exitLadder.tz } : null, 2.2), enter: g2 => g2.ui.tip('Space ליד קיר נמוך = טיפוס. כדי לעלות או לרדת בסולם, עמוד לידו ולחץ E. אל תתקרב לשולי הגג, כי מהרחוב יראו אותך.') },
      { ...goto('רד בסולם לחצר האחורית', g2 => g2.mission.exitLadder ? { x: g2.mission.exitLadder.x, z: g2.mission.exitLadder.z } : null, 2.5, { ground: true }) },
      { ...goto('הגע לשטיבלך ונתק את המעקב', g2 => g2.city.landmarks.shtiebel.door, 3, { noStars: true }) },
    ],
    outro: [d('אבא', 'ברוך השם, הגעת. הם עדיין עומדים מול הדלת שלנו ומחכים.'), d(H, 'שיחכו. הגגות של השכונה הזאת יותר טובים מכל כביש.')] },

  { id: 'm6', title: 'התחנה המרכזית', rep: 4, time: 13.5,
    intro: [d('הרב קלמן (טלפון)', 'יוסי, אתה צריך לצאת לכמה ימים לישיבה בעיר אחרת. קו 2 יוצא מהתחנה המרכזית בעוד כמה דקות.'), d(H, 'שמעתי שהציבו שם מחסום פתע.'), d('הרב קלמן (טלפון)', 'אז תהיה חכם: הסח את דעתם, תתערבב בקהל, או תזעיק את החבר\'ה. העיקר שתעלה על האוטובוס.')],
    setup: g => {
      const s = g.city.landmarks.station; const y = g.city.landmarks.yeshiva; g.player.teleport(y.x + 40, y.z - 30, 0);
      for (const [dx, dz] of [[-24, -6], [-8, -6], [8, -6], [24, -6]]) g.mission.spawned.push(g.police.spawnOfficer({ x: s.x + dx, z: s.z + dz, role: 'guard', guardYaw: Math.PI }));
      g.mission.spawned.push(g.police.spawnOfficer({ x: s.x, z: s.z + 20, role: 'patrol', loop: [{ x: s.x - 20, z: s.z + 18 }, { x: s.x + 20, z: s.z + 18 }, { x: s.x + 20, z: s.z + 34 }, { x: s.x - 20, z: s.z + 34 }] }));
      g.mission.bus = g.spawnParkedBus(s.bays[1]);
    },
    steps: g => [
      { ...talk('עלה על קו 2 ברציף', g2 => ({ x: g2.mission.bus.pos.x + 2.4, z: g2.mission.bus.pos.z }), 'לעלות על האוטובוס', [d('נהג', 'עולים, עולים. יש מקום מאחור.'), d(H, '(לוחש) רק שייסע כבר…')], { after: g2 => g2.boardBus(g2.mission.bus) }), enter: g2 => g2.ui.tip('ליד מחסום, כדאי להסיח את הדעת: אבן שתיפול במקום אחר, או הזעקה (Q).') },
      { text: 'האוטובוס יוצא מהתחנה…', update: (g2, dt, s) => { s.t = (s.t || 0) + dt; return s.t > 9; } },
    ],
    outro: [d(H, '(בהודעה) אני באוטובוס! עברנו את המחסום.'), d('הרב קלמן (טלפון)', 'יפה מאוד. נוסעים, לומדים כמה ימים, וחוזרים כשהמצב ירגע.')],
    after: g => g.unboardBus() },

  { id: 'm7', title: 'ההפגנה הגדולה', rep: 6, time: 15,
    intro: [d('ברוך (טלפון)', 'יוסי! עצרו את מנחם! הוא יושב בג\'יפ ליד הכיכר שמול הישיבה!'), d(H, 'אני בדרך. ברוך, תעיר את כולם. נצטרך את כל השכונה.'), d('ברוך (טלפון)', 'כשתהיה קרוב, תלחץ Q. אנחנו נדאג שיגיעו מאות.')],
    setup: g => { const y = g.city.landmarks.yeshiva; const jx = y.x + 20, jz = y.z + 22; g.mission.jeep = g.spawnParkedJeep(jx, jz, Math.PI / 2); g.player.teleport(y.x - 70, y.z + 60, 0);
      for (const [dx, dz] of [[3, 3], [-3, 3], [0, -3.5]]) g.mission.spawned.push(g.police.spawnOfficer({ x: jx + dx, z: jz + dz, role: 'guard', guardYaw: Math.atan2(dx, dz) })); },
    steps: g => [
      { ...goto('התקרב לג\'יפ בכיכר (בלי להיתפס)', g2 => g2.mission.jeep.pos, 40) },
      { text: 'לחץ Q כדי להזעיק את ההמון', marker: g2 => g2.mission.jeep.pos, enter: g2 => { g2.protest.state = g2.protest.state === 'cooldown' ? 'ready' : g2.protest.state; }, update: g2 => g2.protest.state === 'active' || g2.protest.state === 'phone', onQ: g2 => ({ size: Math.max(320, g2.protest.size), target: g2.mission.jeep.pos }) },
      { text: 'ההמון מקיף את הג\'יפ…', marker: g2 => g2.mission.jeep.pos, progress: s => `${Math.round((s.t || 0) / 8 * 100)}%`, update: (g2, dt, s) => { const n = g2.protest.around(g2.mission.jeep.pos.x, g2.mission.jeep.pos.z, 6); if (n >= 22) s.t = (s.t || 0) + dt; return (s.t || 0) > 8; },
        exit: g2 => { const j = g2.mission.jeep; g2.mission.friend = g2.people.addNPC(j.pos.x + 2, j.pos.z + 2.5, 0, { name: 'מנחם', colors: { jacket: 0x15151a } }); g2.mission.friend.follow = true; g2.ui.toast('מנחם שוחרר!'); for (const o of g2.mission.spawned) if (o) { o.state = 'guard'; o.guardYaw += 2; } } },
      { ...goto('הובל את מנחם לבית המדרש', g2 => g2.city.landmarks.beitmidrash.door, 3.5), enter: g2 => g2.ui.tip('מנחם הולך אחריך. שמור עליו קרוב.') },
    ],
    outro: [d('מנחם', 'יוסי… ראיתי מהג\'יפ איך מאות אנשים מתיישבים על הכביש. הם שרו!'), d(H, 'לא נגענו באף אחד. רק ישבנו, שרנו וחיכינו.'), d('מנחם', 'יש רק בעיה אחת. הטלפון שלי נשאר אצלם בבסיס, ויש בו את כל המספרים של החבר\'ה.')] },

  { id: 'm8', title: 'הבסיס', rep: 8, time: 23,
    intro: [d(H, 'הטלפון של מנחם בבסיס של המ"צ. אם הוא יישאר שם, כל החבר\'ה בבעיה.'), d('ברוך', 'יש חור בגדר בפינה הצפון-מערבית, מאחורי השיחים. ראיתי אותו כשעברתי שם.'), d(H, 'אז הלילה, בשקט. בלי לרוץ ובלי אורות.')],
    setup: g => { const b = g.city.landmarks.base; g.player.teleport(b.hole.x - 40, b.hole.z - 6, Math.PI / 2); g.police.addJeep(); },
    steps: g => [
      { ...goto('הגע לחור בגדר בפינה הצפון-מערבית', g2 => g2.city.landmarks.base.hole, 3) },
      { ...talk('הגע לשולחן במשרד המבצעים וקח את הטלפון', g2 => g2.city.landmarks.base.phone, 'לקחת את הטלפון', [d(H, '(לוחש) הנה הוא. "מנחם" חרוט על הכיסוי.'), d(H, '(לוחש) עכשיו לצאת בדיוק כמו שנכנסתי.')]), enter: g2 => g2.ui.tip('אם יראו אותך בתוך הבסיס, תתחיל מיד חיפוש של 3 כוכבים. התכופף והתקדם בצללים.'), insideBase: true },
      { ...goto('צא מהבסיס וחזור הביתה בלי מעקב', g2 => g2.city.landmarks.home.door, 3, { noStars: true }), enter: g2 => g2.ui.item('📱 הטלפון של מנחם') },
    ],
    outro: [d('מנחם', 'הטלפון שלי! איך… איך נכנסת לשם?'), d(H, 'בשקט, בסבלנות, ועם הרבה חברים טובים.'), d('ר\' אליעזר המשגיח', 'ועכשיו כולם בחזרה ללימוד. הצו יחכה, והספרים לא מחכים.'), d(H, 'סוף. תודה ששיחקתם!')],
    after: g => g.ui.credits() },
];

// ---------- side missions ----------
export const SIDE = [
  { id: 's1', title: 'דפים אבודים', desc: 'רוח פיזרה דפים של ספר ברחבי העיר. אסוף את כל עשרת הדפים.', rep: 2,
    start: g => ({ pages: pagesSpots(g).map(p => ({ ...p, got: false })) }),
    enter: (g, s) => { s.beacons = s.pages.map(p => { const b = makeBeacon(g.scene, 0xffffff); b.position.set(p.x, 0.2, p.z); b.scale.set(0.6, 0.6, 0.6); return b; }); },
    markers: s => s.pages.filter(p => !p.got), progress: s => `${s.pages.filter(p => p.got).length}/10`,
    update: (g, dt, s) => { s.pages.forEach((p, i) => { if (!p.got && Math.hypot(g.player.pos.x - p.x, g.player.pos.z - p.z) < 1.6) { p.got = true; g.audio.ui('pickup'); g.scene.remove(s.beacons[i]); g.ui.toast('דף נמצא!'); } }); return s.pages.every(p => p.got); },
    exit: (g, s) => s.beacons?.forEach(b => g.scene.remove(b)) },
  { id: 's2', title: 'סלים לזקנים', desc: 'עזור לשלושה זקנים להביא את הסלים מהשוק הביתה.', rep: 2,
    start: g => { const rnd = mulberry32(Date.now() & 0xffff); const doors = g.city.doors; return { k: 0, targets: [0, 1, 2].map(() => doors[Math.floor(rnd() * doors.length)]), carrying: false }; },
    markers: (s, g) => [s.carrying ? s.targets[s.k] : g.city.landmarks.market], progress: s => `${s.k}/3`,
    interacts: (s, g) => [s.carrying ? { ...s.targets[s.k], label: 'למסור את הסל', radius: 2.4 } : { x: g.city.landmarks.market.x, z: g.city.landmarks.market.z, label: 'לקחת סל מהזקן', radius: 4 }],
    onInteract: (g, s) => { if (s.carrying) { s.carrying = false; s.k++; g.audio.ui('pickup'); g.ui.toast('תודה רבה, בחור יקר!'); } else { s.carrying = true; g.ui.toast('לקחת סל. לך לבית המסומן במפה.'); } },
    update: (g, dt, s) => s.k >= 3 },
  { id: 's3', title: 'מניין בזמן', desc: 'הגבאי צריך עוד אחד למניין בבית המדרש. יש לך 90 שניות!', rep: 1,
    start: g => ({ t: 90 }), markers: (s, g) => [g.city.landmarks.beitmidrash.door], progress: s => `${Math.ceil(s.t)} שנ'`,
    update: (g, dt, s) => { s.t -= dt; if (s.t <= 0) { g.ui.toast('איחרת… המניין התחיל בלעדיך. נסה שוב.'); s.failed = true; return true; } return Math.hypot(g.player.pos.x - g.city.landmarks.beitmidrash.door.x, g.player.pos.z - g.city.landmarks.beitmidrash.door.z) < 3; } },
  { id: 's4', title: 'תליית מודעות', desc: 'קח מודעות על אסיפת שכונה ותלה אותן בחמש נקודות מסומנות.', rep: 2,
    start: g => { const rnd = mulberry32(4242); const B = g.city.buildings.filter(b => Math.hypot(b.cx, b.cz) < 200); const spots = []; while (spots.length < 5) { const b = B[Math.floor(rnd() * B.length)]; const F = g.city.frame(b, b.front); const [x, z] = F.at(F.len / 2 + 2, 0.9); if (g.city.navFree(x, z)) spots.push({ x, z, done: false }); } return { spots }; },
    markers: s => s.spots.filter(p => !p.done), progress: s => `${s.spots.filter(p => p.done).length}/5`,
    interacts: s => s.spots.filter(p => !p.done).map(p => ({ x: p.x, z: p.z, label: 'לתלות מודעה', radius: 2.2, spot: p })),
    onInteract: (g, s, it) => { it.spot.done = true; g.audio.ui('pickup'); g.suspiciousAct(2.5); },
    update: (g, dt, s) => s.spots.every(p => p.done) },
];
