// Story missions (12 main) + side missions. Data-driven steps with enter/update/marker hooks.
import * as THREE from 'three';
import { mulberry32 } from '../engine/util.js';
import { ROADS } from '../world/city.js';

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
    outro: [d('מנחם', 'הטלפון שלי! איך… איך נכנסת לשם?'), d(H, 'בשקט, בסבלנות, ועם הרבה חברים טובים.'), d('ר\' אליעזר המשגיח', 'ועכשיו כולם בחזרה ללימוד. הצו יחכה, והספרים לא מחכים.'), d(H, 'אבל משהו אומר לי שזה עוד לא נגמר…')] },

  // ---------- chapter 2: prison, chase, rescue, exodus ----------
  { id: 'm9', title: 'כלא 4', rep: 4, time: 22.5, jailOnArrest: false,
    intro: [d(H, '(לעצמו) מחסום פתע ליד התחנה. הם חיכו בדיוק לי.'), d('שומר', 'תא מספר 3. ארוחת בוקר בשש. כיבוי אורות עכשיו.'), d(H, '(לוחש) כלא 4… מישהו פה בכלל יוצא מכאן?'), d('אברימי (מהתא הסמוך)', 'פסססט. אתה החדש? בוא, תתקרב לקיר.')],
    setup: g => { g.jail.imprison({ story: true }); },
    steps: g => [
      { ...talk('דבר עם אברימי מהתא הסמוך (התקרב לקיר)', g2 => ({ x: g2.city.landmarks.jail.cells[3].x0 + 0.2, z: g2.city.landmarks.jail.cells[3].z - 0.6 }), 'לדבר עם אברימי', [
        d('אברימי', 'אני אברימי. גם אני לא התייצבתי. שלושה שבועות אני פה.'), d(H, 'יוסי. איך יוצאים מכאן?'),
        d('אברימי', 'יש לך כפית מארוחת הערב? עם קצת סבלנות היא פותחת את המנעול. רק כשהשומר במסדרון רחוק או עם הגב אליך.'),
        d('אברימי', 'אחר כך: המכבסה, בצד המערבי. כל לילה יוצאת משם משאית עם עגלות כביסה. ותיזהר מהזרקורים במגדלים.'),
        d(H, 'ואתה?'), d('אברימי', 'עליי הם שומרים מקרוב. תצא אתה. אם תוכל, תחזור בשבילי.')]) },
      { text: 'פרוץ את דלת התא כשהשומר לא מסתכל (עמוד ליד הדלת והחזק E)', marker: g2 => { const c = g2.city.landmarks.jail.cells[g2.jail.cell]; return { x: c.door.x, z: c.door.z }; }, update: g2 => g2.city.landmarks.jail.cells[g2.jail.cell].door.open },
      { ...goto('התגנב אל המכבסה במערב החצר – היזהר מהזרקורים', g2 => g2.city.landmarks.jail.laundry, 3.5), enter: g2 => g2.ui.tip('הזרקורים סורקים את החצר. בלילה רואים אותם היטב. עקוף אותם ונוע בצללים.') },
      { text: 'היכנס לעגלת הכביסה שליד המשאית (E)', marker: g2 => g2.city.landmarks.jail.laundryCart, update: g2 => !!g2.jail.ride && g2.jail.ride.phase === 'drive' },
      { text: 'המשאית יוצאת מהכלא… חכה בשקט', update: g2 => !g2.jail.imprisoned },
      { ...talk('הגע לבית של ברוך והחלף את בגדי האסיר', g2 => g2.city.landmarks.friend1.door, 'להחליף בגדים אצל ברוך', [d('ברוך', 'יוסי?! מה אתה לובש? מהר, תיכנס!'), d('ברוך', 'הנה מעיל וכובע. וברדיו כבר מדברים על "אסיר שנעלם מכלא 4".')], { after: g2 => g2.applyDisguise('disguise2') }) },
    ],
    outro: [d(H, 'הייתי שם רק לילה אחד. אבל אברימי עדיין בפנים.'), d('ברוך', 'קודם צריך להעלים אותך. יש לי טנדר ישן בחוץ. הוא לא יפה, אבל הוא נוסע.')] },

  { id: 'm10', title: 'המרדף', rep: 5, time: 17.5, jailOnArrest: true,
    intro: [d('ברוך', 'המפתחות בפנים. נחמן מחכה ליד התחנה המרכזית. משם, ישר למוסך של שלמה. שם אף אחד לא יחפש.'), d(H, 'ואם יזהו את הטנדר?'), d('ברוך', 'אז תיסע מהר, תפנה הרבה, ותסתתר בסמטאות. ג\'יפ לא נכנס לכל מקום.')],
    setup: g => { const f = g.city.landmarks.friend1; g.player.teleport(f.door.x, f.door.z, 0); g.player.setOutfit('disguise2');
      const car = g.traffic.spawn('pickup', { parked: true, ...g.curbNear(f.door.x, f.door.z), color: 0x7a5a2a }); g.mission.car = car; g.mission.vehicles.push(car); },
    steps: g => [
      { text: 'היכנס לטנדר של ברוך (F)', marker: g2 => g2.mission.car.pos, update: g2 => g2.driving.v === g2.mission.car, enter: g2 => g2.ui.tip('F = כניסה לרכב ויציאה ממנו. W/S = גז ובלם, A/D = היגוי, רווח = בלם יד, H = צופר. עם כמה כוכבים ג\'יפים ירדפו אחריך.') },
      { ...goto('סע לתחנה המרכזית לאסוף את נחמן', g2 => g2.city.landmarks.station, 14), enter: g2 => { g2.wanted.set(3); g2.ui.toast('ג\'יפ של מ"צ זיהה את הטנדר!', 'warn'); g2.audio.radio(); } },
      { text: 'נתק את המרדף – אפס כוכבים', update: g2 => g2.wanted.stars === 0, enter: g2 => { g2.ui.toast('נחמן קפץ לטנדר! "סע, סע, סע!"'); if (g2.wanted.stars < 2) g2.wanted.set(2); } },
      { ...goto('החבא את הטנדר במוסך של שלמה', g2 => g2.city.landmarks.garage, 8, { noStars: true }) },
    ],
    outro: [d('שלמה המוסכניק', 'שוב אתם? טוב, טוב. תכניסו פנימה, ואני אצבע אותו מחר בירוק.'), d('נחמן', 'יוסי, שמעתי משהו: מחר בבוקר מעבירים את אברימי לכלא אחר, רחוק.'), d(H, 'אז אנחנו מוציאים אותו הלילה.')] },

  { id: 'm11', title: 'הבריחה הגדולה', rep: 6, time: 21.8, jailOnArrest: true,
    intro: [d('נחמן', 'התוכנית פשוטה: כל השכונה מגיעה לשער הראשי. השומרים יוצאים להרגיע את ההמון.'), d('ברוך', 'ואתה נכנס מהצד, דרך שער המכבסה. השארתי לך מיניבוס מאחורי הכלא.'), d(H, 'בלי לגעת באף אחד. רק לשבת, לשיר ולהיעלם.')],
    setup: g => { const J = g.city.landmarks.jail; for (const c of J.cells) g.city.setDoor(c.door, false); g.city.setGate(J.gates.service, false);
      const w = J.outsideWest; g.player.teleport(w.x - 6, w.z + 24, 0); g.player.setOutfit('disguise1');
      const van = g.traffic.spawn('van', { parked: true, x: w.x - 2, z: w.z + 30, ry: 0, color: 0xe8e2d0 }); g.mission.van = van; g.mission.vehicles.push(van); g.protest.state = 'ready'; },
    cleanup: g => { g.jail.blackout = false; const J = g.city.landmarks.jail; g.city.setGate(J.gates.service, false); for (const o of g.police.officers) if (o.jailHome) { o.home = o.jailHome; o.loop = o.jailLoop; o.role = o.jailRole; o.state = 'return'; o.jailHome = null; } },
    steps: g => [
      { ...goto('התקרב לשער הראשי של הכלא (בלי להיתפס)', g2 => g2.city.landmarks.jail, 30) },
      { text: 'הזעק את ההמון אל שער הכלא (Q)', marker: g2 => g2.city.landmarks.jail, update: g2 => g2.protest.state === 'active' || g2.protest.state === 'phone', onQ: g2 => ({ size: Math.max(320, g2.protest.size), target: { x: g2.city.landmarks.jail.x, z: g2.city.landmarks.jail.z + 4 } }) },
      { ...goto('השומרים יוצאים אל ההמון. היכנס מהצד, דרך שער המכבסה', g2 => ({ x: g2.city.landmarks.jail.service.x + 3, z: g2.city.landmarks.jail.service.z }), 3),
        enter: g2 => { const J = g2.city.landmarks.jail; g2.city.setGate(J.gates.service, true); let k = 0;
          for (const o of g2.police.officers) if (o.tag === 'jail' || o.tag === 'jailgate') { o.jailHome = o.home; o.jailLoop = o.loop; o.jailRole = o.role; o.home = { x: J.gate.x - 8 + (k++ % 6) * 3, z: J.gate.z + 4 }; o.loop = null; o.role = 'guard'; o.guardYaw = 0; o.state = 'return'; }
          g2.jail.blackout = true; g2.ui.toast('השומרים רצים אל השער הראשי! ונחמן ניתק את החשמל לזרקורים.'); } },
      { text: 'פרוץ את התא של אברימי (החזק E ליד הדלת)', marker: g2 => g2.city.landmarks.jail.cells[3].door, update: g2 => g2.city.landmarks.jail.cells[3].door.open },
      { ...goto('צאו יחד אל המיניבוס שמאחורי הכלא', g2 => g2.mission.van.pos, 5),
        enter: g2 => { const a = g2.jail.avrimi; if (a) { a.anim.sit = 0; a.lookAtPlayer = false; a.follow = true; g2.mission.friend = a; g2.mission.keepFriend = true; } g2.ui.toast('אברימי: "ידעתי שתחזור!"'); } },
      { text: 'היכנס למיניבוס (F)', marker: g2 => g2.mission.van.pos, update: g2 => g2.driving.v === g2.mission.van, exit: g2 => { const a = g2.mission.friend; if (a) { a.hidden = true; a.follow = false; } } },
      { ...goto('סע לישיבה הגדולה ונתק כל מעקב', g2 => g2.city.landmarks.yeshiva.door, 12, { noStars: true }) },
    ],
    outro: [d('אברימי', 'אני לא מאמין. לפני שעה ישבתי בתא, ועכשיו אני מול הישיבה.'), d(H, 'תודה לכל השכונה. הם ישבו שם ושרו שעה שלמה.'), d('ר\' אליעזר המשגיח', 'נשמע שהגיע הזמן שתלמדו קצת רחוק מכאן, עד שהרוחות יירגעו. יש מקום בישיבה בצפון.')],
    after: g => { const a = g.jail.avrimi; if (a) { a.hidden = false; a.follow = false; a.home = { x: g.city.landmarks.yeshiva.x - 4, z: g.city.landmarks.yeshiva.z + 4 }; a.x = a.home.x; a.z = a.home.z; Object.assign(a.outfit, { jacket: 0x1c1c21, trousers: 0x17171b }); a.outfit.show.hat = true; a.outfit.show.kippa = false; g.people.crowd.setColors(a); } } },

  { id: 'm12', title: 'בין הזמנים', rep: 8, time: 6.2,
    intro: [d('ר\' אליעזר המשגיח', 'המיניבוס מחכה ליד הישיבה. שישה בחורים, אתה נוהג. היציאה היחידה מהעיר עוברת במחסום המערבי.'), d(H, 'והמחסום?'), d('ר\' אליעזר המשגיח', 'אני חושב שכבר יודעים מה לעשות בשכונה הזאת כשצריך לפתוח דרך.')],
    setup: g => { const y = g.city.landmarks.yeshiva; g.player.teleport(y.door.x, y.door.z + 3, 0); g.player.setOutfit('default');
      const van = g.traffic.spawn('van', { parked: true, ...g.curbNear(y.door.x, y.door.z + 10), color: 0xf2f2ee }); g.mission.van = van; g.mission.vehicles.push(van);
      g.mission.boys = g.people.spawnGroup(van.pos.x + Math.cos(van.yaw) * 3, van.pos.z - Math.sin(van.yaw) * 3, 6, 1.6); g.protest.state = 'ready'; },
    cleanup: g => { for (const a of g.mission?.boys || []) a.dead = true; g.city.checkpointArm.rotation.x = 0; const c = g.city.checkpointBarrier; c.minY = 0; c.maxY = 1.15; },
    steps: g => [
      { text: 'היכנס למיניבוס – הבחורים כבר עולים (F)', marker: g2 => g2.mission.van.pos, update: g2 => g2.driving.v === g2.mission.van, exit: g2 => { for (const a of g2.mission.boys) a.dead = true; g2.ui.toast('כל הבחורים במיניבוס. יוצאים לדרך!'); } },
      { ...goto('סע אל המחסום ביציאה המערבית מהעיר', g2 => ({ x: g2.city.landmarks.checkpoint.x + 40, z: g2.city.landmarks.checkpoint.z }), 30) },
      { text: 'המחסום סגור והג\'יפים מגיעים! הזעק את כולם (Q)', marker: g2 => g2.city.landmarks.checkpoint, enter: g2 => { g2.wanted.set(4); g2.ui.toast('מחסום מ"צ חוסם את הדרך!', 'warn'); },
        update: g2 => g2.protest.state === 'active' || g2.protest.state === 'phone', onQ: g2 => ({ size: Math.max(420, g2.protest.size), target: { x: g2.city.landmarks.checkpoint.x, z: g2.city.landmarks.checkpoint.z } }) },
      { text: 'ההמון מקיף את המחסום ומרים את המחסום… חצה ויצא מהעיר!', marker: g2 => ({ x: -314, z: -40 }),
        enter: g2 => { setTimeout(() => { if (!g2.mission) return; g2.city.checkpointArm.rotation.x = -1.35; const c = g2.city.checkpointBarrier; c.minY = -60; c.maxY = -50; g2.ui.toast('הזרוע של המחסום עלתה!'); g2.audio.ui('objective'); }, 6000); },
        update: g2 => g2.player.pos.x < -309 && Math.abs(g2.player.pos.z + 40) < 12 },
    ],
    outro: [d('אחד הבחורים', 'יצאנו! יוסי, יצאנו!'), d(H, '(מסתכל במראה) מאות אנשים יושבים על הכביש מאחורינו ושרים.'), d('ר\' אליעזר המשגיח (טלפון)', 'נסיעה טובה, בחורים. ותזכרו: בלי אף מכה אחת יצאתם. ככה עושים את זה.'), d(H, 'סוף. תודה ששיחקתם!')],
    after: g => { g.ui.credits(); } },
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
  { id: 's5', title: 'משלוחי חלות', desc: 'המאפייה צריכה שליח: קח את הקטנוע מהשוק ומסור 5 ארגזי חלות ב-160 שניות.', rep: 2,
    start: g => { const m = g.city.landmarks.market; const sc = g.traffic.spawn('scooter', { parked: true, ...g.curbNear(m.x, m.z1 + 6), color: 0xc8302a }); const rnd = mulberry32(Date.now() & 0xffff); const doors = g.city.doors.filter(d => Math.hypot(d.x - m.x, d.z - m.z) < 260);
      return { sc, k: 0, t: 160, started: false, targets: [0, 1, 2, 3, 4].map(() => doors[Math.floor(rnd() * doors.length)]) }; },
    markers: (s, g) => [g.driving.v === s.sc || s.started ? s.targets[s.k] : s.sc.pos], progress: s => `${s.k}/5 · ${Math.ceil(s.t)} שנ'`,
    update: (g, dt, s) => { if (g.driving.v === s.sc && !s.started) { s.started = true; g.ui.toast('יאללה! 5 ארגזים. הלקוחות מחכים.'); } if (!s.started) return false; s.t -= dt;
      const T = s.targets[s.k]; if (Math.hypot(g.player.pos.x - T.x, g.player.pos.z - T.z) < 6) { s.k++; g.audio.ui('pickup'); g.ui.toast(['תודה! שבת שלום!', 'בדיוק בזמן!', 'עוד חמות, כמה טוב!', 'תגיד למאפייה שהן מושלמות', 'תודה, בחור!'][s.k - 1] || 'תודה!'); }
      if (s.t <= 0) { s.failed = true; g.ui.toast('הזמן נגמר… החלות התקררו.', 'warn'); return true; } return s.k >= 5; },
    exit: (g, s) => { if (g.driving.v === s.sc) g.driving.exit(true); setTimeout(() => g.traffic.remove(s.sc), 100); } },
  { id: 's6', title: 'מונית השכונה', desc: 'החלף את נהג המונית לכמה נסיעות: אסוף 3 נוסעים והורד אותם ביעד.', rep: 2,
    start: g => { const st = g.city.landmarks.station; const tx = g.traffic.spawn('taxi', { parked: true, ...g.curbNear(st.x, st.z - 30) }); return { tx, k: 0, phase: 'pick', fare: null }; },
    enter: (g, s) => { s.newFare = () => { const doors = g.city.doors; const a = doors[Math.floor(Math.random() * doors.length)]; let b; do { b = doors[Math.floor(Math.random() * doors.length)]; } while (Math.hypot(a.x - b.x, a.z - b.z) < 150); const npc = g.people.addNPC(a.x, a.z, 0); if (npc) npc.lookAtPlayer = true; s.fare = { a, b, npc }; s.phase = 'pick'; }; s.newFare(); },
    markers: (s, g) => [g.driving.v !== s.tx ? s.tx.pos : s.phase === 'pick' ? s.fare.a : s.fare.b], progress: s => `${s.k}/3`,
    update: (g, dt, s) => { if (g.driving.v !== s.tx) return false; const P = g.player.pos; const T = s.phase === 'pick' ? s.fare.a : s.fare.b; const sp = s.tx.speed;
      if (Math.hypot(P.x - T.x, P.z - T.z) < 9 && sp < 2.5) {
        if (s.phase === 'pick') { if (s.fare.npc) s.fare.npc.dead = true; s.phase = 'drop'; g.audio.door('car'); g.ui.toast(['"לבית הכנסת הגדול, בבקשה. ומהר!"', '"לשוק, אבל לא דרך המחסום, טוב?"', '"לתחנה המרכזית. האוטובוס שלי יוצא בעוד רבע שעה!"'][s.k % 3]); }
        else { s.k++; g.audio.ui('pickup'); g.ui.toast(['"תודה, נהג! הנה, קח, ותשאיר את העודף."', '"נסיעה מעולה. רק קצת מהר מדי…"', '"שיהיה לך יום טוב, בחור!"'][(s.k - 1) % 3]); if (s.k < 3) s.newFare(); }
      } return s.k >= 3; },
    exit: (g, s) => { if (s.fare?.npc) s.fare.npc.dead = true; if (g.driving.v === s.tx) g.driving.exit(true); setTimeout(() => g.traffic.remove(s.tx), 100); } },
  { id: 's7', title: 'מירוץ אופניים', desc: 'קח את האופניים בפארק ועבור ב-8 נקודות ביקורת סביב השכונה תוך 95 שניות.', rep: 1,
    start: g => { const p = g.city.landmarks.park; const bk = g.traffic.spawn('bicycle', { parked: true, ...g.curbNear(p.x, p.z + 36), color: 0x2a6ab0 });
      const near = v => { let i = 0; for (let k = 0; k < ROADS.length; k++) if (Math.abs(ROADS[k] - v) < Math.abs(ROADS[i] - v)) i = k; return Math.min(ROADS.length - 2, Math.max(1, i)); };
      const ix = near(p.x), iz = near(p.z); const X = [ROADS[ix - 1], ROADS[ix], ROADS[ix + 1]], Z = [ROADS[iz - 1], ROADS[iz], ROADS[iz + 1]];
      const cps = [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]].map(([a, b]) => ({ x: X[a], z: Z[b] }));
      return { bk, cps, k: 0, t: 95, started: false }; },
    markers: (s, g) => [g.driving.v === s.bk || s.started ? s.cps[s.k] : s.bk.pos], progress: s => `${s.k}/8 · ${Math.ceil(s.t)} שנ'`,
    update: (g, dt, s) => { if (g.driving.v === s.bk && !s.started) { s.started = true; g.ui.toast('צא! 3… 2… 1…'); } if (!s.started) return false; s.t -= dt;
      const c = s.cps[s.k]; if (c && Math.hypot(g.player.pos.x - c.x, g.player.pos.z - c.z) < 7) { s.k++; g.audio.ui('pickup'); }
      if (s.t <= 0) { s.failed = true; g.ui.toast('נגמר הזמן! נסה שוב.', 'warn'); return true; } return s.k >= 8; },
    exit: (g, s) => { if (g.driving.v === s.bk) g.driving.exit(true); setTimeout(() => g.traffic.remove(s.bk), 100); } },
];
